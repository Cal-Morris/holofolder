BEGIN;
SET LOCAL lock_timeout='3s';
ALTER TABLE public.feedback_contacts ADD COLUMN IF NOT EXISTS unsubscribed_at timestamptz;
-- Preserve withdrawals recorded before the explicit timestamp existed.
UPDATE public.feedback_contacts SET unsubscribed_at=now()
WHERE opted_in_at IS NULL AND unsubscribed_at IS NULL AND (personalised_at IS NOT NULL OR claimed_at IS NOT NULL);

CREATE OR REPLACE FUNCTION holo_rpc_private.record_offer_preference() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 NEW.unsubscribed_at:=CASE WHEN NEW.opted_in_at IS NULL THEN now() END;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS record_offer_preference ON public.feedback_contacts;
CREATE TRIGGER record_offer_preference BEFORE UPDATE OF opted_in_at ON public.feedback_contacts
 FOR EACH ROW EXECUTE FUNCTION holo_rpc_private.record_offer_preference();

CREATE OR REPLACE FUNCTION public.admin_offer_directory()
RETURNS TABLE(user_id uuid,email text,joined timestamptz,last_edit timestamptz,edits bigint,week bigint,
 days bigint,actions jsonb,plan text,allowance integer,binders bigint,library jsonb,
 eligible boolean,contacted timestamptz,template text,accepted boolean,manual_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT g.*, CASE WHEN f.unsubscribed_at IS NOT NULL THEN 'Unsubscribed'
 WHEN u.email_confirmed_at IS NULL OR (u.banned_until IS NOT NULL AND u.banned_until>=now()) THEN 'Unavailable'
 WHEN g.eligible THEN 'Opted in' ELSE 'No personalised opt-in' END
 FROM public.admin_growth() g JOIN auth.users u ON u.id=g.user_id
 LEFT JOIN public.feedback_contacts f ON f.user_id=g.user_id
$$;
REVOKE ALL ON FUNCTION public.admin_offer_directory() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_offer_directory() TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_manual_offer(target uuid,recipient text,previous timestamptz,
 expected_plan text,total bigint,cap integer)
RETURNS TABLE(send_id uuid,token uuid) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH reserved AS (
 INSERT INTO public.feedback_contacts AS f(user_id,offer_claimed_at,offer_template)
 SELECT a.user_id,clock_timestamp(),'manual' FROM public.admin_offer_directory() a
 WHERE a.user_id=target AND a.email=recipient AND a.manual_status IN ('Opted in','No personalised opt-in')
 AND a.plan=expected_plan AND a.binders=total AND a.allowance=cap AND a.contacted IS NOT DISTINCT FROM previous
 ON CONFLICT(user_id) DO UPDATE SET offer_claimed_at=excluded.offer_claimed_at,
 offer_template=excluded.offer_template,offer_message_id=NULL
 WHERE f.unsubscribed_at IS NULL AND f.offer_claimed_at IS NOT DISTINCT FROM previous
 RETURNING f.user_id,f.offer_claimed_at,f.offer_template,f.unsubscribe_token
 ), saved AS (
 INSERT INTO public.collector_offers(user_id,claimed_at,template)
 SELECT user_id,offer_claimed_at,offer_template FROM reserved RETURNING id
 )
 SELECT saved.id,reserved.unsubscribe_token FROM saved CROSS JOIN reserved
$$;
REVOKE ALL ON FUNCTION public.reserve_manual_offer(uuid,text,timestamptz,text,bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_manual_offer(uuid,text,timestamptz,text,bigint,integer) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
