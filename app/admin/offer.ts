export type Collector = {
  user_id: string;
  email: string;
  edits: number;
  days: number;
  week: number;
  last_edit: string;
  actions: Record<string, number>;
  binders: number;
  allowance: number;
  plan: string;
  eligible: boolean;
  contacted: string | null;
  template: string | null;
  accepted: boolean;
};

export function offerFor({
  binders,
  allowance,
  plan = 'Free',
}: Pick<Collector, 'binders' | 'allowance'> & { plan?: string }) {
  if (plan !== 'Free') return { subject: 'A personal offer from Holo Folder', text: '', kind: 'personal' };
  const full = binders >= allowance;
  const subject = full ? 'Room for another binder in Holo Folder' : 'See how your Holo Folder collection changes';
  const intro = full
    ? `You have ${binders} binders. The free plan includes ${allowance}, and everything you’ve saved stays yours. If you want to start another binder, Premium removes the binder limit.`
    : `You have ${binders} of ${allowance} free binders in use. If you’re curious how your collection is changing, Premium adds price history and trend charts. You can still check the current price of each card for free.`;
  return {
    kind: full ? 'binders' : 'insights',
    subject,
    text: `${intro}

You can compare plans in Settings under Plan at https://holofolder.com/app. Monthly and annual subscriptions renew automatically until cancelled in Manage billing.`,
  };
}

export const footer = `Cal at Holo Folder

You opted in to personalised Holo Folder emails. Unsubscribe at https://holofolder.com/app/feedback/unsubscribe?token=`;

export function composeOffer(form: FormData) {
  const subject = form.get('subject');
  const body = form.get('body');
  if (
    typeof subject !== 'string' ||
    !subject.trim() ||
    subject.length > 150 ||
    /[\r\n]/.test(subject) ||
    typeof body !== 'string' ||
    !body.trim() ||
    body.length > 3000
  )
    return null;
  return {
    subject: subject.trim(),
    text: `Hi,

${body.trim()}

${footer}`,
  };
}
