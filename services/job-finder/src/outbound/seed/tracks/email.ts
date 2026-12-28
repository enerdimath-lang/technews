import type { Lesson } from '../lesson.ts';

const K = 'https://docs.kumomta.com';
const Z = 'https://www.zoho.com/crm/developer/docs/api/v8';
const RFC = 'https://datatracker.ietf.org/doc/html';

/** Track 3: Email Infra, KumoMTA & CRM. One lesson per day, day 1 first. */
export const EMAIL: Lesson[] = [
  {
    topic: 'How KumoMTA is put together',
    doc: `${K}/userguide/general/architecture/`,
    video: 'KumoMTA introduction architecture overview',
    summary: [
      'KumoMTA is an open source mail transfer agent that accepts messages over SMTP or HTTP and delivers them to mailbox providers.',
      'Companies run their own mail server when they send large volumes and want full control over sending IPs, speed and reputation.',
      'Every accepted message is saved to the spool on disk, waits in a scheduled queue, and then moves to a ready queue for delivery.',
      'A common mistake is thinking there is one big queue, when scheduled queues are per tenant, campaign and domain, and ready queues are per source and destination.',
      'A good rule is to follow one message from injection to the final log record whenever you need to explain or debug the system.'
    ],
    task: 'Draw the path of one message from injection to delivery, naming the spool, the scheduled queue and the ready queue.',
    quiz: {
      q: 'In KumoMTA, where does a message wait while its next delivery attempt is not yet due?',
      options: ['In the ready queue for its egress source', 'In the scheduled queue for its tenant and domain', 'In the log directory as a compressed record'],
      answer: 1,
      why: 'The scheduled queue holds messages until they are due, and only then are they promoted to a ready queue for an egress path.'
    },
    speak: 'Explain in 60 seconds what a mail transfer agent does and why your company runs its own.'
  },
  {
    topic: 'Lua policy basics',
    doc: `${K}/userguide/general/lua/`,
    video: 'KumoMTA Lua policy configuration tutorial',
    summary: [
      'KumoMTA has no static configuration file, because its whole configuration is a Lua script called the policy.',
      'This matters because the policy can look up data, apply logic per message, and change behaviour without rebuilding the server.',
      'The server fires events, such as the init event at startup and a message received event, and your policy registers a handler function for each.',
      'A common mistake is putting slow work, like an uncached database call, inside a handler that runs for every single message.',
      'A good rule is to keep the policy small, use the official helper modules, and store changing data in separate files that the policy loads.'
    ],
    task: 'Write a small init.lua that registers one event handler and logs a line, then validate it before reloading.',
    quiz: {
      q: 'Why does KumoMTA use a Lua policy instead of a static configuration file?',
      options: ['So configuration can run logic and look up data for each message', 'Because Lua files load faster than any other file format', 'Because SMTP standards require a scripting language'],
      answer: 0,
      why: 'A policy script can make decisions per message and pull settings from data sources, which a static file cannot do.'
    },
    speak: 'Explain why KumoMTA uses a Lua policy instead of a static config file, using one handler you have written or changed.'
  },
  {
    topic: 'SMTP listeners and relay control',
    doc: `${K}/userguide/configuration/smtplisteners/`,
    video: 'SMTP open relay explained',
    summary: [
      'An SMTP listener is the address and port where KumoMTA accepts incoming connections from your applications and from other mail servers.',
      'Relay control matters because a server that relays mail for anyone becomes an open relay, and spammers will find and abuse it quickly.',
      'The relay hosts setting lists the networks allowed to send mail to any destination, and by default only the local machine is trusted.',
      'A common mistake is adding a very wide network range to relay hosts just to make one test work, and then forgetting to remove it.',
      'A good rule is to allow relaying only from known injector addresses, require authentication for anything else, and test a refused connection.'
    ],
    task: 'Configure a listener that relays only from localhost, then prove from another host that relaying is refused.',
    quiz: {
      q: 'What makes a mail server an open relay?',
      options: ['It listens on port 25 without using TLS encryption', 'It signs outgoing mail without publishing a DMARC record', 'It accepts mail from anyone and forwards it to any destination'],
      answer: 2,
      why: 'An open relay forwards mail for unknown senders to outside domains, which lets spammers send through your IP addresses.'
    },
    speak: 'Explain what an open relay is and how you make sure your mail server never becomes one.'
  },
  {
    topic: 'Sending IPs: egress sources and pools',
    doc: `${K}/userguide/configuration/sendingips/`,
    video: 'dedicated IP pools email sending explained',
    summary: [
      'An egress source is one sending IP address with its own hello name, and an egress pool is a named group of sources.',
      'Pools matter because mailbox providers judge each IP by its history, so mixing good and bad traffic damages all of it.',
      'Each tenant or mail stream is assigned to a pool, and KumoMTA spreads messages across the sources in that pool by weight.',
      'A common mistake is putting marketing mail and password reset mail on the same IPs, so one bad campaign delays important messages.',
      'A good rule is to separate transactional and marketing traffic into different pools and to give every source a matching reverse DNS name.'
    ],
    task: 'Define two egress sources and one weighted pool in a sources file, then assign the pool to a tenant.',
    quiz: {
      q: 'Why would you put transactional and marketing mail in separate IP pools?',
      options: ['So complaints about marketing mail do not hurt delivery of important mail', 'Because mailbox providers refuse mixed traffic from one address', 'Because DKIM keys cannot be shared between two mail streams'],
      answer: 0,
      why: 'Reputation is tracked per IP, so isolating streams protects critical mail from the complaints and bounces of bulk campaigns.'
    },
    speak: 'Explain how sending IPs and pools are organised in the KumoMTA setup you maintain, and why they are split that way.'
  },
  {
    topic: 'Queue management and retries',
    doc: `${K}/userguide/configuration/queuemanagement/`,
    video: 'email queue retry exponential backoff',
    summary: [
      'Queue management decides how long a message may wait and how often KumoMTA tries again after a temporary failure.',
      'It matters because retrying too fast annoys mailbox providers, while retrying too slowly makes time sensitive mail arrive late.',
      'By default the first retry comes after twenty minutes, each later wait doubles, and the message expires after seven days.',
      'A common mistake is using the same retry settings for one time passwords and newsletters, although their useful lifetimes are very different.',
      'A good rule is to set a short maximum age for time sensitive mail and a longer one for bulk mail, per tenant or campaign.'
    ],
    task: 'Set a maximum age and retry interval for one tenant and calculate the first five retry times by hand.',
    quiz: {
      q: 'A message keeps getting temporary failures. What does KumoMTA do by default?',
      options: ['It bounces the message after the first failed attempt', 'It retries every minute until the provider accepts it', 'It retries with a doubling delay until the maximum age is reached'],
      answer: 2,
      why: 'Temporary failures are retried with exponential backoff, and the message only expires when it passes its maximum age.'
    },
    speak: 'Explain exponential backoff for email retries to a non-technical founder.'
  },
  {
    topic: 'DKIM signing',
    doc: `${K}/userguide/configuration/dkim/`,
    video: 'DKIM explained email authentication',
    summary: [
      'DKIM adds a digital signature to each message, created with a private key that only the sending server holds.',
      'It matters because the receiver can prove the message was not changed in transit and that the signing domain takes responsibility for it.',
      'The receiver reads the selector and domain from the signature header, fetches the public key from DNS, and checks the signature.',
      'A common mistake is signing with a domain that does not match the visible From address, which passes DKIM but fails DMARC alignment.',
      'A good rule is to use keys of at least 2048 bits, sign with the From domain, and rotate keys by publishing a new selector.'
    ],
    task: 'Generate a 2048-bit key, publish the selector record, sign a test message and verify the signature in the received headers.',
    quiz: {
      q: 'Where does a receiving server get the public key to verify a DKIM signature?',
      options: ['From the signature header inside the message itself', 'From a DNS record under the selector and signing domain', 'From the TLS certificate of the sending mail server'],
      answer: 1,
      why: 'The signature header names a selector and domain, and the public key is published in DNS at that location.'
    },
    speak: 'Explain how DKIM proves a message was not changed in transit, and how you set up signing for a new sending domain.'
  },
  {
    topic: 'SPF',
    doc: `${RFC}/rfc7208`,
    video: 'SPF record explained email authentication',
    summary: [
      'SPF is a DNS record that lists which servers and IP addresses are allowed to send mail for a domain.',
      'It matters because receivers use it to detect forged senders, and Gmail and Yahoo expect it from every sender.',
      'The receiver takes the domain from the envelope sender, also called the return path, and checks whether the connecting IP is listed.',
      'A common mistake is publishing two SPF records or exceeding the limit of ten DNS lookups, and both cause a permanent error.',
      'A good rule is to keep one short record per domain and remember that SPF often fails after forwarding, so DKIM must also pass.'
    ],
    task: 'Look up the SPF record of five company domains with dig and count the DNS lookups each one needs.',
    quiz: {
      q: 'Which address does SPF actually check?',
      options: ['The visible From address that the reader sees', 'The reply address set in the Reply-To header', 'The envelope sender domain used in the SMTP conversation'],
      answer: 2,
      why: 'SPF validates the envelope sender domain against the connecting IP, not the From header shown to the reader.'
    },
    speak: 'Explain what SPF checks, and why a message can pass SPF and still look forged to a reader.'
  },
  {
    topic: 'DMARC policy and alignment',
    doc: `${RFC}/rfc7489`,
    video: 'DMARC explained policy alignment',
    summary: [
      'DMARC is a DNS policy that tells receivers what to do when a message using your From domain fails authentication.',
      'It matters because it protects your domain from spoofing and it is required for bulk senders by Gmail and Yahoo.',
      'A message passes DMARC when SPF or DKIM passes and the domain that passed also matches, or aligns with, the visible From domain.',
      'A common mistake is jumping straight to p equals reject before reading the reports, which blocks your own legitimate mail from forgotten systems.',
      'A good rule is to start at p equals none, read the aggregate reports, fix every sender, then move to quarantine and finally reject.'
    ],
    task: 'Run dig for the DMARC record of five company domains and write down the policy and whether a sample message would align.',
    quiz: {
      q: 'SPF passes for a bounce domain that is unrelated to the From domain, and there is no DKIM signature. What is the DMARC result?',
      options: ['Fail, because the passing domain does not align with the From domain', 'Pass, because one of the two checks passed', 'Pass, because DKIM is optional under DMARC'],
      answer: 0,
      why: 'DMARC needs SPF or DKIM to pass and also align with the From domain, so an unaligned SPF pass does not count.'
    },
    speak: 'Explain the difference between p equals none, quarantine and reject, and how you move between them safely.'
  },
  {
    topic: 'PTR and forward-confirmed reverse DNS',
    doc: `${K}/glossary/ptr-record-reverse-dns/`,
    video: 'reverse DNS PTR record email explained',
    summary: [
      'A PTR record is reverse DNS, which maps a sending IP address back to a host name.',
      'It matters because large mailbox providers reject or throttle mail from IP addresses that have no valid reverse DNS.',
      'Forward confirmed reverse DNS means the IP points to a name, and that name points back to the same IP.',
      'A common mistake is trying to create the PTR record in your own domain zone, when only the owner of the IP range can set it.',
      'A good rule is that the PTR name, the forward record and the hello name of the server should all agree for every sending IP.'
    ],
    task: 'Check that PTR, A record and HELO name agree for one of your sending IPs using dig.',
    quiz: {
      q: 'Who is able to create the PTR record for a sending IP address?',
      options: ['Anyone who controls the sending domain in DNS', 'The provider or owner of the IP address range', 'The mailbox provider that receives the mail'],
      answer: 1,
      why: 'Reverse DNS zones belong to whoever owns the IP range, so the hosting provider or network owner must set the PTR.'
    },
    speak: 'Explain why a missing PTR record gets mail rejected, and how you check reverse DNS for a new sending IP.'
  },
  {
    topic: 'Traffic shaping fundamentals',
    doc: `${K}/userguide/trafficshaping/`,
    video: 'email throttling traffic shaping deliverability',
    summary: [
      'Traffic shaping means limiting how many connections and messages you send to each mailbox provider at one time.',
      'It matters because every provider has its own limits, and going over them causes deferrals, blocks and lower reputation.',
      'KumoMTA reads rules from a shaping file and applies them per destination site, so all domains hosted by one provider share one limit.',
      'A common mistake is setting limits per recipient domain, which lets thousands of small domains on one provider add up to a flood.',
      'A good rule is to start from the community shaping file, override only what you have evidence for, and remember that slower often delivers more.'
    ],
    task: 'Write a shaping rule that limits connections and message rate for one mailbox provider, then validate the file.',
    quiz: {
      q: 'Why do shaping limits apply to the provider that hosts the mail rather than each recipient domain?',
      options: ['Because DNS lookups for each domain are too slow to repeat', 'Because recipient domains do not appear in the SMTP conversation', 'Because many domains share the same mail servers and the same limits'],
      answer: 2,
      why: 'The receiving servers enforce limits per sender across all the domains they host, so limits must be grouped by those servers.'
    },
    speak: 'Explain why sending faster can mean delivering less, with an example from a provider you send to.'
  },
  {
    topic: 'Traffic shaping automation',
    doc: `${K}/userguide/trafficshaping/automation/`,
    video: 'automated email throttling deferrals response',
    summary: [
      'Traffic shaping automation lets KumoMTA change its own sending behaviour when a mailbox provider sends back certain responses.',
      'It matters because a provider block can start at any hour, and continuing to send into it makes the reputation damage worse.',
      'A separate daemon reads delivery log records, matches response text against rules, and then suspends a source or lowers a limit for a set time.',
      'A common mistake is writing a match that is too broad, so one normal deferral suspends traffic to a whole provider.',
      'A good rule is that every automated action needs a clear trigger, a duration after which it lifts, and a log line someone can find.'
    ],
    task: 'Write a rule that suspends a source after a specific 4xx response and state when the suspension lifts.',
    quiz: {
      q: 'A provider starts answering with a temporary rate limit message. What should a good automation rule do?',
      options: ['Slow down or pause that source for that provider for a set time', 'Bounce every queued message for that provider immediately', 'Move the traffic at once to a brand new unwarmed IP'],
      answer: 0,
      why: 'A temporary rate limit is a signal to back off for a while, not to drop mail or evade the limit with a cold IP.'
    },
    speak: 'Explain how a mail server can react to a provider block without a person watching.'
  },
  {
    topic: 'IP warm-up planning',
    doc: `${K}/glossary/ip-warmup/`,
    video: 'IP warm up email deliverability',
    summary: [
      'IP warm-up is the practice of slowly increasing the daily volume sent from a new IP address over several weeks.',
      'It matters because a new IP has no history, and mailbox providers treat sudden high volume from an unknown address as spam.',
      'You start with small volumes to your most engaged recipients, then raise the volume step by step while watching deferrals and complaints.',
      'A common mistake is following the schedule blindly and raising volume even when a provider is already deferring or sending mail to spam.',
      'A good rule is to warm up each provider separately, and to hold or reduce volume when the signals turn bad.'
    ],
    task: 'Build a 30-day warm-up table for one new IP, with daily volume per provider and a clear stop condition.',
    quiz: {
      q: 'Which recipients should receive mail first from a brand new IP address?',
      options: ['The oldest addresses that have not opened mail for a year', 'The most engaged recipients who recently opened or clicked', 'A purchased list, so your own list stays protected'],
      answer: 1,
      why: 'Engaged recipients produce opens and few complaints, which builds a positive history for the new IP.'
    },
    speak: 'Explain to a founder why they cannot send 500,000 emails from a new IP tomorrow.'
  },
  {
    topic: 'IP reputation vs domain reputation',
    doc: `${K}/glossary/ip-reputation-vs-domain-reputation/`,
    video: 'IP reputation versus domain reputation email',
    summary: [
      'IP reputation is the trust a mailbox provider gives to a sending address, and domain reputation is the trust given to your sending domain.',
      'This matters because today large providers like Gmail weigh domain reputation heavily, so a new IP cannot hide a bad sender.',
      'Providers build both scores from complaints, bounces to unknown users, spam trap hits and how recipients engage with your mail.',
      'A common mistake is rotating to fresh IP addresses after a block, when the real problem follows the domain and the list.',
      'A good rule is to fix the list and the content first, and to check Google Postmaster Tools for reputation data.'
    ],
    task: 'Write a rollout order for adding new IPs to a pool and decide which traffic goes on them first.',
    quiz: {
      q: 'After a spam block, a sender moves the same campaign to new IPs. Why does this usually fail?',
      options: ['New IP addresses cannot use the old DKIM keys', 'Providers block every address in the same country', 'Reputation also follows the sending domain and the content'],
      answer: 2,
      why: 'Providers track the authenticated domain and message patterns, so the bad reputation arrives with the campaign on any IP.'
    },
    speak: 'Compare IP reputation and domain reputation, and say which one you would investigate first after a delivery drop.'
  },
  {
    topic: 'SMTP response codes: 4xx and 5xx',
    doc: `${K}/glossary/smtp-response-codes/`,
    video: 'SMTP response codes explained',
    summary: [
      'Every SMTP reply starts with a three digit code, and the first digit tells the sender what kind of result it is.',
      'This matters because the code decides whether your server should retry the message, give up, or stop sending to that address.',
      'A code starting with 2 means accepted, a code starting with 4 means a temporary failure to retry, and a code starting with 5 means permanent failure.',
      'A common mistake is treating every code starting with 5 as a dead address, when many are policy or reputation blocks on the sender.',
      'A good rule is to read the enhanced status code and the response text, not just the first digit, before you suppress anyone.'
    ],
    task: 'Take ten real responses from your logs and classify each as retry, suppress, or investigate.',
    quiz: {
      q: 'A provider answers with a 421 code and a message about too many connections. What should the sending server do?',
      options: ['Keep the message queued and retry it later', 'Bounce the message and suppress the address', 'Drop the message without writing a log record'],
      answer: 0,
      why: 'A code in the 4xx range is a temporary failure, so the message stays in the queue and is retried.'
    },
    speak: 'Explain the difference between a deferral and a bounce, with one example of each from your work.'
  },
  {
    topic: 'Bounce classification',
    doc: `${K}/userguide/configuration/bounce/`,
    video: 'hard bounce soft bounce email explained',
    summary: [
      'Bounce classification sorts the many different failure responses from mailbox providers into a small set of clear categories.',
      'It matters because an invalid address must be suppressed forever, while a full mailbox or a policy block needs different handling.',
      'KumoMTA matches the response text against rule files and writes the resulting category into the log record for each failure.',
      'A common mistake is ignoring uncategorized responses, which hides new provider messages that no rule matches yet.',
      'A good rule is to suppress invalid recipients after the first hard bounce and to review uncategorized responses regularly to add rules.'
    ],
    task: 'Enable the bounce classifier and add one custom rule for a response that it currently leaves uncategorized.',
    quiz: {
      q: 'Which bounce should lead to immediate and permanent suppression of the address?',
      options: ['A temporary deferral because the mailbox is full', 'A rate limit response from a busy provider', 'A permanent failure saying the user does not exist'],
      answer: 2,
      why: 'Sending again to an address that does not exist hurts reputation, so it is suppressed after the first hard bounce.'
    },
    speak: 'Explain how you keep bad addresses from damaging sender reputation.'
  },
  {
    topic: 'Feedback loops and complaints',
    doc: `${K}/userguide/configuration/fbl/`,
    video: 'email feedback loop spam complaints explained',
    summary: [
      'A feedback loop is a service where a mailbox provider tells the sender each time a recipient marks a message as spam.',
      'It matters because complaint rate is one of the strongest signals providers use to decide between the inbox and the spam folder.',
      'The provider emails a report in a standard format to an address you registered, and KumoMTA can parse it and log a feedback record.',
      'A common mistake is expecting Gmail to send individual reports, when Gmail only shows complaint rates inside Postmaster Tools.',
      'A good rule is to suppress every complainer at once and to treat a complaint spike as a signal to pause that campaign.'
    ],
    task: 'Trace one feedback report from its arrival at the listener to the suppression of that recipient.',
    quiz: {
      q: 'A recipient clicks the spam button and a feedback loop report arrives. What is the correct action?',
      options: ['Send an apology email asking them to confirm their choice', 'Suppress that address from all future marketing mail', 'Retry the original message from a different IP address'],
      answer: 1,
      why: 'A complaint means the person does not want the mail, so the address must be removed immediately to protect reputation.'
    },
    speak: 'Explain what you do in the first hour after a complaint spike.'
  },
  {
    topic: 'Suppression lists and list hygiene',
    doc: `${K}/glossary/suppression-list/`,
    video: 'email list hygiene suppression list',
    summary: [
      'A suppression list is a set of addresses you must never mail again, such as hard bounces, complainers and unsubscribes.',
      'It matters because mailing those addresses again breaks the law in many countries and quickly damages your sender reputation.',
      'Every send is checked against the list before injection, and bounce, complaint and unsubscribe events add new addresses automatically.',
      'A common mistake is keeping suppression inside one campaign tool, so a second system or a new list import mails the same people again.',
      'A good rule is to keep one shared suppression list, never delete from it, and remove recipients who have not engaged for many months.'
    ],
    task: 'Write a small script that takes bounce and complaint records and adds each address to one suppression table exactly once.',
    quiz: {
      q: 'Why should suppression be checked in one central place instead of inside each campaign tool?',
      options: ['So an address suppressed by one system is never mailed by another', 'Because central lists make each campaign send much faster', 'Because mailbox providers require a list in a single file'],
      answer: 0,
      why: 'A single shared list guarantees that every sending system respects every bounce, complaint and unsubscribe.'
    },
    speak: 'Explain how bounces, complaints and unsubscribes flow into suppression in the email system you support.'
  },
  {
    topic: 'HTTP injection API',
    doc: `${K}/userguide/operation/httpinjection/`,
    video: 'send email HTTP API versus SMTP',
    summary: [
      'The HTTP injection API lets an application hand messages to KumoMTA with a JSON request instead of an SMTP conversation.',
      'It matters because one request can carry many recipients with a template, and the server builds a personalised message for each.',
      'You post the envelope sender, the recipients with their substitution values, and the content, and KumoMTA queues one message per recipient.',
      'A common mistake is leaving the HTTP listener open to the network, when it should accept only trusted hosts or authenticated callers.',
      'A good rule is to choose HTTP for templated batches from your own services and SMTP when a tool already speaks it.'
    ],
    task: 'Inject a templated message to two recipients over HTTP using curl and find both in the logs.',
    quiz: {
      q: 'What is a main advantage of HTTP injection over SMTP injection for a campaign?',
      options: ['It skips the queue and delivers messages directly', 'It removes the need for DKIM signing on messages', 'It sends one request with a template and many recipients'],
      answer: 2,
      why: 'HTTP injection supports a recipient list with substitutions, so the server generates each personalised message itself.'
    },
    speak: 'Explain when you would inject mail over HTTP instead of SMTP.'
  },
  {
    topic: 'Logs and publishing them by webhook',
    doc: `${K}/userguide/operation/webhooks/`,
    video: 'email delivery event webhooks explained',
    summary: [
      'KumoMTA writes a log record for every event in the life of a message, such as reception, delivery, transient failure and bounce.',
      'These records matter because they are the only proof of what happened, and they feed dashboards, suppression and customer reports.',
      'A log hook turns each record into a small message in its own queue, which the server then posts to your HTTP endpoint.',
      'A common mistake is building a receiver that is not safe for duplicates, although a retried webhook can arrive more than once.',
      'A good rule is to make the receiver answer quickly, store the raw event first, and process it later using the event identifier.'
    ],
    task: 'Publish Bounce records by webhook to a small local endpoint and confirm one record arrives after the endpoint was briefly down.',
    quiz: {
      q: 'Your webhook receiver is down for ten minutes. What happens to KumoMTA log events sent through a log hook?',
      options: ['They are lost because webhooks are sent only once', 'They wait in a queue and are retried when it returns', 'They stop all mail delivery until the receiver is back'],
      answer: 1,
      why: 'Log hook events are queued like messages, so failed posts are retried instead of being dropped.'
    },
    speak: 'Explain which log fields you check first when a customer says their mail did not arrive.'
  },
  {
    topic: 'Monitoring with Prometheus and Grafana',
    doc: `${K}/userguide/integrations/prometheus/`,
    video: 'Prometheus Grafana monitoring tutorial beginners',
    summary: [
      'KumoMTA exposes live counters and gauges on a metrics endpoint that Prometheus collects on a fixed schedule.',
      'Monitoring matters because delivery problems begin quietly, and a graph shows a growing queue long before a customer complains.',
      'Prometheus stores the numbers as time series, Grafana draws them as dashboards, and Loki lets you search the matching log lines.',
      'A common mistake is watching only the total sent count, which looks healthy even when one provider is deferring everything.',
      'A good rule is to graph delivery, deferral and bounce rates per provider and to alert on queue size and queue age.'
    ],
    task: 'Scrape the metrics endpoint and name five metrics worth alerting on, with a threshold for each.',
    quiz: {
      q: 'Which signal best shows that one mailbox provider has started to throttle you?',
      options: ['The total number of messages sent today', 'The CPU usage of the mail server host', 'A rising deferral rate and queue size for that provider'],
      answer: 2,
      why: 'Throttling shows up as more temporary failures and a growing queue for that one destination, not in overall totals.'
    },
    speak: 'Explain which three graphs you would put on a deliverability dashboard and why.'
  },
  {
    topic: 'Troubleshooting a stuck queue',
    doc: `${K}/userguide/operation/troubleshooting/`,
    video: 'troubleshooting email delivery queue SMTP',
    summary: [
      'A stuck queue means messages for one destination are waiting much longer than normal instead of being delivered.',
      'It matters because the cause could be the provider, your DNS, your network or your own configuration, and each needs a different fix.',
      'You check the queue summary to find which queue is growing, then read the latest responses in the logs for that destination.',
      'A common mistake is restarting the server or flushing the queue before reading the response text that explains the problem.',
      'A good rule is to collect evidence first, in the order of queue, logs, DNS and connection test, and then change one thing.'
    ],
    task: 'Use kcli to view the queue summary, pick one waiting queue and write down the evidence for why its messages are waiting.',
    quiz: {
      q: 'Mail to one provider is piling up. What is the best first step?',
      options: ['Read the queue summary and the latest responses from that provider', 'Restart the mail server so every connection is reset', 'Delete the waiting messages and inject the campaign again'],
      answer: 0,
      why: 'The provider responses in the logs usually state the reason, so evidence comes before any change.'
    },
    speak: 'Tell the story of a delivery problem you debugged: the symptom, the evidence you collected, and the fix.'
  },
  {
    topic: 'HTML email templates: tables and inline CSS',
    doc: 'https://templates.mailchimp.com/development/html/',
    video: 'HTML email template tables inline CSS',
    summary: [
      'HTML email is built with nested tables and inline styles, because email clients support far less than a modern web browser.',
      'It matters because a template that looks perfect in a browser can break badly in Outlook or lose its styling in some webmail clients.',
      'You build the layout from table rows and cells, set widths directly, and put the important style rules on each element.',
      'A common mistake is relying on modern layout features like flexbox or on external style sheets, which many clients ignore or remove.',
      'A good rule is to keep the width near 600 pixels, give every image alternative text, and always include a plain text version.'
    ],
    task: 'Build a single-column 600 pixel email with a header, one button and a footer using only tables and inline styles.',
    quiz: {
      q: 'Why are tables still used for layout in HTML email?',
      options: ['Because tables make the message size much smaller', 'Because some major clients, like desktop Outlook, lack modern layout support', 'Because spam filters block any message without a table'],
      answer: 1,
      why: 'Desktop Outlook renders with the Word engine and ignores most modern CSS layout, so tables are the reliable choice.'
    },
    speak: 'Explain how building an HTML email is different from building a web page, using a template you created.'
  },
  {
    topic: 'Responsive and dark-mode email, and testing',
    doc: 'https://www.caniemail.com/',
    video: 'responsive HTML email dark mode tutorial',
    summary: [
      'A responsive email changes its layout to fit a phone screen, and a dark mode friendly email stays readable when colours are inverted.',
      'It matters because most people open email on a phone, and many of them use dark mode all day.',
      'You use fluid widths with a maximum width, add media queries where they are supported, and choose colours and images that survive inversion.',
      'A common mistake is using a logo with dark text on a transparent background, which disappears when the client turns the background dark.',
      'A good rule is to check each feature for client support and to test in Gmail, Outlook and Apple Mail before sending.'
    ],
    task: 'Make yesterday\'s template stack to one column on a phone, then test it in Gmail, Outlook and one dark mode client.',
    quiz: {
      q: 'A template looks right in Apple Mail but breaks in the Gmail app. What is the most reliable design approach?',
      options: ['Build a fluid layout that works even without media queries', 'Send a separate campaign to each email client', 'Replace the whole email with one large image'],
      answer: 0,
      why: 'Support for media queries and style blocks varies by client, so the base layout must already work without them.'
    },
    speak: 'Explain how you test an email template before a campaign goes out.'
  },
  {
    topic: 'Gmail and Yahoo bulk sender rules',
    doc: 'https://support.google.com/a/answer/81126',
    video: 'Gmail Yahoo bulk sender requirements explained',
    summary: [
      'Gmail and Yahoo publish rules that every sender must follow, with extra rules for anyone sending about five thousand messages a day or more.',
      'They matter because mail that breaks the rules is deferred, rejected or sent to spam, however good the content is.',
      'Bulk senders need SPF and DKIM, a DMARC record with at least p equals none, alignment with the From domain, and valid reverse DNS.',
      'A common mistake is offering only a link in the footer, when marketing mail must also carry the one-click unsubscribe headers.',
      'A good rule is to keep the spam complaint rate under 0.1 percent, never reach 0.3 percent, and honour unsubscribes within two days.'
    ],
    task: 'Check one of your marketing messages against the Gmail sender checklist and list every header that proves compliance.',
    quiz: {
      q: 'What spam complaint rate must bulk senders stay below under the Gmail and Yahoo rules?',
      options: ['3 percent of delivered messages', '1 percent of delivered messages', '0.3 percent of delivered messages'],
      answer: 2,
      why: 'Both providers require the complaint rate to stay below 0.3 percent, and Gmail recommends staying under 0.1 percent.'
    },
    speak: 'Explain the Gmail and Yahoo bulk sender rules to a marketing manager who has never heard of them.'
  },
  {
    topic: 'Zoho CRM API overview and OAuth 2.0',
    doc: `${Z}/oauth-overview.html`,
    video: 'Zoho CRM API OAuth tutorial',
    summary: [
      'The Zoho CRM API lets your code read and change CRM data over HTTPS, and every request must carry an OAuth access token.',
      'OAuth matters because the integration never sees a user password, and its access is limited to the scopes that were approved.',
      'You exchange a one time grant code for an access token that lasts one hour and a refresh token that gets new access tokens.',
      'A common mistake is calling the wrong data centre domain, because an account in India or Europe has its own API address.',
      'A good rule is to request the smallest scopes, store the refresh token as a secret, and refresh from one place only.'
    ],
    task: 'Create a self client, exchange the grant code for tokens, and make one successful API call.',
    quiz: {
      q: 'Your Zoho access token expired after an hour. What should the integration do?',
      options: ['Ask the user to log in and approve access again', 'Use the refresh token to get a new access token', 'Keep sending the old token until Zoho accepts it'],
      answer: 1,
      why: 'The refresh token exists so the integration can obtain new access tokens without involving the user again.'
    },
    speak: 'Explain OAuth 2.0 to someone who has only ever used passwords.'
  },
  {
    topic: 'Zoho records: create, read and upsert',
    doc: `${Z}/upsert-records.html`,
    video: 'Zoho CRM API insert update records',
    summary: [
      'The records API creates, reads, updates and deletes entries in modules such as Leads, Contacts and Deals.',
      'It matters because most integrations are really a sync, and a sync that creates duplicates makes sales teams stop trusting the CRM.',
      'Upsert checks a field such as email, updates the record when a match exists, and inserts a new record when it does not.',
      'A common mistake is reading only the HTTP status, when each record in a batch has its own success or error result.',
      'A good rule is to send records in batches of up to one hundred, use upsert for syncs, and log every record that fails.'
    ],
    task: 'Upsert the same ten leads twice using email as the duplicate check field and prove that no duplicates appear.',
    quiz: {
      q: 'You send 100 leads in one request and 3 have an invalid email. What does the Zoho response show?',
      options: ['A separate result for each record, with 3 marked as errors', 'One error, and none of the 100 leads are saved', 'A success, with the 3 bad leads silently removed'],
      answer: 0,
      why: 'Batch calls return a result per record, so the code must read each one to find and handle partial failures.'
    },
    speak: 'Explain how you keep two systems from creating the same customer twice.'
  },
  {
    topic: 'Zoho COQL and search',
    doc: `${Z}/COQL-Overview.html`,
    video: 'Zoho CRM COQL query API tutorial',
    summary: [
      'COQL is a query language for Zoho CRM that looks like SQL select statements and uses the API names of modules and fields.',
      'It matters because fetching every record and filtering in your own code wastes API credits and takes a long time.',
      'You post a select query with conditions, ordering and a limit, and you can follow lookup fields to read related records.',
      'A common mistake is expecting full SQL, when COQL only reads data and has limits on joins and rows returned.',
      'A good rule is to use COQL for filtered reports, the search API for finding one record, and bulk read for whole modules.'
    ],
    task: 'Write a COQL query for leads created this week with their source, then find one lead by email using the search API.',
    quiz: {
      q: 'You need all leads from one source created in the last seven days. Which approach is best?',
      options: ['Fetch every lead page by page and filter in code', 'Subscribe to notifications and wait for the leads to change', 'Run one COQL query with conditions on source and created time'],
      answer: 2,
      why: 'A COQL query filters on the server, so it returns only the matching leads and uses far fewer API calls.'
    },
    speak: 'Compare COQL with SQL, and say what is missing and how you work around it.'
  },
  {
    topic: 'Zoho workflows, webhooks and notifications',
    doc: `${Z}/notifications/overview.html`,
    video: 'Zoho CRM workflow rules webhooks tutorial',
    summary: [
      'A workflow rule runs actions automatically when a record is created or edited and matches the conditions you set.',
      'This matters because leads get a fast and consistent response without anyone remembering to send an email or update a field.',
      'A rule can update fields, send email, create tasks, or call a webhook, and the notification API can push record changes to your own endpoint.',
      'A common mistake is building two rules that update each other, or forgetting that a notification channel expires and must be renewed.',
      'A good rule is to prefer pushed events over constant polling, and to verify each incoming call before trusting its data.'
    ],
    task: 'Create a workflow rule that calls a webhook when a lead status changes, and log the payload your endpoint receives.',
    quiz: {
      q: 'What is the main benefit of a webhook over polling the CRM every minute?',
      options: ['Webhooks never fail, so no retry logic is needed', 'Changes arrive quickly without spending API calls on empty checks', 'Webhooks let you skip authentication between the two systems'],
      answer: 1,
      why: 'A push arrives only when something changes, which saves API credits and reduces delay compared with repeated polling.'
    },
    speak: 'Explain a Zoho lead workflow you configured: what triggers it, what it does, and how you tested it.'
  },
  {
    topic: 'Zoho bulk APIs and API limits',
    doc: `${Z}/api-limits.html`,
    video: 'Zoho CRM bulk read write API',
    summary: [
      'Zoho limits API usage with a pool of credits per day and a cap on how many calls can run at the same time.',
      'It matters because an integration that ignores limits will stop working in the middle of a sync, usually at the worst time.',
      'For large jobs you use the bulk read and bulk write APIs, which run in the background and exchange data as compressed CSV files.',
      'A common mistake is looping over thousands of records one call at a time, which burns the daily credits within minutes.',
      'A good rule is to batch normal calls, use bulk jobs for anything large, and slow down when the remaining credits get low.'
    ],
    task: 'Export one module with a bulk read job, download the result, and note how many credits the job used.',
    quiz: {
      q: 'You must load 200,000 contacts into Zoho CRM. Which approach fits best?',
      options: ['One insert call per contact with many parallel workers', 'A single request holding all contacts as one JSON body', 'Bulk write jobs that upload CSV files and are checked for results'],
      answer: 2,
      why: 'Bulk write is built for large volumes, runs as a background job, and uses far fewer credits than single calls.'
    },
    speak: 'Explain how you would sync a very large number of records while staying under an API limit.'
  },
  {
    topic: 'Mock interview: design an email platform',
    doc: `${K}/userguide/`,
    video: 'email delivery system design interview',
    summary: [
      'A system design answer for an email platform should follow one message from the application all the way to the inbox and back.',
      'Interviewers care less about one perfect design and more about whether you name the trade-offs and the ways it can fail.',
      'Cover injection, queues and retries, IP pools and shaping, authentication, event logs, suppression, and monitoring, in that order.',
      'A common mistake is designing only the sending path and forgetting bounces, complaints, unsubscribes and the feedback into the CRM.',
      'A good rule is to state your assumptions about volume first, then say what you would measure to know the system is healthy.'
    ],
    task: 'Design an email platform for 5 million messages a day on one page, including the event flow back into the CRM.',
    quiz: {
      q: 'In an email platform design, where should the suppression check happen?',
      options: ['Before injection, so suppressed addresses never enter the queue', 'After delivery, when the logs are loaded into the warehouse', 'Only inside the unsubscribe page of each campaign'],
      answer: 0,
      why: 'Checking before injection guarantees that no system can queue mail to a bounced, complaining or unsubscribed address.'
    },
    speak: 'Give your two-minute introduction, ending with how your KumoMTA, template and Zoho work fit together as one platform.'
  }
];
