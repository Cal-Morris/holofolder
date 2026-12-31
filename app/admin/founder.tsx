import { Mail } from 'lucide-react';
import { revalidatePath } from 'next/cache';
import AnalyticsPanel from '@/components/analytics/panel';
import { Button } from '@/components/ui/button';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/server/feedback';
import { sendResendEmail } from '@/lib/trial-ending-email';
import { founderMessage } from './founder-message';

async function respond(id: string, email: string, offer: boolean, form: FormData) {
  'use server';
  await requireAdmin();
  const apiKey = process.env.FEEDBACK_RESEND_API_KEY;
  const message = founderMessage(form.get('reply'), offer);
  if (!apiKey || process.env.VERCEL_ENV !== 'production' || !message || form.get('confirm') !== 'on')
    throw new Error('Check the reply and sending settings.');
  const db = createAdminClient();
  const { data: token, error } = await db.rpc('claim_founder_reply', {
    request_id: id,
    recipient: email,
    with_offer: offer,
  });
  if (error || !token) throw new Error('Request unavailable. Refresh before replying.');
  try {
    const sent = await sendResendEmail({
      apiKey,
      from: process.env.TRIAL_EMAIL_FROM || 'Holo Folder <hello@mail.holofolder.com>',
      to: email,
      subject: message.subject,
      text: message.text + (offer ? token : ''),
      idempotencyKey: 'founder/' + id,
    });
    const saved = await db.from('founder_requests').update({ message_id: sent }).eq('id', id);
    if (saved.error) throw new Error('Check sending status in Resend.');
  } finally {
    revalidatePath('/admin');
    revalidatePath('/feedback');
  }
}

export default async function FounderInbox() {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const { data, error } = await createAdminClient()
    .from('founder_requests')
    .select('id,email,question,offer,requested_at,claimed_at')
    .gte('requested_at', since)
    .is('message_id', null)
    .order('requested_at')
    .limit(50);
  if (error) return <p>Founder requests unavailable.</p>;
  const enabled = process.env.VERCEL_ENV === 'production' && !!process.env.FEEDBACK_RESEND_API_KEY;
  return (
    <AnalyticsPanel
      icon={Mail}
      title="Founder replies"
      note="One reply per request, valid for 14 days. The oldest 50 appear first."
    >
      {!data.length && <p className="text-sm">No outstanding requests.</p>}
      {data.map((r) => (
        <details key={r.id} className="border-border/60 border-t py-3 text-sm wrap-anywhere">
          <summary className="cursor-pointer font-medium">
            {r.email} · {r.offer ? 'Offer requested' : 'Question only'} ·{' '}
            {new Date(r.requested_at).toLocaleDateString('en-GB')}
          </summary>
          <blockquote className="my-3 whitespace-pre-wrap">{r.question}</blockquote>
          {r.claimed_at ? (
            <p>Reserved. Check Resend for delivery status.</p>
          ) : (
            <form className="space-y-3" action={respond.bind(null, r.id, r.email, r.offer)}>
              <p>
                {r.offer
                  ? 'Include only the offer they requested. State pricing, renewal and cancellation terms.'
                  : 'Answer this question only. Leave out offers and upgrade prompts.'}
              </p>
              <label className="block">
                Your reply
                <textarea
                  required
                  maxLength={3000}
                  rows={6}
                  name="reply"
                  className="border-input bg-background mt-1 w-full rounded-xl border p-3 text-base"
                />
              </label>
              <p className="text-muted-foreground">
                We add a greeting, your founder signature and a reminder of their request.
              </p>
              <label className="block">
                <input type="checkbox" name="confirm" required /> I’ve checked the recipient and kept this reply within
                their request.
              </label>
              <Button disabled={!enabled}>Send personal reply</Button>
            </form>
          )}
        </details>
      ))}
    </AnalyticsPanel>
  );
}
