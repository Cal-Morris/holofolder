export function founderMessage(reply: unknown, offer: boolean) {
  if (typeof reply !== 'string' || !reply.trim() || reply.length > 3000) return null;
  return {
    subject: offer ? 'Your requested Holo Folder offer' : 'Your question about Holo Folder',
    text: `Hi,

${reply.trim()}

Cal
Founder, Holo Folder

You asked for this one-off email at https://holofolder.com/app/feedback. Your marketing preferences haven’t changed.${offer ? '\nUnsubscribe from marketing at https://holofolder.com/app/feedback/unsubscribe?token=' : ''}`,
  };
}
