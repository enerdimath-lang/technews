import dns from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import axios from 'axios';

const privateNets = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) privateNets.addSubnet(net, bits, 'ipv4');
privateNets.addSubnet('::1', 128, 'ipv6');
privateNets.addSubnet('fc00::', 7, 'ipv6');
privateNets.addSubnet('fe80::', 10, 'ipv6');
const isPrivate = (ip: string) => privateNets.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');

/** Domains come from strangers, so never let one resolve to this machine or LAN. */
async function publicLookup(host: string): Promise<[string, 4 | 6]> {
  const { address, family } = await dns.lookup(host);
  if (isPrivate(address)) throw new Error(`${host} resolves to a private address`);
  return [address, family as 4 | 6];
}

export interface Page { url: string; html: string }

/** One public HTML page, or null. Never throws: a site that is down is not an error. */
export async function fetchPage(url: string): Promise<Page | null> {
  try {
    const res = await axios.get<string>(url, {
      timeout: 10_000, maxRedirects: 3, maxContentLength: 3_000_000, responseType: 'text',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; site-summary/1.0)', Accept: 'text/html' },
      lookup: publicLookup as any,
      beforeRedirect: (o: any) => { if (isIP(o.hostname) && isPrivate(o.hostname)) throw new Error('redirect to private address'); }
    });
    if (typeof res.data !== 'string' || !/html/i.test(String(res.headers['content-type'] ?? 'html'))) return null;
    return { url: res.request?.res?.responseUrl ?? url, html: res.data };
  } catch { return null; }
}
