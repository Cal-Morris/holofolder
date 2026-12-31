BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.feedback_contacts
  ADD COLUMN IF NOT EXISTS personalised_at timestamptz,
  ADD COLUMN IF NOT EXISTS offer_claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS offer_template text,
  ADD COLUMN IF NOT EXISTS offer_message_id text;

CREATE OR REPLACE FUNCTION public.admin_collectors(target uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid,email text,edits bigint,days bigint,week bigint,last_edit timestamptz,
  actions jsonb,binders bigint,allowance integer,plan text,eligible boolean,contacted timestamptz,
  template text,accepted boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
WITH activity AS (
 SELECT actor_user_id id, action,recorded_at FROM public.collection_activity
 WHERE actor_kind='user' AND recorded_at>=now()-interval '30 days'
 AND (target IS NULL OR actor_user_id=target)
), stats AS (
 SELECT id,count(*) edits,count(DISTINCT (recorded_at AT TIME ZONE 'Europe/London')::date) days,
 count(*) FILTER(WHERE recorded_at>=now()-interval '7 days') week,max(recorded_at) last_edit
 FROM activity GROUP BY id
), breakdown AS (
 SELECT id,jsonb_object_agg(action,n) actions FROM (SELECT id,action,count(*) n FROM activity GROUP BY id,action) a GROUP BY id
), people AS (
 SELECT u.id,u.email::text, s.edits,s.days,s.week,s.last_edit,b.actions,
 (SELECT count(*) FROM public.binders WHERE owner_user_id=u.id) binders,
 c.free_binder_limit allowance,
 CASE WHEN EXISTS(SELECT FROM public.partnerships p WHERE u.id IN(p.user1_id,p.user2_id) AND p.owner_user_id<>u.id) THEN 'Partner'
 WHEN public.billing_has_paid(u.id) THEN 'Premium or trial' ELSE 'Free' END plan,
 f.opted_in_at IS NOT NULL AND f.personalised_at=f.opted_in_at AND f.claimed_at IS NULL
 AND f.feedback IS NULL AND f.offer_claimed_at IS NULL AND u.email_confirmed_at IS NOT NULL
 AND u.email IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<now()) AND public.billing_enforced() permission,
 f.offer_claimed_at,f.offer_template,f.offer_message_id IS NOT NULL accepted
 FROM stats s JOIN breakdown b USING(id) JOIN auth.users u USING(id)
 LEFT JOIN public.feedback_contacts f ON f.user_id=u.id JOIN public.billing_configuration c ON c.id
 WHERE u.deleted_at IS NULL AND NOT u.is_anonymous
)
SELECT id,email,edits,days,week,last_edit,actions,binders,allowance,plan,
 coalesce(permission AND plan='Free' AND week>0 AND (binders>=allowance OR days>=3),false),
 offer_claimed_at,offer_template,accepted FROM people ORDER BY edits DESC,last_edit DESC,id
$$;
REVOKE ALL ON FUNCTION public.admin_collectors(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_collectors(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.claim_collector_offer(target uuid,recipient text,kind text,total bigint,cap integer)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE public.feedback_contacts f SET offer_claimed_at=now(),offer_template=kind
 FROM public.admin_collectors(target) a
 WHERE f.user_id=target AND a.user_id=target AND a.email=recipient AND a.eligible
 AND a.binders=total AND a.allowance=cap AND kind=CASE WHEN total>=cap THEN 'binders' ELSE 'insights' END
 AND f.opted_in_at=f.personalised_at AND f.offer_claimed_at IS NULL AND f.claimed_at IS NULL AND f.feedback IS NULL
 RETURNING f.unsubscribe_token
$$;
REVOKE ALL ON FUNCTION public.claim_collector_offer(uuid,text,text,bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_collector_offer(uuid,text,text,bigint,integer) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
