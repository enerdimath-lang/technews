import db from './db.ts';

const int = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v && Number.isFinite(n) ? n : d;
};

/** Read lazily so tests and dotenv can set values before first use. */
export function config() {
  const e = process.env;
  return {
    smtp: {
      host: e.SMTP_HOST || '',
      port: int(e.SMTP_PORT, 587),
      secure: e.SMTP_SECURE === 'true',
      user: e.SMTP_USER || '',
      pass: e.SMTP_PASS || ''
    },
    // The mailbox replies arrive in. Read-only: used to spot replies and bounces.
    imap: {
      host: e.IMAP_HOST || '',
      port: int(e.IMAP_PORT, 993),
      secure: e.IMAP_SECURE !== 'false',
      user: e.IMAP_USER || '',
      pass: e.IMAP_PASS || '',
      mailbox: e.IMAP_MAILBOX || 'INBOX'
    },
    fromEmail: (e.OUTBOUND_FROM_EMAIL || '').trim().toLowerCase(),
    replyTo: e.OUTBOUND_REPLY_TO || '',
    postalAddress: e.OUTBOUND_POSTAL_ADDRESS || '',
    loomUrl: e.LOOM_URL || '',
    webhookSecret: e.OUTBOUND_WEBHOOK_SECRET || '',
    // Hard ceilings: env can lower these, not raise them.
    dailyEmailCap: Math.min(25, int(e.OUTBOUND_DAILY_CAP, 25)),
    maxBounceRate: Math.min(0.03, int(e.OUTBOUND_MAX_BOUNCE_RATE, 0.03)),
    jitterMinMs: 4 * 60_000,
    jitterMaxMs: 9 * 60_000,
    defaultTimezone: e.OUTBOUND_DEFAULT_TIMEZONE || 'Asia/Kolkata',
    linkedinPerDay: 20,
    githubToken: e.GITHUB_TOKEN || '',
    hunterKey: e.HUNTER_API_KEY || '',
    apolloKey: e.APOLLO_API_KEY || '',
    // Daily targets shown on the Today page. The email one is a goal, not the cap.
    emailTarget: 15,
    jobTarget: 5,
    openaiKey: e.OPENAI_API_KEY || '',
    openaiModel: e.OPENAI_MODEL || 'gpt-5.4-mini',
    geminiKey: e.GEMINI_API_KEY || '',
    geminiModel: e.GEMINI_MODEL || 'gemini-3.8-flash'
  };
}

/**
 * The only claims pitches may make. Edit these to match the resume: recipients
 * will ask about anything written here.
 */
export const PITCH_FACTS = {
  experience: 'about two years of production backend work',
  stack: 'Node.js/TypeScript, PostgreSQL, Kafka and AWS Lambda',
  emailInfra: 'KumoMTA, SMTP and SPF/DKIM/DMARC',
  // Day-to-day work beyond backend, all on the resume.
  alsoDo: 'HTML email templates and campaigns, technical SEO on WordPress and Shopify, and Zoho CRM automation',
  proof: 'a KumoMTA automation console that validates configs before they deploy',
  availability: "I'm open to a full-time remote role",
  // Used instead of `availability` while the "immediate joiner / paid trial" switch is on.
  availabilityTrial: "I'm serving my notice period and can start right away, either full-time and remote or as a one-week paid trial sprint on your infrastructure or automation backlog"
};

export async function offerTrial(): Promise<boolean> {
  return (await db.query<{ offer_trial: boolean }>('SELECT offer_trial FROM outbound_state WHERE id = 1')).rows[0]?.offer_trial ?? true;
}

export async function sender() {
  const { rows } = await db.query<{ full_name: string; linkedin_url: string }>(
    'SELECT full_name, linkedin_url FROM user_profile WHERE id = 1');
  return { name: rows[0]?.full_name?.trim() || '', linkedin: rows[0]?.linkedin_url?.trim() || '' };
}

const FREEMAIL = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'proton.me', 'zoho.com']);

/** Everything that must be fixed before a real email can go out. */
export async function sendBlockers(): Promise<string[]> {
  const c = config();
  const out: string[] = [];
  if (!c.smtp.host) out.push('SMTP_HOST is not set in .env');
  if (!c.fromEmail) out.push('OUTBOUND_FROM_EMAIL is not set in .env');
  else if (FREEMAIL.has(c.fromEmail.split('@')[1] ?? '')) out.push('OUTBOUND_FROM_EMAIL is a personal mailbox; use a warmed secondary domain');
  if (!(await sender()).name) out.push('Your name is missing on the Profile page');
  return out;
}
