// "Your access to LMS has ended" (integration guide section 7). WorkEasy360 decides access per organization and person;
// when it ends, the backend refuses organization-scoped requests with workeasy360_access_ended and the provider's
// reason, while the session itself stays valid. The app then shows this one page - what happened, where to go (the
// WorkEasy360 Store when buying or renewing is the way forward), and a way to sign out - instead of failing request by
// request.
import { h } from "../lib/dom.js";
import { icon as ico } from "../lib/icons.js";
import { signOut } from "../lib/store.js";
import { ssoConfig, loadSsoConfig } from "../services/sso.js";
import { navigate } from "../router.js";
import { toast } from "./Overlay.js";

// The reasons WorkEasy360 sends with a denial (guide section 7), in the words the guide asks for.
const REASONS = {
  not_entitled: { text: "Your organization doesn't have LMS. An owner can get it in the WorkEasy360 Store.", store: true },
  expired: { text: "Your organization's LMS subscription has ended. An owner can renew it in the WorkEasy360 Store.", store: true },
  suspended: { text: "Your organization's access to LMS is suspended. Contact your administrator." },
  membership_inactive: { text: "Your access has ended. Ask an administrator." },
  no_seat: { text: "You don't have an LMS seat. Ask an administrator for a seat, or see the WorkEasy360 Store.", store: true },
};

let shown = null;

/** Shows (or updates) the page. Safe to call for every refused request: there is only ever one. */
export async function showAccessEnded({ reason, message } = {}) {
  const known = REASONS[reason];
  const text = known?.text || message || "Your access to LMS has ended. An owner can resolve this in WorkEasy360.";
  const config = ssoConfig() || (await loadSsoConfig());
  const storeUrl = known?.store ? safeStoreUrl(config?.storeUrl) : null;
  const card = h("div", { class: "access-ended-card", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "access-ended-title", "data-access-ended": reason || "" }, [
    h("span", { class: "access-ended-icon" }, ico("lock", 28)),
    h("h1", { id: "access-ended-title", tabindex: "-1" }, "Your access to LMS has ended"),
    h("p", {}, text),
    h("div", { class: "access-ended-actions" }, [
      storeUrl && h("a", { class: "btn btn-primary", href: storeUrl, target: "_top", rel: "noopener", "data-access-store": "" }, "Open the WorkEasy360 Store"),
      h("button", { class: "btn btn-secondary", type: "button", onclick: () => location.reload() }, "Try again"),
      h("button", { class: "btn btn-secondary", type: "button", "data-access-signout": "", onclick: async () => { try { await signOut(); hideAccessEnded(); navigate("/login"); } catch (err) { toast(err.message, { type: "error" }); } } }, "Sign out"),
    ]),
  ]);
  if (shown) shown.replaceChildren(card);
  else { shown = h("div", { class: "access-ended" }, card); document.body.append(shown); }
  card.querySelector("h1").focus();
}

export function hideAccessEnded() { shown?.remove(); shown = null; }

/** The Store address from the backend's public config, only if it is an absolute https (or local http) URL. */
function safeStoreUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || (u.protocol === "http:" && /^(localhost|127\.)/.test(u.hostname)) ? u.href : null;
  } catch { return null; }
}
