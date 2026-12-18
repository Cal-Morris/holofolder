-- Run with psql after 147–150. Never send mail or leave test preferences behind.
BEGIN;
DO $$
BEGIN
  ASSERT NOT has_function_privilege('anon','public.admin_overview(uuid)','EXECUTE');
  ASSERT NOT has_function_privilege('authenticated','public.admin_overview(uuid)','EXECUTE');
  ASSERT NOT has_function_privilege('authenticated','public.feedback_candidates()','EXECUTE');
  ASSERT NOT has_table_privilege('authenticated','public.feedback_contacts','SELECT,INSERT,UPDATE');
  ASSERT NOT EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
    AND prosecdef AND has_function_privilege('authenticated',oid,'EXECUTE')
    AND proname IN ('billing_has_paid','billing_enforced','billing_partner_allowed','get_billing_access',
    'claim_account_username','set_binder_public_slug','sync_binder_history','inventory_read_scope_v2'));
  ASSERT has_function_privilege('authenticated','public.inventory_read_scope_v2()','EXECUTE');
  ASSERT NOT EXISTS (SELECT FROM public.feedback_candidates() c JOIN public.feedback_contacts f USING(user_id)
    WHERE f.opted_in_at IS NULL OR f.claimed_at IS NOT NULL OR public.billing_has_paid(c.user_id));
  BEGIN
    PERFORM public.admin_overview(gen_random_uuid());
    RAISE EXCEPTION 'unexpected admin access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;

-- Exercise invitation eligibility without enrolling or contacting a real account.
BEGIN;
DO $$
DECLARE fixture uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id,email,created_at,email_confirmed_at,last_sign_in_at,is_anonymous)
    VALUES(fixture,fixture::text||'@example.invalid',now()-interval '10 days',now(),now()-interval '8 days',false);
  ASSERT NOT EXISTS(SELECT FROM public.feedback_candidates() WHERE user_id=fixture);
  INSERT INTO public.feedback_contacts(user_id,opted_in_at) VALUES(fixture,now());
  ASSERT EXISTS(SELECT FROM public.feedback_candidates() WHERE user_id=fixture);
  UPDATE auth.users SET last_sign_in_at=now() WHERE id=fixture;
  ASSERT NOT EXISTS(SELECT FROM public.feedback_candidates() WHERE user_id=fixture);
  UPDATE auth.users SET last_sign_in_at=now()-interval '8 days' WHERE id=fixture;
  UPDATE public.feedback_contacts SET opted_in_at=NULL WHERE user_id=fixture;
  ASSERT NOT EXISTS(SELECT FROM public.feedback_candidates() WHERE user_id=fixture);
  UPDATE public.feedback_contacts SET opted_in_at=now(),claimed_at=now() WHERE user_id=fixture;
  ASSERT NOT EXISTS(SELECT FROM public.feedback_candidates() WHERE user_id=fixture);
END $$;
ROLLBACK;
