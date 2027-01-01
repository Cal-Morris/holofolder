BEGIN;
DO $$
DECLARE fixture uuid:=gen_random_uuid(); address text:=fixture::text||'@example.invalid'; r record; first_id uuid; second_id uuid;
BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.reserve_collector_offer(uuid,text,timestamptz,text,bigint,integer)','EXECUTE');
 ASSERT NOT has_table_privilege('anon','public.collector_offers','SELECT');
 INSERT INTO auth.users(id,email,created_at,email_confirmed_at,is_anonymous) VALUES(fixture,address,now(),now(),false);
 INSERT INTO public.feedback_contacts(user_id,opted_in_at,claimed_at,feedback) VALUES(fixture,now(),now(),'Thanks');
 SELECT * INTO STRICT r FROM public.admin_growth() WHERE user_id=fixture;
 ASSERT NOT r.eligible AND r.edits=0;
 UPDATE public.feedback_contacts SET personalised_at=opted_in_at WHERE user_id=fixture;
 ASSERT NOT EXISTS(SELECT FROM public.reserve_collector_offer(fixture,'wrong@example.invalid',null,r.plan,r.binders,r.allowance));
 SELECT send_id INTO STRICT first_id FROM public.reserve_collector_offer(fixture,address,null,r.plan,r.binders,r.allowance);
 ASSERT NOT EXISTS(SELECT FROM public.reserve_collector_offer(fixture,address,null,r.plan,r.binders,r.allowance));
 UPDATE public.collector_offers SET message_id='test' WHERE id=first_id;
 SELECT * INTO STRICT r FROM public.admin_growth() WHERE user_id=fixture;
 ASSERT r.eligible AND r.accepted;
 SELECT send_id INTO STRICT second_id FROM public.reserve_collector_offer(fixture,address,r.contacted,r.plan,r.binders,r.allowance);
 ASSERT first_id<>second_id;
 SELECT * INTO STRICT r FROM public.admin_growth() WHERE user_id=fixture;
 ASSERT NOT r.accepted;
 UPDATE public.feedback_contacts SET opted_in_at=null WHERE user_id=fixture;
 ASSERT NOT EXISTS(SELECT FROM public.reserve_collector_offer(fixture,address,r.contacted,r.plan,r.binders,r.allowance));
END $$;
ROLLBACK;
