-- Run in a transaction after 154. No mail or persisted accounts.
BEGIN;
DO $$
DECLARE fixture uuid:=gen_random_uuid(); address text:=fixture::text||'@example.invalid'; r record;
BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.admin_collectors(uuid)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.claim_collector_offer(uuid,text,text,bigint,integer)','EXECUTE');
 INSERT INTO auth.users(id,email,created_at,email_confirmed_at,is_anonymous)
 VALUES(fixture,address,now()-interval '14 days',now(),false);
 INSERT INTO public.collection_activity(owner_user_id,actor_user_id,actor_kind,action,recorded_at)
 SELECT fixture,fixture,'user','inventory.assign',now()-n*interval '1 day' FROM generate_series(0,2) n;
 INSERT INTO public.feedback_contacts(user_id,opted_in_at) VALUES(fixture,now());
 SELECT * INTO STRICT r FROM public.admin_collectors(fixture);
 ASSERT r.days=3 AND r.edits=3 AND NOT r.eligible;
 UPDATE public.feedback_contacts SET personalised_at=opted_in_at WHERE user_id=fixture;
 ASSERT public.claim_collector_offer(fixture,'other@example.invalid','insights',r.binders,r.allowance) IS NULL;
 ASSERT public.claim_collector_offer(fixture,address,'binders',r.binders,r.allowance) IS NULL;
 UPDATE public.feedback_contacts SET opted_in_at=NULL WHERE user_id=fixture;
 ASSERT public.claim_collector_offer(fixture,address,'insights',r.binders,r.allowance) IS NULL;
 UPDATE public.feedback_contacts SET opted_in_at=personalised_at WHERE user_id=fixture;
 ASSERT public.claim_collector_offer(fixture,address,'insights',r.binders,r.allowance) IS NOT NULL;
 ASSERT public.claim_collector_offer(fixture,address,'insights',r.binders,r.allowance) IS NULL;
END $$;
ROLLBACK;
