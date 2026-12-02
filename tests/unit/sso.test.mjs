// Unit tests of src/services/sso.js: automatic start, the 60-second loop guard and the signed-out marker
// (integration guide section 6b; docs/universal-sso/one-login.md). Node's built-in runner, no dependencies:
//
//   node --test tests/unit/
//
// Each test loads a fresh copy of sso.js (its config is cached per module instance) in a minimal browser stand-in.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

class MemoryStorage {
  #items = new Map();
  getItem(key) { return this.#items.has(key) ? this.#items.get(key) : null; }
  setItem(key, value) { this.#items.set(key, String(value)); }
  removeItem(key) { this.#items.delete(key); }
  clear() { this.#items.clear(); }
}

let config, now, copy = 0;

beforeEach(() => {
  now = Date.parse("2026-12-01T09:00:00Z");
  Date.now = () => now;
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
  globalThis.document = { cookie: "" };
  globalThis.location = { protocol: "https:", href: "https://learn.workeasy360.com/#/courses", hash: "#/courses", search: "" };
  config = { enabled: true, ssoOnly: true, startPath: "/api/auth/workeasy360/start", workeasy360SignOut: true,
    signedOutMarker: "__Host-lms_signed_out", storeUrl: "https://store.workeasy360.com" };
  globalThis.fetch = async (url) => ({
    ok: true, status: 200,
    headers: { get: (name) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
    json: async () => (String(url).endsWith("/auth/workeasy360/config") ? config : {}),
    text: async () => "",
  });
});

/** A fresh module instance with its config loaded, as the app has it after boot. */
async function sso() {
  const mod = await import(`../../src/services/sso.js?copy=${++copy}`);
  await mod.loadSsoConfig();
  return mod;
}

test("SSO-only, no session, no marker, no recent attempt: starts by itself", async () => {
  const { shouldAutoStart } = await sso();
  assert.equal(shouldAutoStart(), true);
});

test("password sign-in still on (not SSO-only): never starts by itself, the sign-in page offers both", async () => {
  config.ssoOnly = false;
  const { shouldAutoStart } = await sso();
  assert.equal(shouldAutoStart(), false);
});

test("WorkEasy360 sign-in not configured: never starts", async () => {
  config.enabled = false;
  const { shouldAutoStart } = await sso();
  assert.equal(shouldAutoStart(), false);
});

test("loop guard: no second automatic start within 60 seconds, one after", async () => {
  const { shouldAutoStart, startWorkeasy360SignIn } = await sso();
  startWorkeasy360SignIn({ next: "/courses" });
  assert.match(location.href, /\/auth\/workeasy360\/start\?next=%2Fcourses$/);
  now += 59_000;
  assert.equal(shouldAutoStart(), false, "within 60 s of the last start");
  now += 2_000;
  assert.equal(shouldAutoStart(), true, "after 60 s");
});

test("a successful sign-in clears the loop guard", async () => {
  const { shouldAutoStart, startWorkeasy360SignIn, clearAutoStart } = await sso();
  startWorkeasy360SignIn({});
  assert.equal(shouldAutoStart(), false);
  clearAutoStart();
  assert.equal(shouldAutoStart(), true);
});

test("signed-out marker: after a sign-out of LMS, nothing starts by itself", async () => {
  document.cookie = "other=1; __Host-lms_signed_out=1";
  const { shouldAutoStart, signedOutMarked } = await sso();
  assert.equal(signedOutMarked(), true);
  assert.equal(shouldAutoStart(), false);
});

test("over https only the __Host- marker counts (a sibling site can plant a plain cookie, never a __Host- one)", async () => {
  config.signedOutMarker = "lms_signed_out";
  document.cookie = "lms_signed_out=1";
  const { signedOutMarked, shouldAutoStart } = await sso();
  assert.equal(signedOutMarked(), false);
  assert.equal(shouldAutoStart(), true);
});

test("on plain http (local development) the plain marker counts", async () => {
  location.protocol = "http:";
  config.signedOutMarker = "lms_signed_out";
  document.cookie = "lms_signed_out=1";
  const { signedOutMarked } = await sso();
  assert.equal(signedOutMarked(), true);
});

test("a marker cleared by sign-in (empty value) no longer suppresses", async () => {
  document.cookie = "__Host-lms_signed_out=";
  const { signedOutMarked } = await sso();
  assert.equal(signedOutMarked(), false);
});

test("the launcher's organization is a UUID or nothing", async () => {
  const { isUuid, startWorkeasy360SignIn } = await sso();
  assert.equal(isUuid("0b9c3f0e-4b8a-4c56-9a51-3c2f1b7a9e10"), true);
  for (const bad of ["", "not-a-uuid", "0b9c3f0e4b8a4c569a513c2f1b7a9e10", "../../etc", null, undefined, 42]) assert.equal(isUuid(bad), false);
  startWorkeasy360SignIn({ organization: "0b9c3f0e-4b8a-4c56-9a51-3c2f1b7a9e10" });
  assert.match(location.href, /start\?organization=0b9c3f0e-4b8a-4c56-9a51-3c2f1b7a9e10$/);
});

test("every sign-in refusal has a message; not_entitled and no_seat explain the way forward", async () => {
  const { ssoErrorMessage, SSO_ERROR_MESSAGES } = await sso();
  assert.equal(ssoErrorMessage(undefined), null);
  assert.equal(ssoErrorMessage("something_new"), SSO_ERROR_MESSAGES.refused);
  assert.match(ssoErrorMessage("not_entitled"), /doesn't have LMS/);
  assert.match(ssoErrorMessage("no_seat"), /seat/);
  for (const message of Object.values(SSO_ERROR_MESSAGES)) assert.doesNotMatch(message, /WorkEasyLMS/);
});
