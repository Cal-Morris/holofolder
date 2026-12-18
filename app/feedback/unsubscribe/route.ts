import { createAdminClient } from '@/lib/supabase/admin';

// Keep the unsubscribe token out of page analytics. Mail scanners can safely follow GET.
function confirmation(body: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Holo Folder marketing emails</title>
  <style>body{font:1rem system-ui;margin:3rem auto;padding:1rem;max-width:30rem}button{font:inherit;padding:.75rem}</style>
  <h1>Holo Folder marketing emails</h1>${body}</html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
        'X-Robots-Tag': 'noindex',
      },
    },
  );
}

function tokenFrom(request: Request) {
  const token = new URL(request.url).searchParams.get('token');
  return token && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token) ? token : null;
}
// oxlint-disable-next-line react-doctor/nextjs-no-side-effect-in-get-handler -- GET only renders confirmation. Only POST writes.
export function GET(request: Request) {
  return tokenFrom(request)
    ? confirmation('<form method="post"><button>Unsubscribe from marketing emails</button></form>')
    : confirmation('Invalid unsubscribe link.', 400);
}
export async function POST(request: Request) {
  const token = tokenFrom(request);
  if (!token) return confirmation('Invalid unsubscribe link.', 400);
  const { error, data } = await createAdminClient()
    .from('feedback_contacts')
    .update({ opted_in_at: null })
    .eq('unsubscribe_token', token)
    .select('user_id')
    .maybeSingle();
  if (error) return confirmation('We could not save your preference. Please try again.', 503);
  return data
    ? confirmation('You are unsubscribed from Holo Folder marketing emails.')
    : confirmation('Invalid unsubscribe link.', 400);
}
