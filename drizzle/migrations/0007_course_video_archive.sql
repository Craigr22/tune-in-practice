-- Replacing a lesson video or backing track without losing the old one.
--
-- A replacement keeps the library entry (its id) and changes only the file,
-- so every week it is attached to, the words above and below it there, its
-- song and its place in the list carry over untouched. The file it replaced
-- moves here, where an admin can play it, put it back, or delete it for good.
--
-- Admins only: students and teachers never see archived files.

CREATE TABLE IF NOT EXISTS public.course_video_archive (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id     uuid NOT NULL REFERENCES public.course_videos(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  title        text NOT NULL,
  archived_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS course_video_archive_video_idx ON public.course_video_archive (video_id, archived_at DESC);

ALTER TABLE public.course_video_archive ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin manages course video archive" ON public.course_video_archive;
CREATE POLICY "admin manages course video archive" ON public.course_video_archive
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_video_archive TO authenticated;

-- Put a newly uploaded file in place of a video's current one, archiving the
-- current one, in a single step so neither file can end up unaccounted for.
CREATE OR REPLACE FUNCTION public.replace_course_video(_video_id uuid, _storage_path text, _title text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur public.course_videos%ROWTYPE;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admins only';
  END IF;
  SELECT * INTO cur FROM public.course_videos WHERE id = _video_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That video no longer exists';
  END IF;

  INSERT INTO public.course_video_archive (video_id, storage_path, title)
    VALUES (cur.id, cur.storage_path, cur.title);

  UPDATE public.course_videos
  SET storage_path = _storage_path,
      title = coalesce(nullif(trim(_title), ''), cur.title)
  WHERE id = _video_id;
END;
$$;

-- Put an archived file back. The file it displaces is archived in its place.
CREATE OR REPLACE FUNCTION public.restore_course_video(_archive_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old public.course_video_archive%ROWTYPE;
  cur public.course_videos%ROWTYPE;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admins only';
  END IF;
  SELECT * INTO old FROM public.course_video_archive WHERE id = _archive_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That archived file no longer exists';
  END IF;
  SELECT * INTO cur FROM public.course_videos WHERE id = old.video_id FOR UPDATE;

  UPDATE public.course_video_archive
  SET storage_path = cur.storage_path, title = cur.title, archived_at = now()
  WHERE id = _archive_id;

  UPDATE public.course_videos
  SET storage_path = old.storage_path, title = old.title
  WHERE id = old.video_id;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_course_video(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_course_video(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_course_video(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_course_video(uuid) TO authenticated;
