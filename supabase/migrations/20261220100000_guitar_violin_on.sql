-- Guitar and violin, switched on.
--
-- The first migration added guitar and violin switched off, and no admin page
-- can switch an instrument on. Classes, trial classes and the class forms only
-- offer instruments that are on, so Classes said violin "isn't set up as an
-- instrument yet" and wouldn't add its classes or trial classes. BAM teaches
-- ukulele, violin and guitar.
--
-- Switching them on also lists them for teachers and in the website's online
-- fees table; with no fee set there, booking them online stays off.
--
-- Adds either one if it's missing altogether, and does nothing on a rerun.

UPDATE public.instruments SET is_active = true
WHERE lower(name) IN ('guitar', 'violin') AND is_active IS DISTINCT FROM true;

INSERT INTO public.instruments (name, is_active)
SELECT t.v, true
FROM (VALUES ('guitar'), ('violin')) AS t(v)
WHERE NOT EXISTS (SELECT 1 FROM public.instruments i WHERE lower(i.name) = t.v);
