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

export function offerFor({ binders, allowance }: Pick<Collector, 'binders' | 'allowance'>) {
  const full = binders >= allowance;
  const subject = full ? 'Room for another binder in Holo Folder' : 'See how your Holo Folder collection changes';
  const intro = full
    ? `You have ${binders} binders. The free plan includes ${allowance}, and everything you’ve saved stays yours. If you want to start another binder, Premium removes the binder limit.`
    : `You have ${binders} of ${allowance} free binders in use. If you’re curious how your collection is changing, Premium adds price history and trend charts. You can still check the current price of each card for free.`;
  return {
    kind: full ? 'binders' : 'insights',
    subject,
    text: `Hi,

${intro}

You can compare plans in Settings under Plan at https://holofolder.com/app. Monthly and annual subscriptions renew automatically until cancelled in Manage billing.

Cal at Holo Folder

You opted in to personalised Holo Folder emails. Unsubscribe at https://holofolder.com/app/feedback/unsubscribe?token=`,
  };
}
