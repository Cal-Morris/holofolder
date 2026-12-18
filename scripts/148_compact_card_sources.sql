-- Keep the price importer's URL and any payload without an identical copy in the catalogue.
UPDATE public.tcg_card_external_sources e
SET raw_json = jsonb_strip_nulls(jsonb_build_object('tcgplayer', CASE
  WHEN e.raw_json #>> '{tcgplayer,url}' IS NOT NULL
  THEN jsonb_build_object('url', e.raw_json #>> '{tcgplayer,url}') END))
FROM public.tcg_cards c
WHERE c.id = e.card_id AND e.source IN ('pokemon_tcg','tcgcsv')
  AND e.raw_json <> '{}'::jsonb
  AND e.raw_json = c.raw_json->'supplementalSources'->e.source;
