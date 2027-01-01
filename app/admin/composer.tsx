'use client';
import { useState, useTransition } from 'react';
import { ChevronDown, Send, Eye, PenLine, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ukDate } from './growth';
import { footer } from './offer';

type Props = {
  email: string;
  status: string;
  enabled: boolean;
  subject: string;
  body: string;
  contacted: string | null;
  accepted: boolean;
  send: (form: FormData) => Promise<string>;
};

export default function Composer({ email, status, enabled, subject, body, contacted, accepted, send }: Props) {
  const [editedTitle, setTitle] = useState<string>();
  const title = editedTitle ?? subject;
  const [editedMessage, setMessage] = useState<string>();
  const message = editedMessage ?? body;
  const [step, setStep] = useState<'write' | 'review' | 'sent'>('write');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const ready = !!title.trim() && !!message.trim() && !pending;
  function submit() {
    if (!ready || step !== 'review' || !enabled) return;
    const form = new FormData();
    form.set('subject', title);
    form.set('body', message);
    setError('');
    start(async () => {
      try {
        const issue = await send(form);
        if (issue) setError(issue);
        else setStep('sent');
      } catch {
        setError('Sending status unknown. Check Resend before trying again.');
      }
    });
  }
  return (
    <details aria-label="Personalised offer" className="bg-card border-border/70 overflow-hidden rounded-2xl border">
      <summary className="bg-highlight-surface flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h3 className="text-highlight flex items-center gap-2 font-semibold">
          <ChevronDown className="size-4" />
          Write an offer
        </h3>
        <span className="bg-background rounded-full px-2.5 py-1 text-xs font-medium">{status}</span>
      </summary>
      <div className="space-y-4 p-4">
        <div className="min-w-0">
          <p className="wrap-anywhere">
            <span className="text-muted-foreground mr-2">To</span>
            <strong>{email}</strong>
          </p>
          {contacted && (
            <p className="text-muted-foreground mt-1 text-xs">
              Last offer · {ukDate(contacted)} UK · {accepted ? 'Accepted by Resend' : 'Unconfirmed, check Resend'}
            </p>
          )}
        </div>
        {step === 'sent' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-highlight flex items-center gap-2">
              <CheckCircle2 className="size-4" />
              Accepted by Resend
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setTitle('');
                setMessage('');
                setStep('write');
              }}
            >
              Write another
            </Button>
          </div>
        ) : (
          <>
            <div className={step === 'review' ? '' : 'grid gap-4 lg:grid-cols-2'}>
              {step === 'write' && (
                <div className="space-y-3">
                  <label className="block font-medium">
                    Subject
                    <input
                      name="subject"
                      className="border-input bg-background mt-1.5 w-full rounded-xl border p-3 text-base font-normal"
                      placeholder="Add a subject"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={150}
                    />
                  </label>
                  <label className="block font-medium">
                    Message
                    <textarea
                      name="body"
                      className="border-input bg-background mt-1.5 w-full rounded-xl border p-3 text-base font-normal"
                      rows={7}
                      maxLength={3000}
                      placeholder="Write your offer and its terms"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </label>
                  <p className="text-muted-foreground text-right text-xs tabular-nums">
                    {message.length.toLocaleString('en-GB')} / 3,000
                  </p>
                </div>
              )}
              <div
                className={
                  step === 'review' ? 'bg-muted/50 rounded-xl p-4' : 'bg-muted/50 hidden rounded-xl p-4 lg:block'
                }
              >
                <p className="text-muted-foreground mb-4 flex items-center gap-2 text-xs font-medium">
                  <Eye className="size-4" />
                  {step === 'review' ? 'Review before sending' : 'Live preview'}
                </p>
                <h4 className="mb-4 text-base font-semibold wrap-anywhere">{title.trim() || 'Your subject'}</h4>
                <div className="space-y-4 wrap-anywhere">
                  <p>Hi,</p>
                  <p className="whitespace-pre-wrap">{message.trim() || 'Your message will appear here.'}</p>
                  <p>{footer.split('\n')[0]}</p>
                  <p className="text-muted-foreground border-border border-t pt-3 text-xs">
                    Unsubscribe from Holo Folder offers · Personal link added automatically
                  </p>
                </div>
              </div>
            </div>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {step === 'review' ? (
                <>
                  <Button className="min-h-11" variant="outline" disabled={pending} onClick={() => setStep('write')}>
                    <PenLine />
                    Edit
                  </Button>
                  <Button className="min-h-11" disabled={!enabled || !ready} onClick={submit}>
                    <Send />
                    {pending ? 'Sending…' : 'Send offer'}
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-muted-foreground text-xs">Signature and unsubscribe link included</p>
                  <Button className="min-h-11" disabled={!ready} onClick={() => setStep('review')}>
                    <Eye />
                    Review offer
                  </Button>
                </>
              )}
            </div>
            {!enabled && (
              <p className="text-muted-foreground text-xs">Sending requires production email credentials.</p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
