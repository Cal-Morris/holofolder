import { composeOffer } from './offer';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/server/feedback';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendResendEmail } from '@/lib/trial-ending-email';
import { billingLifetimePriceId } from '@/lib/server/stripe';

export function sendingIssue() {
  if (process.env.VERCEL_ENV !== 'production') return 'Invitations can only be sent from production.';
  if (!process.env.FEEDBACK_RESEND_API_KEY) return 'Add FEEDBACK_RESEND_API_KEY in Vercel to enable invitations.';
  if (!billingLifetimePriceId()) return 'Configure Lifetime checkout before offering the feedback discount.';
  return null;
}

export const invitation = `Hey,

What got in the way when you tried Holo Folder? Was anything confusing, missing or just more effort than it was worth?

A sentence or two would really help. Positive or negative, your feedback gets you 50% off Lifetime (£39.50 once). This price stays available to you after the launch offer ends. Offers don't stack.

Sign in with this account and leave feedback at https://holofolder.com/app/feedback

Thanks,
Cal at Holo Folder`;

export async function sendInvitations(ids: string[]) {
  'use server';
  await requireAdmin();
  const apiKey = process.env.FEEDBACK_RESEND_API_KEY;
  if (!apiKey || sendingIssue()) throw new Error('Feedback email is unavailable');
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

export async function sendOffer(
  id: string,
  email: string,
  binders: number,
  allowance: number,
  plan: string,
  previous: string | null,
  form: FormData,
) {
  'use server';
  await requireAdmin();
  const apiKey = process.env.FEEDBACK_RESEND_API_KEY;
  const offer = composeOffer(form);
  if (!apiKey || process.env.VERCEL_ENV !== 'production' || !offer)
    throw new Error('Check email settings and offer details.');
  const db = createAdminClient();
  const { data: claim, error } = await db
    .rpc('reserve_collector_offer', {
      target: id,
      recipient: email,
      previous,
      expected_plan: plan,
      total: binders,
      cap: allowance,
    })
    .maybeSingle<{ send_id: string; token: string }>();
  if (error || !claim) throw new Error('Offer unavailable or already submitted. Refresh the Growth Centre.');
  try {
    const message = await sendResendEmail({
      apiKey,
      from: process.env.TRIAL_EMAIL_FROM || 'Holo Folder <hello@mail.holofolder.com>',
      to: email,
      subject: offer.subject,
      text: offer.text + claim.token,
      idempotencyKey: 'collector-offer/' + claim.send_id,
    });
    const saved = await db.from('collector_offers').update({ message_id: message }).eq('id', claim.send_id);
    if (saved.error) throw new Error('Check delivery in Resend.');
  } finally {
    revalidatePath('/admin');
  }
}
