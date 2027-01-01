'use client';
import { useState } from 'react';
import { Mail, ExternalLink, Copy, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { templates, draftLink, type Draft } from './mail-draft';

export default function MailEditor({ email }: { email: string }) {
  const [index, setIndex] = useState(0);
  const [edits, setEdits] = useState<Record<number, Draft>>({});
  const [notice, setNotice] = useState('');
  const draft = edits[index] ?? templates[index];
  const href = draftLink(email, draft);
  function update(change: Partial<Draft>) {
    setNotice('');
    setEdits((previous) => ({ ...previous, [index]: { ...draft, ...change } }));
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.body);
      setNotice('Message copied');
    } catch {
      setNotice('Select the message and copy it manually.');
    }
  }
  return (
    <details className="group/mail bg-card border-border/70 min-w-0 rounded-2xl border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <Mail className="text-highlight size-4" />
          Draft email
        </span>
        <ChevronDown className="size-4 group-open/mail:rotate-180" />
      </summary>
      <div className="border-border/70 space-y-4 border-t p-4">
        <label className="flex flex-wrap items-center justify-between gap-2 font-medium">
          Template
          <select
            value={index}
            onChange={(e) => {
              setIndex(Number(e.target.value));
              setNotice('');
            }}
            className="bg-background border-input min-h-11 w-full rounded-xl border px-3 text-base sm:w-auto"
          >
            {templates.map((t, i) => (
              <option key={t.label} value={i}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <div className="bg-background border-border overflow-hidden rounded-xl border">
          <p className="border-border flex gap-3 border-b px-3 py-3">
            <span className="text-muted-foreground">To</span>
            <strong className="min-w-0 wrap-anywhere">{email}</strong>
          </p>
          <label className="border-border flex items-center gap-3 border-b px-3 py-2">
            <span className="text-muted-foreground">Subject</span>
            <input
              className="min-h-9 min-w-0 flex-1 text-base font-semibold"
              value={draft.subject}
              onChange={(e) => update({ subject: e.target.value })}
              placeholder="Add a subject"
            />
          </label>
          <textarea
            aria-label="Email message"
            value={draft.body}
            onChange={(e) => update({ body: e.target.value })}
            placeholder="Write your message"
            className="block [field-sizing:content] min-h-72 w-full resize-y p-3 text-base leading-relaxed"
            rows={13}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            aria-label="Copy message"
            className="min-h-11"
            disabled={!draft.body}
            onClick={copy}
          >
            <Copy />
            Copy
          </Button>
          {href && (
            <Button asChild className="min-h-11 flex-1 sm:flex-none">
              <a href={href}>
                <ExternalLink />
                Open in Mail
              </a>
            </Button>
          )}
        </div>
        <p role="status" className="text-muted-foreground text-xs">
          {notice ||
            (!href
              ? 'Check the recipient address.'
              : href.length > 1900
                ? 'Long drafts can be cut off by mail apps. Copy the message before opening.'
                : 'Check your sending account and send from your mail app.')}
        </p>
      </div>
    </details>
  );
}
