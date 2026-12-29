import { lookup as dnsLookup } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { safeUrl, stripHtml, truncate } from "@/modules/shared/text";

const USER_AGENT = "Mozilla/5.0 (compatible; TechRadarHub/1.0)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const FETCH_TIMEOUT_MS = 20_000;

/** Feeds are a few megabytes at most. A source that sends far more is broken or hostile. */
const MAX_RESPONSE_BYTES = 30 * 1024 * 1024;

async function readCapped(response: Response) {
  if (Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES) throw Object.assign(new Error("Response too large"), { final: true });
  if (!response.body) return "";
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    bytes += chunk.byteLength;
    if (bytes > MAX_RESPONSE_BYTES) throw Object.assign(new Error("Response too large"), { final: true });
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

type FetchInit = { method?: "POST"; headers?: Record<string, string>; body?: string; /** Set false for a POST that must not happen twice, such as sending a message. */ retry?: boolean };

/**
 * Request with a timeout, a size limit and one polite retry on rate limits, server errors and network blips.
 * A POST is retried only when the caller says a repeat is harmless: after a timeout nobody knows whether the first one arrived.
 */
export async function fetchText(url: string, { retry, ...init }: FetchInit = {}): Promise<string> {
  const mayRetry = retry ?? init.method !== "POST";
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
      if (response.ok) return await readCapped(response);
      // The body of a failed request is never read.
      await response.body?.cancel().catch(() => undefined);
      failure = new Error(`HTTP ${response.status}`);
      if (response.status !== 429 && response.status < 500) throw Object.assign(failure, { final: true });
      const retryAfter = Number(response.headers.get("retry-after"));
      if (retryAfter > 0) waitMs = Math.min(retryAfter * 1000, 8000);
    } catch (error) {
      failure = error as Error;
      if ((error as { final?: boolean }).final) throw error;
    }
    if (attempt >= 1 || !mayRetry) throw failure;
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

/**
 * A DNS lookup that refuses private and local addresses. It is handed to the
 * socket itself, so the address that was checked is the address that is
 * connected to. Checking first and fetching afterwards would leave a gap in
 * which a hostile DNS server could answer differently the second time.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...(typeof options === "object" ? options : {}), all: true }, (error, addresses) => {
    const list = Array.isArray(addresses) ? addresses : [];
    if (error) return callback(error, "", 0);
    if (!list.length || list.some((entry) => isPrivateAddress(entry.address))) return callback(Object.assign(new Error("Refusing to contact a private address"), { code: "EPRIVATE" }), "", 0);
    if (typeof options === "object" && options.all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
};

/** One GET with no redirect following, connecting only to public addresses. The caller reads or destroys the body. */
function getPublic(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  // A literal IP address skips DNS, so it is checked here instead.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateAddress(host)) return Promise.reject(new Error("Refusing to contact a private address"));
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, { method: "GET", signal, lookup: publicLookup, headers: { "user-agent": USER_AGENT, accept: "text/html", "accept-encoding": "gzip, deflate, br" } }, resolve);
    request.on("error", reject);
    request.end();
  });
}

function decoded(response: IncomingMessage): Readable {
  const encoding = String(response.headers["content-encoding"] ?? "").toLowerCase();
  if (encoding.includes("br")) return response.pipe(createBrotliDecompress());
  if (encoding.includes("gzip")) return response.pipe(createGunzip());
  if (encoding.includes("deflate")) return response.pipe(createInflate());
  return response;
}

export type PageMeta = { title: string; description: string };
export type PublicPage = { html: string; /** Milliseconds from the first request to the end of the HTML that was read. */ ms: number; /** The address after redirects. */ url: string };

/**
 * The HTML of a public page. Only public addresses are connected to, every
 * redirect is re-checked, and at most 512 KB is read. Null when the page
 * cannot be read or is not HTML.
 */
export async function fetchPublicHtml(rawUrl: string, timeoutMs = 8000): Promise<PublicPage | null> {
  const started = Date.now();
  try {
    let url = safeUrl(rawUrl);
    const signal = AbortSignal.timeout(timeoutMs);
    for (let hop = 0; url && hop < 4; hop++) {
      const response = await getPublic(new URL(url), signal);
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        response.destroy();
        url = safeUrl(new URL(response.headers.location ?? "", url).toString());
        continue;
      }
      if (status < 200 || status >= 300 || !String(response.headers["content-type"] ?? "").includes("html")) {
        response.destroy();
        return null;
      }
      const decoder = new TextDecoder();
      let html = "";
      for await (const chunk of decoded(response) as AsyncIterable<Uint8Array>) {
        html += decoder.decode(chunk, { stream: true });
        if (html.length > 512_000) break;
      }
      response.destroy();
      return { html, ms: Date.now() - started, url };
    }
  } catch {
    // Unreachable, too slow or refused: the caller treats it as "no page".
  }
  return null;
}

/** The content of a <meta name|property="..."> tag, or "". */
export function metaContent(html: string, name: string) {
  const tag = new RegExp(`<meta[^>]+(?:name|property)=["'](?:og:)?${name}["'][^>]*>`, "i").exec(html)?.[0] ?? "";
  return stripHtml(/content="([^"]*)"|content='([^']*)'/i.exec(tag)?.slice(1).find(Boolean) ?? "");
}

export const pageTitle = (html: string) => metaContent(html, "title") || stripHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");

/** Title and description of a link the user forwarded. A link without readable metadata is still worth saving, so failures return null. */
export async function fetchPageMeta(rawUrl: string): Promise<PageMeta | null> {
  const page = await fetchPublicHtml(rawUrl);
  if (!page) return null;
  const title = pageTitle(page.html);
  return title ? { title: truncate(title, 200), description: truncate(metaContent(page.html, "description"), 800) } : null;
}
