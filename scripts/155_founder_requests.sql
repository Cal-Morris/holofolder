BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE IF NOT EXISTS public.founder_requests (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 email text NOT NULL,
 question text NOT NULL CHECK(length(btrim(question)) BETWEEN 1 AND 1500),
 offer boolean NOT NULL DEFAULT false,
 requested_at timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz,
 message_id text
);
ALTER TABLE public.founder_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.founder_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.founder_requests TO service_role;

-- An unsubscribe also withdraws any outstanding offer request.
CREATE OR REPLACE FUNCTION holo_rpc_private.withdraw_offer_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM public.founder_requests WHERE user_id=NEW.user_id AND offer AND claimed_at IS NULL;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS withdraw_offer_request ON public.feedback_contacts;
CREATE TRIGGER withdraw_offer_request AFTER UPDATE OF opted_in_at ON public.feedback_contacts
 FOR EACH ROW WHEN (NEW.opted_in_at IS NULL) EXECUTE FUNCTION holo_rpc_private.withdraw_offer_request();

CREATE OR REPLACE FUNCTION public.claim_founder_reply(request_id uuid,recipient text,with_offer boolean)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE public.founder_requests r SET claimed_at=now()
 FROM auth.users u, public.feedback_contacts f
 WHERE r.id=request_id AND r.claimed_at IS NULL AND r.requested_at>now()-interval '14 days'
 AND r.offer=with_offer AND r.email=recipient AND u.id=r.user_id AND u.email=r.email
 AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND NOT u.is_anonymous
 AND (u.banned_until IS NULL OR u.banned_until<now()) AND f.user_id=u.id
 RETURNING f.unsubscribe_token
$$;
REVOKE ALL ON FUNCTION public.claim_founder_reply(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_founder_reply(uuid,text,boolean) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
