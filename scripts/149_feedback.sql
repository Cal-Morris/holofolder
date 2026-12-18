BEGIN;
CREATE TABLE IF NOT EXISTS public.feedback_contacts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  opted_in_at timestamptz,
  unsubscribe_token uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  claimed_at timestamptz,
  message_id text,
  feedback text CHECK (length(feedback) BETWEEN 1 AND 2000),
  replied_at timestamptz
);
ALTER TABLE public.feedback_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedback_contacts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.feedback_contacts TO service_role;

CREATE OR REPLACE FUNCTION public.feedback_candidates() RETURNS TABLE(user_id uuid,email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT u.id,u.email::text FROM auth.users u
  JOIN public.feedback_contacts f ON f.user_id=u.id
  WHERE f.opted_in_at IS NOT NULL AND f.claimed_at IS NULL AND f.feedback IS NULL
    AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND u.deleted_at IS NULL
    AND NOT u.is_anonymous AND (u.banned_until IS NULL OR u.banned_until < now())
    AND u.created_at <= now()-interval '7 days'
    AND coalesce(u.last_sign_in_at,u.created_at) <= now()-interval '7 days'
    AND NOT public.billing_has_paid(u.id)
    AND NOT EXISTS (SELECT FROM public.partnerships p WHERE u.id IN (p.user1_id,p.user2_id) AND p.owner_user_id<>u.id)
    AND NOT EXISTS (SELECT FROM auth.sessions s WHERE s.user_id=u.id AND greatest(s.created_at,s.refreshed_at AT TIME ZONE 'UTC') > now()-interval '7 days')
    AND NOT EXISTS (SELECT FROM public.collection_activity a WHERE a.actor_user_id=u.id AND a.recorded_at > now()-interval '7 days')
    AND NOT EXISTS (SELECT FROM public.collector_events e WHERE e.actor_id=u.id AND e.occurred_at > now()-interval '7 days')
  ORDER BY u.created_at,u.id
$$;
REVOKE ALL ON FUNCTION public.feedback_candidates() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.feedback_candidates() TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
