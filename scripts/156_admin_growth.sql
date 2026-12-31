BEGIN;
-- Keep the activity and offer rules in 154. Inactive owners still belong in the directory.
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
 c.free_binder_limit,coalesce(l.n,0),coalesce(l.items,'[]'::jsonb),coalesce(a.eligible,false),
 f.offer_claimed_at,f.offer_template,f.offer_message_id IS NOT NULL
 FROM auth.users u LEFT JOIN public.admin_collectors() a ON a.user_id=u.id
 LEFT JOIN libraries l ON l.owner_user_id=u.id LEFT JOIN last_edits e ON e.actor_user_id=u.id
 LEFT JOIN public.feedback_contacts f ON f.user_id=u.id JOIN public.billing_configuration c ON c.id
 WHERE u.deleted_at IS NULL AND NOT u.is_anonymous AND u.email IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.admin_growth() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_growth() TO service_role;

CREATE OR REPLACE FUNCTION public.admin_binder_page(account uuid,binder uuid,page_number integer)
RETURNS TABLE(slot_position integer,owned boolean,status text,identity jsonb,name_en text,series_id text,
 set_id text,local_id text,image_languages_json jsonb,external_ids_json jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH page AS (
 SELECT s.position,p.slot_id IS NOT NULL owned,s.status,coalesce(i.identity,s.target) identity
 FROM public.binder_slots s JOIN public.binders b ON b.id=s.collection_id AND b.owner_user_id=s.owner_user_id
 LEFT JOIN public.inventory_placements p ON p.slot_id=s.id AND p.collection_id=b.id AND p.owner_user_id=b.owner_user_id
 LEFT JOIN public.inventory_items i ON i.id=p.inventory_item_id AND i.owner_user_id=b.owner_user_id
 WHERE b.owner_user_id=account AND b.id=binder AND page_number>=0
 ORDER BY s.position,s.id LIMIT 24 OFFSET greatest(page_number,0)::bigint*24
 )
 SELECT p.position::integer,p.owned,p.status::text,p.identity,c.name_en,c.series_id,c.set_id,c.local_id,c.image_languages_json,c.external_ids_json
 FROM page p LEFT JOIN public.tcg_cards c ON c.id=p.identity->>'cardId' ORDER BY p.position
$$;
REVOKE ALL ON FUNCTION public.admin_binder_page(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_binder_page(uuid,uuid,integer) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
