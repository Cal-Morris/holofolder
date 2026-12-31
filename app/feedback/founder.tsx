import { revalidatePath } from 'next/cache';
import { Button } from '@/components/ui/button';
import { feedbackUser } from '@/lib/server/feedback';
import { createAdminClient } from '@/lib/supabase/admin';

async function requestReply(form: FormData) {
  'use server';
  const user = await feedbackUser();
  const question = form.get('question');
  if (!user.email || typeof question !== 'string' || !question.trim() || question.length > 1500) return;
  const db = createAdminClient();
  const contact = await db.from('feedback_contacts').upsert({ user_id: user.id }, { ignoreDuplicates: true });
  if (contact.error) throw new Error('Could not save request');
  const result = await db
    .from('founder_requests')
    .insert({ user_id: user.id, email: user.email, question: question.trim(), offer: form.get('offer') === 'on' });
  if (result.error && result.error.code !== '23505') throw new Error('Could not save request');
  revalidatePath('/feedback');
}
async function clearRequest(id: string) {
  'use server';
  const user = await feedbackUser();
  const { error } = await createAdminClient().from('founder_requests').delete().eq('user_id', user.id).eq('id', id);
  if (error) throw new Error('Could not remove request');
  revalidatePath('/feedback');
}

export default async function Founder({ userId }: { userId: string }) {
  const { data, error } = await createAdminClient()
    .from('founder_requests')
    .select('id,offer,requested_at,claimed_at,message_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  const expired = data && Date.parse(data.requested_at) <= Date.now() - 14 * 86400000;
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Ask Cal, the founder</h2>
      {data ? (
        <form action={clearRequest.bind(null, data.id)} className="space-y-2">
          <p>
            {data.message_id
              ? 'Cal sent your reply.'
              : data.claimed_at
                ? 'Your reply is being processed.'
                : expired
                  ? 'Your request expired.'
                  : data.offer
                    ? 'You requested a reply with a Premium offer.'
                    : 'You requested a personal reply.'}
          </p>
          <Button variant="outline">{data.claimed_at || expired ? 'Clear request' : 'Cancel request'}</Button>
        </form>
      ) : (
        <form action={requestReply} className="space-y-3">
          <p className="text-muted-foreground text-sm">
            Ask for one email reply within 14 days. This won’t subscribe you to marketing. Leave out sensitive details.
          </p>
          <label className="block">
            Your question
            <textarea
              className="border-input bg-background mt-1 w-full rounded-xl border p-3 text-base"
              name="question"
              maxLength={1500}
              rows={3}
              required
            />
          </label>
          <label className="block text-sm">
            <input type="checkbox" name="offer" /> Include a Premium offer in this reply
          </label>
          <Button variant="outline">Request an email from Cal</Button>
        </form>
      )}
    </section>
  );
}
