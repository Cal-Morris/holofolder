import 'server-only';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getFirstPartyUser } from '@/lib/supabase/session-user';

export async function feedbackUser() {
  const {
    data: { user },
  } = await getFirstPartyUser(await createClient());
  if (!user?.email_confirmed_at || user.is_anonymous) notFound();
  return user;
}

export async function requireAdmin() {
  const user = await feedbackUser();
  if (user.id !== '38508e7d-e825-424c-bab2-e344d04384a2' || user.email !== 'me@callum.io') notFound();
  return user.id;
}
