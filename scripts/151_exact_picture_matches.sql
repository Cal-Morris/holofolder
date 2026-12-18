-- At 26k pictures an exact scan takes about 20 ms warm and saves 31 MB.
-- Reassess approximate search if catalogue growth makes scans slow.
-- Run with psql outside a transaction. Keep the primary key for the reference lookup.
DROP INDEX CONCURRENTLY IF EXISTS public.idx_tcg_card_embeddings_hnsw;

CREATE OR REPLACE FUNCTION public.similar_tcg_cards(p_card_id text, p_lang text, p_model text, p_limit integer DEFAULT 48)
RETURNS TABLE (card_id text, lang text, similarity real)
LANGUAGE sql STABLE SET search_path = pg_catalog, extensions
AS $$
  SELECT e.card_id, e.lang, (1 - (e.embedding <=> q.embedding))::real
  FROM public.tcg_card_embeddings q
  JOIN public.tcg_card_embeddings e ON e.model = q.model
  WHERE q.card_id = p_card_id AND q.lang = p_lang AND q.model = p_model
    AND (e.card_id, e.lang) <> (q.card_id, q.lang)
  ORDER BY e.embedding <=> q.embedding, e.card_id, e.lang
  LIMIT least(greatest(p_limit, 1), 100)
$$;

ALTER FUNCTION public.identify_tcg_cards(text,text,text[],integer) RESET hnsw.ef_search;
ALTER FUNCTION public.identify_tcg_cards(text,text,text[],integer) RESET hnsw.iterative_scan;
