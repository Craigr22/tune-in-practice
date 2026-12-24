-- Let Early Music classes be set up on the Batches page.
--
-- Early Music (ages 3 to 6) already has classes on the website, but it was
-- never switched on as an instrument here, so the class and trial forms,
-- which only offer instruments that are on, couldn't add one. Same fix as
-- 20261220100000_guitar_violin_on.sql. New Early Music classes get codes
-- BAMEA01, BAMEA02… from the existing code trigger.

UPDATE public.instruments
SET is_active = true
WHERE lower(name) = 'early music' AND is_active IS DISTINCT FROM true;

INSERT INTO public.instruments (name, is_active)
SELECT 'Early Music', true
WHERE NOT EXISTS (SELECT 1 FROM public.instruments WHERE lower(name) = 'early music');
