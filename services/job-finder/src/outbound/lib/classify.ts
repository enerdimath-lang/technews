import type { ParsedMail } from 'mailparser';

export type Kind = 'REPLY' | 'OPT_OUT' | 'AUTO' | 'BOUNCE' | 'DELAYED';

const header = (m: ParsedMail, name: string) => {
  const v = m.headers.get(name) as any;
  return String(v?.value ?? v ?? '').toLowerCase();
};

/** What the person typed, without the quoted email below it. */
export function ownWords(text: string): string {
  const lines: string[] = [];
  const all = text.replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n');
  for (let i = 0; i < all.length; i++) {
    const l = all[i]!.trim();
    if (/^-{2,}\s*(original|forwarded) message/i.test(l) || /^_{10,}$/.test(l) || /^(from|von|de):\s.+@/i.test(l)) break;
    if (/^(on|am|le|el)\b.*\d/i.test(l) && [0, 1, 2].some(n => /(wrote|schrieb|écrit|escribió)\s*:$/i.test((all[i + n] ?? '').trim()))) break;
    if (l.startsWith('>')) continue;
    lines.push(l);
  }
  // Clients that quote without any marker still carry our own footer.
  return lines.join('\n').split(/If this isn't relevant, reply/i)[0]!.trim();
}

const NO = /^(no|nope|no,? thanks?( you)?|no thank you|not interested|(please )?(unsubscribe|remove)( me)?|stop)[\s.!,]*$/i;
const ASKS_TO_STOP = /\b(unsubscribe me|please unsubscribe|remove me from|take me off|(do not|don't|stop) (contact|email|emailing|contacting|messaging|writing)( to)?( me| us)?)\b/i;

export function isOptOut(subject: string, text: string): boolean {
  const own = ownWords(text);
  const first = own.split('\n').find(Boolean) ?? '';
  return /^\s*unsubscribe\s*$/i.test(subject) || NO.test(first) || ASKS_TO_STOP.test(own);
}

export function isAutomatic(m: ParsedMail): boolean {
  const auto = header(m, 'auto-submitted');
  return (!!auto && auto !== 'no') || !!header(m, 'x-autoreply') || !!header(m, 'x-autorespond')
    || /^(auto.?reply|junk)/.test(header(m, 'precedence'))
    || /^(re:\s*)?(automatic reply|auto(matic)?[- ]?(reply|response)|out of (the )?office|ooo\b)/i.test(m.subject ?? '');
}

/** A delivery report: which message, for whom, and whether it is final. */
export function readBounce(m: ParsedMail, raw: string) {
  const from = m.from?.value[0]?.address ?? '';
  const report = /multipart\/report/.test(header(m, 'content-type')) && /report-type="?delivery-status/i.test(raw);
  if (!report && !/^(mailer-daemon|postmaster)@/i.test(from)) return null;
  const all = [m.text ?? '', ...m.attachments.map(a => a.content.toString('utf8'))].join('\n');
  const status = /^Status:\s*([245]\.\d+\.\d+)/im.exec(all)?.[1] ?? /\b(5\.\d{1,3}\.\d{1,3})\b/.exec(all)?.[1] ?? '';
  const failed = /^Action:\s*failed/im.test(all) || (!/^Action:/im.test(all) && status.startsWith('5'));
  return {
    failed, response: `${status} ${/^Diagnostic-Code:\s*(.+(?:\r?\n[ \t]+.+)*)/im.exec(all)?.[1]?.replace(/\s+/g, ' ') ?? 'Returned by the mail server'}`.trim(),
    recipient: /^(?:Final|Original)-Recipient:\s*(?:rfc822;)?\s*<?([^\s<>]+@[^\s<>]+)/im.exec(all)?.[1]?.toLowerCase() ?? '',
    messageIds: [...new Set(all.match(/<[^\s<>]+@[^\s<>]+>/g) ?? [])]
  };
}
