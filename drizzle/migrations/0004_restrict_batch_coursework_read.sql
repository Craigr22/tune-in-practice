DROP POLICY IF EXISTS "auth read batch_coursework" ON public.batch_coursework;
CREATE POLICY "read own batch_coursework" ON public.batch_coursework
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.teaches_batch(batch_id)
  OR public.is_student_in_batch(auth.uid(), batch_id)
);