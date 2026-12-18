-- Policies follow the original function OIDs into a schema outside the Data API.
-- Keep the existing RPC signatures for the app. Only expose the caller's own partner check.
BEGIN;
SET LOCAL lock_timeout = '2s';
CREATE SCHEMA IF NOT EXISTS holo_rpc_private;
REVOKE ALL ON SCHEMA holo_rpc_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA holo_rpc_private TO authenticated, service_role;

DO $migration$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p
    WHERE p.pronamespace='public'::regnamespace AND p.prosecdef AND p.oid IN (
      'public.billing_enforced()'::regprocedure, 'public.billing_has_paid(uuid)'::regprocedure,
      'public.billing_partner_allowed(uuid,uuid)'::regprocedure,
      'public.claim_account_username(text)'::regprocedure,
      'public.set_binder_public_slug(uuid,text)'::regprocedure,
      'public.inventory_read_scope_v2()'::regprocedure,
      'public.sync_binder_history(uuid,uuid,uuid,uuid,jsonb)'::regprocedure
    )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET SCHEMA holo_rpc_private', f.signature);
  END LOOP;
END
$migration$;

CREATE OR REPLACE FUNCTION public.billing_enforced() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT holo_rpc_private.billing_enforced() $$;
CREATE OR REPLACE FUNCTION public.billing_has_paid(owner_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT holo_rpc_private.billing_has_paid(owner_id) $$;
CREATE OR REPLACE FUNCTION public.billing_partner_allowed(owner_id uuid,actor_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT (current_user <> 'authenticated' OR actor_id=auth.uid()) AND holo_rpc_private.billing_partner_allowed(owner_id,actor_id) $$;
CREATE OR REPLACE FUNCTION public.claim_account_username(p_username text) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT holo_rpc_private.claim_account_username(p_username) $$;
CREATE OR REPLACE FUNCTION public.set_binder_public_slug(requested_binder_id uuid,requested_slug text) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT holo_rpc_private.set_binder_public_slug(requested_binder_id,requested_slug) $$;
CREATE OR REPLACE FUNCTION public.inventory_read_scope_v2() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT holo_rpc_private.inventory_read_scope_v2() $$;
CREATE OR REPLACE FUNCTION public.sync_binder_history(target_binder uuid,expected_owner uuid,expected_account uuid,device_id uuid,actions jsonb DEFAULT '[]'::jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT holo_rpc_private.sync_binder_history(target_binder,expected_owner,expected_account,device_id,actions) $$;

REVOKE ALL ON FUNCTION public.billing_enforced(),public.billing_has_paid(uuid),public.get_billing_access(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_enforced(),public.billing_has_paid(uuid),public.get_billing_access(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.billing_partner_allowed(uuid,uuid),public.claim_account_username(text),public.set_binder_public_slug(uuid,text),public.inventory_read_scope_v2(),public.sync_binder_history(uuid,uuid,uuid,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.billing_partner_allowed(uuid,uuid),public.claim_account_username(text),public.set_binder_public_slug(uuid,text),public.inventory_read_scope_v2(),public.sync_binder_history(uuid,uuid,uuid,uuid,jsonb) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
