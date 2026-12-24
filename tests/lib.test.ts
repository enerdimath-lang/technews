import assert from "node:assert/strict";
import { test } from "node:test";
import { shiftDay, istDay, dayStreak } from "@/modules/shared/dates";
import { isPrivateAddress } from "@/modules/shared/http";
import { createSessionToken, isValidSessionToken, secretMatches } from "@/modules/shared/session";
import { findUrls, safeUrl, sameStory, stripHtml, titleTokens } from "@/modules/shared/text";

test("session tokens reject tampering, expiry and a changed password", () => {
  process.env.SESSION_SECRET = "s";
  process.env.ADMIN_PASSWORD = "p";
  const now = Date.now();
  const token = createSessionToken(now);
  assert.ok(isValidSessionToken(token, now));
  assert.ok(!isValidSessionToken(token, now + 31 * 86_400_000));
  assert.ok(!isValidSessionToken(`${now + 9e10}.${token.split(".")[1]}`, now));
  assert.ok(!isValidSessionToken(undefined));
  process.env.ADMIN_PASSWORD = "changed";
  assert.ok(!isValidSessionToken(token, now));
  delete process.env.SESSION_SECRET;
  assert.ok(!isValidSessionToken(token, now));
});

test("an unset secret never matches", () => {
  assert.ok(!secretMatches("", ""));
  assert.ok(!secretMatches("x", undefined));
  assert.ok(secretMatches("x", "x"));
});

test("safeUrl allows only web links and removes tracking", () => {
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("not a url"), null);
  assert.equal(safeUrl("https://a.com/x?utm_source=rss&id=2#top"), "https://a.com/x?id=2");
  assert.deepEqual(findUrls("see https://a.com/x). and (https://b.com/y)"), ["https://a.com/x", "https://b.com/y"]);
});

test("private addresses are blocked", () => {
  for (const ip of ["127.0.0.1", "10.1.1.1", "169.254.169.254", "192.168.1.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:7f00:1"]) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ["8.8.8.8", "140.82.112.3", "2606:4700::1111"]) assert.ok(!isPrivateAddress(ip), ip);
});

test("sameStory joins reworded headlines but keeps different ones", () => {
  const same = (a: string, b: string) => sameStory(titleTokens(a), titleTokens(b));
  assert.ok(same("OpenAI launches new GPT model for coding", "OpenAI launches a new coding GPT model"));
  assert.ok(!same("OpenAI launches new GPT model for coding", "Google updates Search ranking for small sites"));
  assert.ok(!same("React 20", "React 19"));
});

test("stripHtml decodes entities and keeps line breaks", () => {
  assert.equal(stripHtml("<b>A &amp; B</b><p>C&#x27;s</p><script>x()</script>"), "A & B\nC's");
});

test("study days use India time and streaks allow today to be pending", () => {
  assert.equal(istDay(new Date("2026-01-01T19:00:00Z")), "2026-01-02");
  assert.equal(shiftDay("2026-03-01", -1), "2026-02-28");
  assert.equal(dayStreak(["2026-01-04", "2026-01-03", "2026-01-01"], "2026-01-05"), 2);
  assert.equal(dayStreak(["2026-01-01"], "2026-01-05"), 0);
});
