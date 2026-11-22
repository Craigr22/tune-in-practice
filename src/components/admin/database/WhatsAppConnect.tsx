import { useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useCheckWhatsApp, useConnectWhatsApp, useWhatsAppConnection, useWhatsAppSettings } from "@/hooks/useWhatsApp";

declare global {
  interface Window {
    FB?: any;
    fbAsyncInit?: () => void;
  }
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Load Meta's script once and set it up for this app. */
function loadFacebook(appId: string, version: string): Promise<any> {
  if (window.FB) return Promise.resolve(window.FB);
  return new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB);
    };
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onerror = () => reject(new Error("Couldn't reach Facebook. A content blocker may be stopping it."));
    document.body.appendChild(s);
  });
}

/**
 * Connect BAM's WhatsApp Business number, keeping it on the phone's Business
 * app. Meta's window does the signing in, the code and the QR scan; this only
 * opens it and hands what comes back to the server.
 */
export default function WhatsAppConnect() {
  const [open, setOpen] = useState(false);
  const { data: connection } = useWhatsAppConnection();
  const settings = useWhatsAppSettings(open);
  const connect = useConnectWhatsApp();
  const check = useCheckWhatsApp();
  const [waiting, setWaiting] = useState(false);
  // Meta sends the number's ids and the sign-in code separately, in either order.
  const ids = useRef<{ waba_id: string; phone_number_id: string } | null>(null);
  const code = useRef<string | null>(null);

  const finish = async () => {
    if (!ids.current || !code.current) return;
    const payload = { ...ids.current, code: code.current };
    ids.current = null;
    code.current = null;
    try {
      const r = await connect.mutateAsync(payload);
      toast.success(`WhatsApp connected${r.display_phone ? `: ${r.display_phone}` : ""}`);
      if (r.sync_error) toast.error(`Connected, but the phone's chats didn't copy: ${r.sync_error}`);
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't connect WhatsApp");
    } finally {
      setWaiting(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onMessage = (event: MessageEvent) => {
      if (!/(^|\.)facebook\.com$/.test(new URL(event.origin).hostname)) return;
      let data: any;
      try { data = typeof event.data === "string" ? JSON.parse(event.data) : event.data; } catch { return; }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event === "CANCEL") {
        setWaiting(false);
        toast.message(`Stopped${data.data?.current_step ? ` at "${data.data.current_step}"` : ""}`);
      } else if (data.event === "ERROR") {
        setWaiting(false);
        toast.error(data.data?.error_message ?? "Meta reported a problem");
      } else if (data.data?.waba_id && data.data?.phone_number_id) {
        ids.current = { waba_id: data.data.waba_id, phone_number_id: data.data.phone_number_id };
        finish();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const start = async () => {
    const s = settings.data;
    if (!s?.appId || !s.configId) return;
    try {
      const FB = await loadFacebook(s.appId, s.version);
      setWaiting(true);
      // Meta's callback must be a plain function, not an async one.
      FB.login((response: any) => {
        if (response?.authResponse?.code) {
          code.current = response.authResponse.code;
          finish();
        } else {
          setWaiting(false);
        }
      }, {
        config_id: s.configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      });
    } catch (e: any) {
      setWaiting(false);
      toast.error(e?.message ?? "Couldn't open Meta's window");
    }
  };

  const runCheck = async () => {
    try {
      const r = await check.mutateAsync();
      const good = r.is_on_biz_app && r.platform_type === "CLOUD_API";
      toast[good ? "success" : "error"](good
        ? "Working: the number is on the Business app and sending copies here"
        : `Not fully connected (on Business app: ${r.is_on_biz_app ? "yes" : "no"}, platform: ${r.platform_type ?? "unknown"})`);
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't check");
    }
  };

  const live = connection && !connection.disconnected_at ? connection : null;
  const notSetUp = settings.data && (!settings.data.appId || !settings.data.configId);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp{live ? "" : " (not connected)"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>WhatsApp</DialogTitle>
        </DialogHeader>

        {connection === undefined ? (
          <p className="text-sm text-muted-foreground">The database update for WhatsApp hasn't been applied yet.</p>
        ) : live ? (
          <div className="space-y-3 text-sm">
            <p>
              Connected: <span className="font-medium">{live.display_phone ?? live.phone_number_id}</span>
              {live.verified_name && <> ({live.verified_name})</>}, since {when(live.connected_at)}.
            </p>
            <ul className="text-muted-foreground space-y-1">
              <li>Contacts from the phone: {live.contacts_synced_at ? `copied ${when(live.contacts_synced_at)}` : "not copied yet"}</li>
              <li>Past chats: {live.history_synced_at ? `copying since ${when(live.history_synced_at)}` : "not copied yet"}</li>
              {live.sync_error && <li className="text-destructive">{live.sync_error}</li>}
            </ul>
            <p className="text-muted-foreground">
              Messages appear on each person in the Database. Keep using the WhatsApp Business app on the phone as usual.
            </p>
            <Button size="sm" variant="outline" onClick={runCheck} disabled={check.isPending}>
              {check.isPending ? "Checking…" : "Check it's working"}
            </Button>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p>
              Connect BAM's WhatsApp Business number so every message, sent and received, shows on the person it's with.
              The number stays on the Business app on the phone.
            </p>
            <ul className="list-disc pl-5 text-muted-foreground space-y-1">
              <li>Have the phone with the Business app open: Meta asks you to scan a QR code with it.</li>
              <li>Group chats aren't copied, and linked devices (WhatsApp Web, desktop) are signed out.</li>
              <li>Broadcast lists and disappearing messages stop working on that number.</li>
              <li>Past chats can be copied only once, within 24 hours of connecting. Keep the app open while they copy.</li>
            </ul>
            {notSetUp ? (
              <p className="text-destructive">The Meta app isn't set up yet: META_APP_ID and META_CONFIG_ID are missing.</p>
            ) : (
              <Button onClick={start} disabled={!settings.data || waiting || connect.isPending}>
                {connect.isPending ? "Connecting…" : waiting ? "Finish in Meta's window…" : settings.isError ? "Couldn't load settings" : "Connect WhatsApp"}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
