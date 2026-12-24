const OPEN = 9 * 60, CLOSE = 11 * 60 + 30;

/** Mon-Fri 09:00-11:30 on the recipient's clock. */
export function inSendWindow(at: Date, timeZone: string): boolean {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(at).map(x => [x.type, x.value]));
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return false;
  const mins = Number(p.hour) * 60 + Number(p.minute);
  return mins >= OPEN && mins < CLOSE;
}

/** First moment at or after `from` that is inside the window. */
export function nextWindow(from: Date, timeZone: string): Date {
  if (inSendWindow(from, timeZone)) return from;
  const step = 15 * 60_000; // every UTC offset in use is a multiple of 15 minutes
  let t = Math.ceil(from.getTime() / step) * step;
  for (let i = 0; i < 5 * 96; i++, t += step) if (inSendWindow(new Date(t), timeZone)) return new Date(t);
  return new Date(t);
}
