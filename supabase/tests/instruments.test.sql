-- Can BAM add classes for every instrument it teaches?
--
-- Classes, trial classes and the class forms only offer instruments that are
-- switched on. Guitar and violin were first added switched off, which kept
-- their classes from being added at all.

BEGIN;
SELECT plan(1);

SELECT results_eq(
  $$ SELECT name FROM public.instruments WHERE is_active AND name IN ('ukulele', 'guitar', 'violin') ORDER BY name $$,
  $$ VALUES ('guitar'::text), ('ukulele'::text), ('violin'::text) $$,
  'ukulele, guitar and violin are all switched on'
);

SELECT * FROM finish();
ROLLBACK;
