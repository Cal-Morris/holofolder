BEGIN;
DO $$
DECLARE fixture uuid:=gen_random_uuid(); address text:=fixture::text||'@example.invalid'; r record;
BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.admin_offer_directory()','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.reserve_manual_offer(uuid,text,timestamptz,text,bigint,integer)','EXECUTE');
 INSERT INTO auth.users(id,email,created_at,is_anonymous) VALUES(fixture,address,now(),false);
 SELECT * INTO STRICT r FROM public.admin_offer_directory() WHERE user_id=fixture;
 ASSERT r.manual_status='Unavailable';
 ASSERT NOT EXISTS(SELECT FROM public.reserve_manual_offer(fixture,address,null,r.plan,r.binders,r.allowance));
 UPDATE auth.users SET email_confirmed_at=now() WHERE id=fixture;
 ASSERT NOT EXISTS(SELECT FROM public.reserve_manual_offer(fixture,'wrong@example.invalid',null,r.plan,r.binders,r.allowance));
 ASSERT EXISTS(SELECT FROM public.reserve_manual_offer(fixture,address,null,r.plan,r.binders,r.allowance) WHERE token IS NOT NULL);
 ASSERT NOT EXISTS(SELECT FROM public.reserve_manual_offer(fixture,address,null,r.plan,r.binders,r.allowance));
 SELECT * INTO STRICT r FROM public.admin_offer_directory() WHERE user_id=fixture;
 ASSERT NOT r.eligible AND r.manual_status='No personalised opt-in';
 ASSERT EXISTS(SELECT FROM public.reserve_manual_offer(fixture,address,r.contacted,r.plan,r.binders,r.allowance));
 SELECT * INTO STRICT r FROM public.admin_offer_directory() WHERE user_id=fixture;
 UPDATE public.feedback_contacts SET opted_in_at=null WHERE user_id=fixture;
 ASSERT NOT EXISTS(SELECT FROM public.reserve_manual_offer(fixture,address,r.contacted,r.plan,r.binders,r.allowance));
 ASSERT (SELECT manual_status='Unsubscribed' FROM public.admin_offer_directory() WHERE user_id=fixture);
 UPDATE public.feedback_contacts SET opted_in_at=now(),personalised_at=now() WHERE user_id=fixture;
 ASSERT EXISTS(SELECT FROM public.reserve_manual_offer(fixture,address,r.contacted,r.plan,r.binders,r.allowance));
END $$;
ROLLBACK;
