// What Meta says about BAM's WhatsApp account and messages, in plain words.

/** Meta's error codes that mean something BAM can understand or act on. */
const MEANING: Record<number, string> = {
  130472: "Meta held this message back as part of an experiment",
  131026: "Meta couldn't deliver it: the number may not be on WhatsApp, or their app may be out of date",
  131037: "The business number's display name needs Meta's approval first",
  131042: "Meta reported a payment problem: check the payment method in WhatsApp Manager",
  131047: "More than 24 hours since they last wrote: send a template instead",
  131048: "Meta has restricted this number's sending, possibly after blocks or spam reports",
  131049: "Meta chose not to deliver this marketing message. Sending it again straight away may not help",
  131050: "They've turned off marketing messages. Don't send them more",
  131053: "Meta couldn't fetch the picture sent with it. Add the picture again from the portal and resend",
};

/**
 * Why a message failed. A refusal at the moment of sending comes back as
 * Meta's raw answer, so its code and message are picked out of the text.
 */
export function failureReason(code: number | null | undefined, text: string | null | undefined): string {
  const found = code ?? (Number(/"code"\s*:\s*(\d+)/.exec(text ?? "")?.[1]) || null);
  if (found && MEANING[found]) return `${MEANING[found]} (${found})`;
  const message = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text ?? "")?.[1]?.replace(/\\(.)/g, "$1");
  return `${message || text || "Meta gave no reason"}${found && !(message || text || "").includes(String(found)) ? ` (${found})` : ""}`;
}

export type Outcome = "accepted" | "sent" | "delivered" | "read" | "failed";

export const OUTCOME_LABEL: Record<Outcome, string> = {
  accepted: "No report yet",
  sent: "Sent, not delivered yet",
  delivered: "Delivered",
  read: "Read",
  failed: "Failed",
};

/** The furthest a message got; reports can arrive in any order. */
export function furthest(statuses: string[]): Outcome {
  return (["read", "delivered", "failed", "sent"] as const).find((s) => statuses.includes(s)) ?? "accepted";
}

export interface AccountHealth {
  health_status?: {
    can_send_message?: string;
    entities?: {
      entity_type: string;
      id?: string;
      can_send_message?: string;
      errors?: { error_code?: number; error_description?: string; possible_solution?: string }[];
      additional_info?: string[];
    }[];
  } | null;
  name_status?: string | null;
  quality_rating?: string | null;
  whatsapp_business_manager_messaging_limit?: string | null;
}

export interface HealthLine {
  level: "good" | "warn" | "bad" | "unknown";
  text: string;
}

const PART: Record<string, string> = {
  PHONE_NUMBER: "Phone number", WABA: "WhatsApp account", BUSINESS: "Business", APP: "Connection",
};

/** About phone calls over WhatsApp (SIP), which BAM doesn't use. */
const CALLING_ERRORS = [138024, 138025];

/** The account check as short lines, the overall answer first. */
export function healthLines(h: AccountHealth): HealthLine[] {
  const out: HealthLine[] = [];
  const overall = h.health_status?.can_send_message;
  if (overall === "AVAILABLE") out.push({ level: "good", text: "Meta reports nothing blocking sending" });
  else if (overall === "LIMITED") out.push({ level: "warn", text: "Meta says BAM can send, with limits" });
  else if (overall === "BLOCKED") out.push({ level: "bad", text: "Meta is blocking sending" });
  else out.push({ level: "unknown", text: "Couldn't read Meta's sending check. Look in WhatsApp Manager instead" });

  for (const e of h.health_status?.entities ?? []) {
    const part = PART[e.entity_type] ?? e.entity_type;
    for (const err of e.errors ?? []) {
      // Calling problems are reported here too; only messages matter. Meta
      // gives errors for a limited part as well as a blocked one.
      if (e.can_send_message === "AVAILABLE" || CALLING_ERRORS.includes(err.error_code ?? 0)) continue;
      const why = [err.error_description, err.possible_solution].filter(Boolean).join(" ");
      out.push({ level: e.can_send_message === "BLOCKED" ? "bad" : "warn", text: `${part}: ${why || "blocked"}${err.error_code ? ` (${err.error_code})` : ""}` });
    }
    if (e.can_send_message === "BLOCKED" && !e.errors?.length) out.push({ level: "bad", text: `${part}: blocked, with no reason given` });
    for (const info of e.additional_info ?? []) out.push({ level: "warn", text: `${part}: ${info}` });
  }

  // The account billing has to be set up on, to compare with Meta's pages.
  const waba = h.health_status?.entities?.find((e) => e.entity_type === "WABA")?.id;
  if (waba) out.push({ level: "unknown", text: `WhatsApp account ID: ${waba}` });

  const name = h.name_status;
  if (name === "APPROVED" || name === "AVAILABLE_WITHOUT_REVIEW") {
    out.push({ level: "good", text: name === "APPROVED" ? "Display name approved" : "Display name can be used without review" });
  } else if (name === "DECLINED") out.push({ level: "bad", text: "Display name declined: choose another in WhatsApp Manager" });
  else if (name) out.push({ level: "warn", text: `Display name: ${name.toLowerCase().replace(/_/g, " ")}` });
  else out.push({ level: "unknown", text: "Couldn't read the display name's status" });

  const q = h.quality_rating;
  if (q === "GREEN") out.push({ level: "good", text: "Quality: high" });
  else if (q === "YELLOW") out.push({ level: "warn", text: "Quality: medium" });
  else if (q === "RED") out.push({ level: "bad", text: "Quality: low" });
  else if (q) out.push({ level: "unknown", text: "Quality: not rated yet" });

  const tier = /^TIER_(\d+)(K?)$/.exec(h.whatsapp_business_manager_messaging_limit ?? "");
  if (tier) {
    const people = Number(tier[1]) * (tier[2] ? 1000 : 1);
    out.push({ level: "unknown", text: `Limit: ${people.toLocaleString("en-IN")} different people in any 24 hours` });
  } else if (h.whatsapp_business_manager_messaging_limit === "TIER_UNLIMITED") {
    out.push({ level: "good", text: "Limit: none" });
  } else {
    out.push({ level: "unknown", text: "Couldn't read the sending limit. New accounts start at 250 people in any 24 hours" });
  }
  return out;
}
