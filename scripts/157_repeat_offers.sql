BEGIN;
-- Marketing consent is independent of activity, feedback and billing.
CREATE TABLE IF NOT EXISTS public.collector_offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 claimed_at timestamptz NOT NULL,
 template text NOT NULL,
 message_id text,
 UNIQUE(user_id,claimed_at)
);
ALTER TABLE public.collector_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.collector_offers FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE(message_id) ON public.collector_offers TO service_role;
CREATE OR REPLACE FUNCTION public.admin_growth()
RETURNS TABLE(user_id uuid,email text,joined timestamptz,last_edit timestamptz,edits bigint,week bigint,
 days bigint,actions jsonb,plan text,allowance integer,binders bigint,library jsonb,
 eligible boolean,contacted timestamptz,template text,accepted boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH slots AS (
 SELECT s.owner_user_id,s.collection_id,count(*) slots,count(p.slot_id) placed,
 count(*) FILTER(WHERE s.status='wishlisted') wanted
 FROM public.binder_slots s LEFT JOIN public.inventory_placements p
 ON p.collection_id=s.collection_id AND p.owner_user_id=s.owner_user_id AND p.slot_id=s.id
 GROUP BY s.owner_user_id,s.collection_id
 ), libraries AS (
 SELECT b.owner_user_id,count(*) n,jsonb_agg(jsonb_build_object(
 'id',b.id,'name',b.name,'placed',coalesce(s.placed,0),'slots',coalesce(s.slots,0),
 'wanted',coalesce(s.wanted,0),'kind',coalesce(st.kind,'binder'))
 ORDER BY b.sort_order,b.id) items
 FROM public.binders b LEFT JOIN slots s ON s.collection_id=b.id AND s.owner_user_id=b.owner_user_id
 LEFT JOIN public.storage_collection_state st ON st.collection_id=b.id AND st.owner_user_id=b.owner_user_id
 GROUP BY b.owner_user_id
 ), last_edits AS (
 SELECT actor_user_id,max(recorded_at) latest FROM public.collection_activity
 WHERE actor_kind='user' GROUP BY actor_user_id
 )
 SELECT u.id,u.email::text,u.created_at,e.latest,coalesce(a.edits,0),coalesce(a.week,0),coalesce(a.days,0),
 coalesce(a.actions,'{}'::jsonb),coalesce(a.plan,CASE
 WHEN EXISTS(SELECT FROM public.partnerships p WHERE u.id IN(p.user1_id,p.user2_id) AND p.owner_user_id<>u.id) THEN 'Partner'
 WHEN public.billing_has_paid(u.id) THEN 'Premium or trial' ELSE 'Free' END),
 c.free_binder_limit,coalesce(l.n,0),coalesce(l.items,'[]'::jsonb),coalesce(f.opted_in_at=f.personalised_at AND u.email_confirmed_at IS NOT NULL
 AND (u.banned_until IS NULL OR u.banned_until<now()),false),
 f.offer_claimed_at,f.offer_template,coalesce(o.message_id,f.offer_message_id) IS NOT NULL
 FROM auth.users u LEFT JOIN public.admin_collectors() a ON a.user_id=u.id
 LEFT JOIN libraries l ON l.owner_user_id=u.id LEFT JOIN last_edits e ON e.actor_user_id=u.id
 LEFT JOIN public.feedback_contacts f ON f.user_id=u.id LEFT JOIN public.collector_offers o ON o.user_id=u.id AND o.claimed_at=f.offer_claimed_at JOIN public.billing_configuration c ON c.id
 WHERE u.deleted_at IS NULL AND NOT u.is_anonymous AND u.email IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.admin_growth() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth() TO service_role;

-- A rendered form can reserve once. Only a freshly loaded form can send another offer.
CREATE OR REPLACE FUNCTION public.reserve_collector_offer(target uuid,recipient text,previous timestamptz,
 expected_plan text,total bigint,cap integer)
RETURNS TABLE(send_id uuid,token uuid) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH reserved AS (
 UPDATE public.feedback_contacts f SET offer_claimed_at=clock_timestamp(),offer_message_id=NULL,
 offer_template=CASE WHEN a.plan<>'Free' THEN 'personal' WHEN total>=cap THEN 'binders' ELSE 'insights' END
 FROM public.admin_growth() a
 WHERE a.user_id=target AND f.user_id=a.user_id AND a.email=recipient AND a.eligible
 AND a.plan=expected_plan AND a.binders=total AND a.allowance=cap
 AND f.opted_in_at=f.personalised_at AND f.offer_claimed_at IS NOT DISTINCT FROM previous
 RETURNING f.user_id,f.offer_claimed_at,f.offer_template,f.unsubscribe_token
 ), saved AS (
 INSERT INTO public.collector_offers(user_id,claimed_at,template)
 SELECT user_id,offer_claimed_at,offer_template FROM reserved RETURNING id
 )
 SELECT saved.id,reserved.unsubscribe_token FROM saved CROSS JOIN reserved
$$;
REVOKE ALL ON FUNCTION public.reserve_collector_offer(uuid,text,timestamptz,text,bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_collector_offer(uuid,text,timestamptz,text,bigint,integer) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
