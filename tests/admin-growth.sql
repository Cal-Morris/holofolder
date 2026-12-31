BEGIN;
DO $$
DECLARE b record;
BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.admin_growth()','execute');
 ASSERT NOT has_function_privilege('anon','public.admin_growth()','execute');
 ASSERT NOT has_function_privilege('authenticated','public.admin_binder_page(uuid,uuid,integer)','execute');
 ASSERT NOT has_function_privilege('anon','public.admin_binder_page(uuid,uuid,integer)','execute');
 ASSERT NOT EXISTS(SELECT FROM public.admin_growth() g WHERE g.binders<>jsonb_array_length(g.library)
 OR (g.edits=0 AND g.eligible) OR g.week>g.edits);
 SELECT owner_user_id,collection_id INTO b FROM public.binder_slots GROUP BY 1,2 ORDER BY count(*) DESC LIMIT 1;
 IF FOUND THEN
 ASSERT NOT EXISTS(SELECT FROM public.admin_binder_page(gen_random_uuid(),b.collection_id,0));
 ASSERT NOT EXISTS(SELECT FROM public.admin_binder_page(b.owner_user_id,b.collection_id,-1));
 ASSERT (SELECT count(*) FROM public.admin_binder_page(b.owner_user_id,b.collection_id,0)) BETWEEN 1 AND 24;
 ASSERT NOT EXISTS(SELECT FROM public.admin_binder_page(b.owner_user_id,b.collection_id,0) a
 JOIN public.admin_binder_page(b.owner_user_id,b.collection_id,1) z USING(slot_position));
 END IF;
END $$;
ROLLBACK;
