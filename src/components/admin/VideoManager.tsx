import { noSaveMedia } from "@/lib/noSave";
import { useMemo, useRef, useState } from "react";
import {
  useCourseVideos,
  useUploadCourseVideo,
  useUpdateCourseVideo,
  useDeleteCourseVideo,
  useSetVideoOrder,
  useSignedVideoUrls,
  useReplaceCourseVideo,
  useVideoArchive,
  useRestoreArchivedVideo,
  useDeleteArchivedVideo,
  type ArchivedVideo,
  type CourseVideo,
} from "@/hooks/useCourseVideos";
import { useCoursePlanDays } from "@/hooks/useCoursePlan";
import { usageLabel, videoUsage } from "@/lib/videoUsage";
import { useCatalogSongs, type Instrument } from "@/hooks/useSongCatalog";
import { isAudioPath, type MediaKind } from "@/hooks/useCourseVideos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Film, Upload, Trash2, ExternalLink, Pencil, Check, X, ChevronUp, ChevronDown, RefreshCw, RotateCcw, Archive } from "lucide-react";
import { toast } from "sonner";

const MAX_MB = 1024;
/**
 * Above this, a clip is a raw camera export rather than something a student
 * on a phone can stream. The library reached 16 GB across 46 files — one
 * 5-minute clip was 457 MB — which is why videos were slow to start and some
 * never loaded at all on mobile data.
 */
const LARGE_MB = 150;

export default function VideoManager({
  instrument,
  kind = "lesson",
}: {
  instrument: Instrument;
  /** Which library this is. Backing tracks also take mp3s. */
  kind?: MediaKind;
}) {
  const isTracks = kind === "track";
  const noun = isTracks ? "backing track" : "video";
  const { data: allMedia = [], isLoading } = useCourseVideos(instrument);
  // Backing tracks are their own library; the video library is everything else.
  const videos = useMemo(
    () => allMedia.filter((v) => (isTracks ? v.kind === "track" : v.kind !== "track")),
    [allMedia, isTracks],
  );
  const { data: planDays = [] } = useCoursePlanDays(instrument);
  const used = useMemo(() => videoUsage(planDays), [planDays]);
  const [filter, setFilter] = useState<"all" | "used" | "unused">("all");
  const shown = useMemo(
    () => (filter === "all" ? videos : videos.filter((v) => used.has(v.id) === (filter === "used"))),
    [videos, used, filter],
  );
  // Archived files of the clips in this library, newest first.
  const { data: allArchived } = useVideoArchive(instrument);
  const archived = useMemo(() => {
    const ids = new Set(videos.map((v) => v.id));
    return (allArchived ?? []).filter((a) => ids.has(a.video_id));
  }, [allArchived, videos]);
  const { data: urls = {} } = useSignedVideoUrls([
    ...videos.map((v) => v.storage_path),
    ...archived.map((a) => a.storage_path),
  ]);
  const songs = useCatalogSongs(instrument);
  const upload = useUploadCourseVideo();
  const update = useUpdateCourseVideo();
  const del = useDeleteCourseVideo();
  const setOrder = useSetVideoOrder();
  const replace = useReplaceCourseVideo();
  const restore = useRestoreArchivedVideo();
  const purge = useDeleteArchivedVideo();
  // Positions live in a column added by migration; until it lands there is
  // nothing to swap, so don't offer a control that can't work.
  // Moving within a filtered list would be ambiguous, so it's the full list only.
  const canReorder = filter === "all" && videos.length > 1 && videos.every((v) => typeof v.sort_order === "number");

  /** Move a clip within its library. Positions are stored, so this sticks. */
  const move = async (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= videos.length) return;
    const ordered = [...videos];
    [ordered[index], ordered[to]] = [ordered[to], ordered[index]];
    try {
      await setOrder.mutateAsync({ instrument, ordered });
    } catch (e: any) {
      toast.error(e.message ?? "Couldn't reorder");
    }
  };

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [songId, setSongId] = useState<string>("none");
  const [file, setFile] = useState<File | null>(null);
  const [confirmDel, setConfirmDel] = useState<CourseVideo | null>(null);
  const [preview, setPreview] = useState<{ title: string; storage_path: string } | null>(null);
  /** The clip whose file is being replaced; null for a fresh upload. */
  const [replacing, setReplacing] = useState<CourseVideo | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState<ArchivedVideo | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const songTitle = (id: string | null) => songs.find((s) => s.id === id)?.title;

  const resetForm = () => {
    setReplacing(null);
    setTitle("");
    setSongId("none");
    setFile(null);
    setProgress(null);
    abortRef.current = null;
    if (fileRef.current) fileRef.current.value = "";
  };

  const startReplace = (video: CourseVideo) => {
    resetForm();
    setReplacing(video);
    setTitle(video.title);
    setFormOpen(true);
  };

  const startEdit = (video: CourseVideo) => {
    setEditingId(video.id);
    setEditTitle(video.title);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditTitle("");
  };

  const saveEdit = async () => {
    if (!editingId || !editTitle.trim()) return;
    try {
      await update.mutateAsync({ id: editingId, instrument, title: editTitle.trim() });
      toast.success("Title updated");
      cancelEdit();
    } catch (e: any) {
      toast.error(e.message ?? "Failed to update title");
    }
  };

  const doUpload = async () => {
    if (!file) return toast.error("Pick a video file");
    if (!title.trim()) return toast.error("Title is required");
    if (file.size > MAX_MB * 1024 * 1024)
      return toast.error(`That ${noun} is too large — keep it under ${MAX_MB} MB`);
    if (file.size > LARGE_MB * 1024 * 1024)
      toast.warning(
        `That's ${Math.round(file.size / 1048576)} MB — students on phones will wait. ` +
          `Compressing to 720p usually brings a lesson under ${LARGE_MB} MB.`,
      );
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);
    try {
      if (replacing) {
        await replace.mutateAsync({ video: replacing, file, title: title.trim(), onProgress: setProgress, signal: controller.signal });
        toast.success(`Replaced. The old ${noun} is in Archived.`);
      } else {
        await upload.mutateAsync({
          kind,
          instrument,
          file,
          title: title.trim(),
          song_id: songId === "none" ? null : songId,
          onProgress: setProgress,
          signal: controller.signal,
        });
        toast.success("Video uploaded");
      }
      setFormOpen(false);
      resetForm();
    } catch (e: any) {
      const msg = e?.message ?? "Upload failed";
      if (msg === "Upload cancelled") toast("Upload cancelled");
      else toast.error(msg);
      setProgress(null);
    } finally {
      abortRef.current = null;
    }
  };

  const cancelUpload = () => abortRef.current?.abort();
  const busy = upload.isPending || replace.isPending;

  const doRestore = async (a: ArchivedVideo) => {
    try {
      await restore.mutateAsync({ archived: a, instrument });
      toast.success(`Put back. The ${noun} it replaced is now in Archived.`);
    } catch (e: any) {
      toast.error(e.message ?? "Couldn't put it back");
    }
  };

  const doPurge = async () => {
    if (!confirmPurge) return;
    try {
      await purge.mutateAsync({ archived: confirmPurge, instrument });
      toast.success("Deleted for good");
    } catch (e: any) {
      toast.error(e.message ?? "Couldn't delete it");
    }
    setConfirmPurge(null);
  };
  const liveTitle = (id: string) => videos.find((v) => v.id === id)?.title ?? "";

  const doDelete = async () => {
    if (!confirmDel) return;
    try {
      await del.mutateAsync(confirmDel);
      toast.success("Video removed");
    } catch (e: any) {
      toast.error(e.message ?? "Failed to remove");
    }
    setConfirmDel(null);
  };

  return (
    <div className="border rounded-lg">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b bg-muted/30">
        <div>
          <div className="font-medium text-sm flex items-center gap-2">
            <Film className="w-4 h-4" /> {isTracks ? "Backing tracks" : "Course videos"}
          </div>
          <p className="text-xs text-muted-foreground">
            {isTracks
              ? "Play-alongs students practise to — mp3 or video"
              : "Tutorial & demo clips for this course"}
            {videos.length ? ` · ${videos.length} uploaded` : ""}.
          </p>
        </div>
        <Button size="sm" onClick={() => { resetForm(); setFormOpen(true); }}>
          <Upload className="w-4 h-4 mr-1" /> Upload {noun}
        </Button>
      </div>
      {videos.length > 0 && (
        <div className="flex flex-wrap gap-1 px-4 py-2 border-b text-xs">
          {([
            ["all", `All ${videos.length}`],
            ["used", `In the course ${videos.filter((v) => used.has(v.id)).length}`],
            ["unused", `Not used ${videos.filter((v) => !used.has(v.id)).length}`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-2.5 py-1 rounded-full border ${filter === key ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="px-4 py-6 text-sm text-muted-foreground">Loading…</div>
      ) : videos.length === 0 ? (
        <div className="px-4 py-8 text-center text-muted-foreground text-sm">
          {isTracks ? "No backing tracks yet. Upload an mp3 to get started." : "No videos yet. Upload a tutorial to get started."}
        </div>
      ) : (
        <div className="divide-y">
          {shown.length === 0 && (
            <div className="px-4 py-6 text-center text-muted-foreground text-sm">
              {filter === "used" ? `No ${noun}s are in the course plan yet.` : `Every ${noun} is used in the course.`}
            </div>
          )}
          {shown.map((v, i) => (
            // On a phone the buttons drop to their own line, so the title stays readable.
            <div key={v.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <button
                onClick={() => setPreview(v)}
                className="w-16 h-10 sm:w-24 sm:h-14 rounded-md bg-black/80 grid place-items-center shrink-0 hover:opacity-80"
                title="Preview"
              >
                <span className="text-white text-lg">{isAudioPath(v.storage_path) ? "♪" : "▶"}</span>
              </button>
              <div className="flex-1 min-w-[calc(100%-5rem)] sm:min-w-0">
                {editingId === v.id ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="h-8 text-sm"
                        placeholder="Title"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveEdit();
                          if (e.key === "Escape") cancelEdit();
                        }}
                      />
                      <Button size="icon" className="h-8 w-8" onClick={saveEdit} disabled={update.isPending}>
                        <Check className="w-4 h-4" />
                      </Button>
                      <Button variant="outline" size="icon" className="h-8 w-8" onClick={cancelEdit} disabled={update.isPending}>
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="text-sm font-medium truncate">{v.title}</div>
                  </>
                )}
                <div className="text-xs text-muted-foreground truncate">
                  {songTitle(v.song_id) ? `🎵 ${songTitle(v.song_id)} · ` : ""}
                  {new Date(v.created_at).toLocaleDateString()}
                </div>
                <div className={`text-xs truncate ${used.has(v.id) ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground/70"}`}>
                  {used.has(v.id) ? `In the course: ${usageLabel(used.get(v.id))}` : usageLabel(undefined)}
                </div>
              </div>
              {urls[v.storage_path] && (
                <a
                  href={urls[v.storage_path]}
                  target="_blank"
                  rel="noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                  title="Open in new tab"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <Button
                variant="ghost" size="icon" title="Move up"
                disabled={!canReorder || i === 0 || setOrder.isPending}
                onClick={() => move(i, -1)}
              >
                <ChevronUp className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost" size="icon" title="Move down"
                disabled={!canReorder || i === shown.length - 1 || setOrder.isPending}
                onClick={() => move(i, 1)}
              >
                <ChevronDown className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" title={`Replace with a new ${noun}`} onClick={() => startReplace(v)}>
                <RefreshCw className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" title="Edit title" onClick={() => startEdit(v)}>
                <Pencil className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" title="Delete video" onClick={() => setConfirmDel(v)}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Files that were replaced. Kept until deleted for good, never shown to students. */}
      {archived.length > 0 && (
        <div className="border-t">
          <button
            onClick={() => setShowArchive((o) => !o)}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-muted-foreground hover:bg-muted/40"
          >
            <Archive className="w-4 h-4" /> Archived ({archived.length})
            <ChevronDown className={`w-4 h-4 ml-auto transition-transform ${showArchive ? "rotate-180" : ""}`} />
          </button>
          {showArchive && (
            <div className="divide-y bg-muted/20">
              {archived.map((a) => (
                <div key={a.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                  <button
                    onClick={() => setPreview(a)}
                    className="w-16 h-10 rounded-md bg-black/60 grid place-items-center shrink-0 hover:opacity-80"
                    title="Preview"
                  >
                    <span className="text-white">{isAudioPath(a.storage_path) ? "♪" : "▶"}</span>
                  </button>
                  <div className="flex-1 min-w-[calc(100%-5rem)] sm:min-w-0">
                    <div className="text-sm truncate">{a.title}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      Replaced {new Date(a.archived_at).toLocaleDateString()}
                      {liveTitle(a.video_id) ? ` · now “${liveTitle(a.video_id)}”` : ""}
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => doRestore(a)} disabled={restore.isPending}>
                    <RotateCcw className="w-3.5 h-3.5 mr-1" /> Put back
                  </Button>
                  <Button variant="ghost" size="icon" title="Delete for good" onClick={() => setConfirmPurge(a)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Upload dialog */}
      {/* Don't let a stray click outside dismiss the dialog mid-transfer. */}
      <Dialog
        open={formOpen}
        onOpenChange={(o) => { if (!o && !busy) { setFormOpen(false); resetForm(); } }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{replacing ? `Replace “${replacing.title}”` : `Upload ${noun}`}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {replacing && (
              <p className="text-sm text-muted-foreground">
                The new file takes this {noun}'s place everywhere
                {used.has(replacing.id) ? ` (${usageLabel(used.get(replacing.id))})` : ""}, with the same song, notes and
                position. The old file moves to Archived, where you can put it back.
              </p>
            )}
            <div>
              <Label>Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Island strum walkthrough" />
            </div>
            {!replacing && <div>
              <Label>Attach to song (optional)</Label>
              <Select value={songId} onValueChange={setSongId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— General (no song)</SelectItem>
                  {songs.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>}
            <div>
              <Label>
                {isTracks ? "Audio or video file" : "Video file"}
                <span className="font-normal text-muted-foreground">
                  {" "}— 720p, under {LARGE_MB} MB plays best on a phone
                </span>
              </Label>
              <Input
                ref={fileRef}
                type="file"
                accept={isTracks ? "audio/*,video/*" : "video/*"}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {file && (
                <p className="text-xs text-muted-foreground mt-1">
                  {file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB
                </p>
              )}
            </div>

            {/* Progress — large files over school wifi need to show they're alive. */}
            {busy && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium">
                    {progress === null || progress < 100 ? "Uploading…" : "Finishing up…"}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {progress ?? 0}%
                    {file ? ` · ${(((progress ?? 0) / 100) * (file.size / (1024 * 1024))).toFixed(0)}/${(file.size / (1024 * 1024)).toFixed(0)} MB` : ""}
                  </span>
                </div>
                <div className="h-2 rounded-full overflow-hidden bg-muted">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{ width: `${progress ?? 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Keep this tab open until it finishes.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            {busy ? (
              <Button variant="outline" onClick={cancelUpload}>Cancel upload</Button>
            ) : (
              <Button variant="outline" onClick={() => { setFormOpen(false); resetForm(); }}>
                Cancel
              </Button>
            )}
            <Button onClick={doUpload} disabled={busy}>
              {busy ? `Uploading… ${progress ?? 0}%` : replacing ? "Replace" : "Upload"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Preview dialog */}
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{preview?.title}</DialogTitle>
          </DialogHeader>
          {preview && (
            urls[preview.storage_path] ? (
              // An mp3 has no picture to show, so it gets an audio player.
              isAudioPath(preview.storage_path) ? (
                <audio {...noSaveMedia} src={urls[preview.storage_path]} controls autoPlay className="w-full" />
              ) : (
                <video
                  {...noSaveMedia}
                  src={urls[preview.storage_path]}
                  controls
                  autoPlay
                  className="w-full rounded-md bg-black"
                />
              )
            ) : (
              <div className="w-full aspect-video rounded-md bg-black/80 grid place-items-center text-white text-sm">
                Preparing…
              </div>
            )
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmDel?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDel && used.has(confirmDel.id) ? (
                <>
                  It's in the course on {usageLabel(used.get(confirmDel.id), 99)}, and will disappear from those days.
                  To swap in a new version instead, use Replace.{" "}
                </>
              ) : null}
              This permanently removes the file, its entry and any archived versions. Students will no longer see it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {confirmDel && used.has(confirmDel.id) && (
              <Button variant="outline" onClick={() => { const v = confirmDel; setConfirmDel(null); startReplace(v); }}>
                Replace instead
              </Button>
            )}
            <AlertDialogAction onClick={doDelete} className="bg-destructive text-destructive-foreground">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete an archived file for good */}
      <AlertDialog open={!!confirmPurge} onOpenChange={(o) => !o && setConfirmPurge(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmPurge?.title}” for good?</AlertDialogTitle>
            <AlertDialogDescription>
              This archived file will be removed permanently and can't be put back. The current version isn't affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doPurge} className="bg-destructive text-destructive-foreground">
              Delete for good
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
