import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/server/feedback';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendResendEmail } from '@/lib/trial-ending-email';
import { billingLifetimePriceId } from '@/lib/server/stripe';

export const invitation = `Hey,

What got in the way when you tried Holo Folder? Was anything confusing, missing or just more effort than it was worth?

A sentence or two would really help. Positive or negative, your feedback gets you 50% off Lifetime (£39.50 once). That's the same price as our launch offer, and yours stays available after it ends. Offers don't stack.

Sign in with this account and leave feedback at https://holofolder.com/app/feedback

Thanks,
Cal at Holo Folder`;

export async function sendInvitations(ids: string[]) {
  'use server';
  await requireAdmin();
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !billingLifetimePriceId() || process.env.VERCEL_ENV !== 'production')
    throw new Error('Feedback email is unavailable');
  const db = createAdminClient();
  const { data, error } = await db.rpc('feedback_candidates').in('user_id', ids.slice(0, 10));
  if (error) throw new Error('Cannot check recipients');
  for (const row of data) {
    // oxlint-disable-next-line react-doctor/async-await-in-loop -- reserve each email just before sending to avoid concurrent mail bursts
    const { data: claim, error: failed } = await db
      .from('feedback_contacts')
      .update({ claimed_at: new Date().toISOString() })
      .eq('user_id', row.user_id)
      .not('opted_in_at', 'is', null)
      .is('claimed_at', null)
      .select('unsubscribe_token')
      .maybeSingle();
    if (failed) throw new Error('Cannot reserve invitation');
    if (!claim) continue;
    const message = await sendResendEmail({
      apiKey,
      from: process.env.TRIAL_EMAIL_FROM || 'Holo Folder <hello@mail.holofolder.com>',
      to: row.email,
      subject: 'What would make Holo Folder more useful to you?',
      text:
        invitation +
        '\n\nYou opted in to Holo Folder marketing emails. Unsubscribe at https://holofolder.com/app/feedback/unsubscribe?token=' +
        claim.unsubscribe_token,
      idempotencyKey: 'feedback/' + row.user_id,
    });
    const saved = await db.from('feedback_contacts').update({ message_id: message }).eq('user_id', row.user_id);
    if (saved.error) throw new Error('Check delivery in Resend');
  }
  revalidatePath('/admin');
}
