export type Draft = { subject: string; body: string };
export const templates = [
  {
    label: 'Founder feedback',
    subject: 'Holo Folder feedback',
    body: `Hi there!

I’m Cal, founder of Holo Folder.

Thank you so much for using Holo Folder. I really appreciate it!

How’s it going so far? I’d love to hear what we could improve and whether there’s anything I can help you with.

Regards,
Cal`,
  },
  {
    label: 'New Year feedback',
    subject: 'Holo Folder feedback',
    body: `Hi there!

I’m Cal, founder of Holo Folder.

Thank you so much for using the product it’s really appreciated!

I just wanted to reach out to you for thoughts & feedback and where we could improve and help you out if you’re running into issues?

Happy new year!

Regards,
Cal`,
  },
  {
    label: 'Getting started',
    subject: 'How’s your first Holo Folder binder going?',
    body: `Hi there!

I’m Cal, founder of Holo Folder. Thanks for giving it a try!

Was there anything confusing about setting up your first binder or adding cards? If you got stuck, let me know where and I’ll help you out.

Regards,
Cal`,
  },
  {
    label: 'Support follow-up',
    subject: 'Following up on Holo Folder',
    body: `Hi there!

Just checking in to see if everything’s working for you now. If you’re still having trouble, let me know what you’re seeing and I’ll take another look.

Regards,
Cal`,
  },
  { label: 'Blank', subject: '', body: '' },
];
export function draftLink(email: string, { subject, body }: Draft) {
  if (!/^[^\s,;@]+@[^\s,;@]+$/.test(email) || /[\r\n]/.test(subject)) return null;
  const recipient = email.split('@').map(encodeURIComponent).join('@');
  return `mailto:${recipient}?subject=${encodeURIComponent(subject.toWellFormed())}&body=${encodeURIComponent(body.toWellFormed().replace(/\r\n?|\n/g, '\r\n'))}`;
}
