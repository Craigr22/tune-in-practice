-- Can BAM add classes for every instrument it teaches?
--
-- Classes, trial classes and the class forms only offer instruments that are
-- switched on. Guitar and violin were first added switched off, which kept
-- their classes from being added at all.

BEGIN;
SELECT plan(2);

SELECT results_eq(
  $$ SELECT name FROM public.instruments WHERE is_active AND name IN ('ukulele', 'guitar', 'violin') ORDER BY name $$,
  $$ VALUES ('guitar'::text), ('ukulele'::text), ('violin'::text) $$,
  'ukulele, guitar and violin are all switched on'
);

SELECT ok(
  EXISTS (SELECT 1 FROM public.instruments WHERE lower(name) = 'early music' AND is_active),
  'Early Music is switched on, so its classes can be added'
);

SELECT * FROM finish();
ROLLBACK;
