BEGIN;
CREATE OR REPLACE FUNCTION public.admin_overview(admin_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE id = admin_id
      AND id = '38508e7d-e825-424c-bab2-e344d04384a2'
      AND email = 'me@callum.io' AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL
  ) THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN (
    WITH accounts AS (
      SELECT id, created_at, last_sign_in_at FROM auth.users WHERE deleted_at IS NULL AND NOT is_anonymous
    ), recent AS (
      SELECT id, last_sign_in_at AS at FROM accounts
      UNION ALL SELECT user_id, refreshed_at AT TIME ZONE 'UTC' FROM auth.sessions
      UNION ALL SELECT actor_user_id, recorded_at FROM public.collection_activity WHERE actor_kind = 'user'
    ), activity AS (
      SELECT r.id, max(r.at) AS last_seen FROM recent r JOIN accounts USING (id)
      WHERE r.at >= now() - interval '30 days' GROUP BY r.id
    ), binders AS (
      SELECT collection_id FROM public.storage_collection_state WHERE kind = 'binder'
    ), features AS (
      SELECT CASE action
        WHEN 'inventory.assign' THEN 'Card assignments'
        WHEN 'inventory.setFinish' THEN 'Finish changes'
        WHEN 'inventory.removeOwned' THEN 'Cards marked unowned'
        WHEN 'inventory.bulk' THEN 'Bulk inventory edits'
        WHEN 'slots.bulk' THEN 'Bulk slot edits'
        WHEN 'slots.move' THEN 'Slot moves'
        WHEN 'slots.layout' THEN 'Layout edits'
        WHEN 'collection.create' THEN 'Collection creations'
      END AS label, actor_user_id
      FROM public.collection_activity WHERE actor_kind = 'user' AND recorded_at >= now() - interval '30 days'
    )
    SELECT jsonb_build_object(
      'accounts', (SELECT count(*) FROM accounts),
      'signups', (SELECT count(*) FROM accounts WHERE created_at >= now() - interval '7 days'),
      'monthlySignups', (SELECT count(*) FROM accounts WHERE created_at >= now() - interval '30 days'),
      'daily', count(*) FILTER (WHERE last_seen >= now() - interval '24 hours'),
      'weekly', count(*) FILTER (WHERE last_seen >= now() - interval '7 days'),
      'monthly', count(*),
      'binders', (SELECT count(*) FROM binders),
      'cards', (SELECT count(*) FROM public.inventory_placements JOIN binders USING (collection_id) WHERE slot_id IS NOT NULL),
      'wanted', (SELECT count(*) FROM public.binder_slots JOIN binders USING (collection_id) WHERE status = 'wishlisted'),
      'shared', (SELECT count(DISTINCT binder_id) FROM public.binder_shares JOIN binders ON binder_id = collection_id WHERE is_enabled),
      'features', coalesce((SELECT jsonb_agg(f ORDER BY actions DESC, label) FROM (
        SELECT label, count(*) AS actions, count(DISTINCT actor_user_id) AS users
        FROM features WHERE label IS NOT NULL GROUP BY label
      ) f), '[]'::jsonb),
      'bytes', pg_database_size(current_database()), 'asOf', now()
    ) FROM activity
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_overview(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview(uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
