BEGIN;
DO $$
DECLARE fixture uuid:=gen_random_uuid(); address text:=fixture::text||'@example.invalid'; req uuid;
BEGIN
 ASSERT NOT has_table_privilege('authenticated','public.founder_requests','SELECT,INSERT,UPDATE,DELETE');
 ASSERT NOT has_function_privilege('anon','public.claim_founder_reply(uuid,text,boolean)','EXECUTE');
 INSERT INTO auth.users(id,email,created_at,email_confirmed_at,is_anonymous) VALUES(fixture,address,now(),now(),false);
 INSERT INTO public.feedback_contacts(user_id) VALUES(fixture);
 INSERT INTO public.founder_requests(user_id,email,question) VALUES(fixture,address,'Help') RETURNING id INTO req;
 ASSERT public.claim_founder_reply(req,address,true) IS NULL;
 ASSERT public.claim_founder_reply(req,'wrong@example.invalid',false) IS NULL;
 ASSERT public.claim_founder_reply(req,address,false) IS NOT NULL;
 ASSERT public.claim_founder_reply(req,address,false) IS NULL;
 DELETE FROM public.founder_requests WHERE user_id=fixture;
 INSERT INTO public.founder_requests(user_id,email,question,offer) VALUES(fixture,address,'Offer',true) RETURNING id INTO req;
 UPDATE public.feedback_contacts SET opted_in_at=NULL WHERE user_id=fixture;
 ASSERT public.claim_founder_reply(req,address,true) IS NULL;
 INSERT INTO public.founder_requests(user_id,email,question,offer,requested_at) VALUES(fixture,address,'Offer',true,now()-interval '15 days') RETURNING id INTO req;
 ASSERT public.claim_founder_reply(req,address,true) IS NULL;
 UPDATE public.founder_requests SET requested_at=now() WHERE id=req;
 ASSERT public.claim_founder_reply(req,address,true) IS NOT NULL;
 ASSERT (SELECT opted_in_at IS NULL FROM public.feedback_contacts WHERE user_id=fixture);
END $$;
ROLLBACK;
