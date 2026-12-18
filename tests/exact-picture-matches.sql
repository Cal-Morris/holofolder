-- Read-only smoke test against a populated catalogue.
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
DO $$
DECLARE q public.tcg_card_embeddings; total integer; hits integer; self_hits integer;
BEGIN
  SELECT * INTO STRICT q FROM public.tcg_card_embeddings LIMIT 1;
  SELECT count(*) INTO total FROM public.tcg_card_embeddings WHERE model=q.model;
  SELECT count(*),count(*) FILTER (WHERE card_id=q.card_id AND lang=q.lang)
    INTO hits,self_hits FROM public.similar_tcg_cards(q.card_id,q.lang,q.model,100);
  ASSERT hits = least(100,total-1) AND self_hits = 0;
  ASSERT NOT EXISTS(SELECT FROM public.similar_tcg_cards(q.card_id,q.lang,'missing-model',60));
  ASSERT EXISTS(SELECT FROM public.identify_tcg_cards(q.embedding::text,q.model,ARRAY[q.lang],20)
                WHERE lang=q.lang AND similarity>0.999);
END $$;
ROLLBACK;
