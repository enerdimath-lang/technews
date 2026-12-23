import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { safeUrl, stripHtml, truncate } from "@/lib/text";

const USER_AGENT = "Mozilla/5.0 (compatible; TechRadarHub/1.0)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const FETCH_TIMEOUT_MS = 20_000;

/** Request with a timeout and one polite retry on rate limits, server errors and network blips. */
export async function fetchText(url: string, init: { method?: "POST"; headers?: Record<string, string>; body?: string } = {}): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    let failure: Error;
    let waitMs = 1500;
    try {
      const response = await fetch(url, {
        ...init,
        headers: { "user-agent": USER_AGENT, accept: "*/*", ...init.headers },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        cache: "no-store",
      });
      if (response.ok) return await response.text();
      failure = new Error(`HTTP ${response.status}`);
      if (response.status !== 429 && response.status < 500) throw Object.assign(failure, { final: true });
      const retryAfter = Number(response.headers.get("retry-after"));
      if (retryAfter > 0) waitMs = Math.min(retryAfter * 1000, 8000);
    } catch (error) {
      failure = error as Error;
      if ((error as { final?: boolean }).final) throw error;
    }
    if (attempt >= 1) throw failure;
    await sleep(waitMs);
  }
}

export const fetchJson = async <T>(url: string, init?: Parameters<typeof fetchText>[1]): Promise<T> => JSON.parse(await fetchText(url, init)) as T;

const privateRanges = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) privateRanges.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const) {
  privateRanges.addSubnet(net, prefix, "ipv6");
}

export function isPrivateAddress(address: string) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const ip = mapped ?? address;
  if (/^::ffff:/i.test(ip)) return true;
  return privateRanges.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
}

async function isPublicHost(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  return addresses.length > 0 && !addresses.some(isPrivateAddress);
}

export type PageMeta = { title: string; description: string };

/**
 * Title and description of a link the user forwarded. Only public hosts are
 * contacted, every redirect is re-checked, and at most 512 KB is read.
 */
export async function fetchPageMeta(rawUrl: string): Promise<PageMeta | null> {
  try {
    let url = safeUrl(rawUrl);
    const signal = AbortSignal.timeout(8000);
    for (let hop = 0; url && hop < 4; hop++) {
      if (!(await isPublicHost(new URL(url).hostname))) return null;
      const response: Response = await fetch(url, { redirect: "manual", signal, headers: { "user-agent": USER_AGENT, accept: "text/html" } });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        url = safeUrl(new URL(response.headers.get("location") ?? "", url).toString());
        continue;
      }
      if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("html")) return null;
      const decoder = new TextDecoder();
      let html = "";
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        html += decoder.decode(chunk, { stream: true });
        if (html.length > 512_000) break;
      }
      const meta = (name: string) => {
        const tag = new RegExp(`<meta[^>]+(?:name|property)=["'](?:og:)?${name}["'][^>]*>`, "i").exec(html)?.[0] ?? "";
        return stripHtml(/content="([^"]*)"|content='([^']*)'/i.exec(tag)?.slice(1).find(Boolean) ?? "");
      };
      const title = meta("title") || stripHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
      return title ? { title: truncate(title, 200), description: truncate(meta("description"), 800) } : null;
    }
  } catch {
    // A link without readable metadata is still worth saving.
  }
  return null;
}
