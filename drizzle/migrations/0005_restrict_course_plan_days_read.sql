ALTER POLICY "auth read course_plan_days" ON public.course_plan_days
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR EXISTS (
    SELECT 1
    FROM public.batches b
    JOIN public.instruments i ON i.id = b.instrument_id
    WHERE b.is_active
      AND lower(i.name) = lower(course_plan_days.instrument)
      AND (
        public.is_teacher_of_batch(auth.uid(), b.id)
        OR EXISTS (
          SELECT 1
          FROM public.enrollments e
          JOIN public.students st ON st.id = e.student_id
          WHERE e.batch_id = b.id
            AND e.status IN ('active'::public.enrollment_status, 'paused'::public.enrollment_status)
            AND st.user_id = auth.uid()
        )
      )
  )
);
COMMENT ON POLICY "auth read course_plan_days" ON public.course_plan_days IS 'Read lesson plans only as admin or through a current class for the matching instrument.';