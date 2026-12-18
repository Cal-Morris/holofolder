import { Suspense } from 'react';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { feedbackUser } from '@/lib/server/feedback';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSessionUser } from '@/lib/supabase/session-user';
import { createClient } from '@/lib/supabase/server';

export const metadata = {
  title: 'Feedback and email preferences',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};

async function unsubscribe(token: string) {
  'use server';
  const { error, data } = await createAdminClient()
    .from('feedback_contacts')
    .update({ opted_in_at: null })
    .eq('unsubscribe_token', token)
    .select('user_id')
    .single();
  if (error || !data) throw new Error('Invalid unsubscribe link');
  redirect('/feedback?done=1');
}
async function preference(enabled: boolean) {
  'use server';
  const user = await feedbackUser();
  const { error } = await createAdminClient()
    .from('feedback_contacts')
    .upsert({ user_id: user.id, opted_in_at: enabled ? new Date().toISOString() : null });
  if (error) throw new Error('Unable to save preference');
  revalidatePath('/feedback');
}
async function reply(form: FormData) {
  'use server';
  const user = await feedbackUser();
  const feedback = form.get('feedback');
  if (typeof feedback !== 'string' || !feedback.trim() || feedback.length > 2000) return;
  const { error } = await createAdminClient()
    .from('feedback_contacts')
    .update({ feedback: feedback.trim(), replied_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .not('message_id', 'is', null)
    .is('feedback', null);
  if (error) throw new Error('Unable to save feedback');
  revalidatePath('/feedback');
}
async function Preferences({ searchParams }: PageProps<'/feedback'>) {
  const { unsubscribe: token, done } = await searchParams;
  if (typeof token === 'string' && /^[\da-f-]{36}$/i.test(token))
    return (
      <form action={unsubscribe.bind(null, token)}>
        <Button variant="outline">Unsubscribe from marketing emails</Button>
      </form>
    );
  if (done === '1') return <p>You're unsubscribed from Holo Folder marketing emails.</p>;
  if (!(await getSessionUser(await createClient())))
    return (
      <p>
        <Link href="/" className="underline">
          Sign in to Holo Folder
        </Link>
        , then reopen this page.
      </p>
    );
  const user = await feedbackUser();
  const { data, error } = await createAdminClient()
    .from('feedback_contacts')
    .select('opted_in_at,message_id,feedback')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) return <p>Preferences unavailable. Try again later.</p>;
  return (
    <>
      {data?.feedback ? (
        <p>
          Thanks for the feedback. Choose Lifetime in Settings → Plan for £39.50 at checkout. Leave the promotion code
          option off.
        </p>
      ) : (
        data?.message_id && (
          <form className="space-y-3" action={reply}>
            <label htmlFor="feedback">What stopped you using Holo Folder? What would make you come back?</label>
            <textarea
              id="feedback"
              name="feedback"
              required
              maxLength={2000}
              rows={5}
              className="border-input bg-background w-full rounded-xl border p-3 text-base"
            />
            <p className="text-muted-foreground text-sm">
              Cal will read your reply. Please leave out personal details.
            </p>
            <Button variant="outline">Send feedback for 50% off Lifetime</Button>
          </form>
        )
      )}
      <form className="space-y-3" action={preference.bind(null, !data?.opted_in_at)}>
        <h2 className="font-semibold">Marketing emails are {data?.opted_in_at ? 'on' : 'off'}</h2>
        <p className="text-muted-foreground text-sm">
          Get occasional offers and feedback requests from Holo Folder. You can unsubscribe at any time. Account and
          security emails are separate.
        </p>
        <Button variant="outline">{data?.opted_in_at ? 'Unsubscribe' : 'Subscribe to marketing emails'}</Button>
      </form>
    </>
  );
}
export default function FeedbackPage(props: PageProps<'/feedback'>) {
  return (
    <main className="safe-area-top safe-area-bottom mx-auto max-w-xl px-4">
      <div className="space-y-6 py-6">
        <Link href="/" className="text-muted-foreground text-sm">
          Holo Folder
        </Link>
        <h1 className="text-2xl font-semibold">Feedback and emails</h1>
        <Suspense fallback={<p>Loading…</p>}>
          <Preferences {...props} />
        </Suspense>
      </div>
    </main>
  );
}
