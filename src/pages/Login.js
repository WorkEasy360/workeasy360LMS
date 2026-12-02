// LMS Login (one WorkEasy360 account for Academy Admin, Instructor and Learner — spec §9.1) and the shared layout every
// sign-in screen uses. On a desktop monitor the design (1672 × 941) is scaled to fit the window, and its two halves keep
// the design's share of the width — the dark artwork panel and the light sign-in panel each run to the window edge, with
// their content centred, so the gaps on the left and right stay even on any monitor shape. Phones get a stacked layout.
import { h, mount } from "../lib/dom.js";
import { icon as ico } from "../lib/icons.js";
import { BRAND_IMAGES } from "../components/Brand.js";
import { LoginStory, Lockup } from "../components/LoginArt.js";
import { login, DEMO_USER_BY_ROLE, DEMO_EMAIL_BY_ROLE, DEMO_PASSWORD, DEMO_ENABLED, loginReal, setRemember } from "../lib/store.js";
import { userById } from "../services/people.js";
import { navigate, currentRoute } from "../router.js";
import { loadSsoConfig, startWorkeasy360SignIn, ssoErrorMessage } from "../services/sso.js";

const STAGE_W = 1672, STAGE_H = 941;
// Horizontal spacing: the dark panel's widest element (the "One Login" banner, design x 40–965) and the card (615 wide,
// at x 31 in its panel) each get the same gap on both sides — window edge, banner, split, card, window edge are evenly
// spaced on any monitor shape.
const BANNER_X = 40, BANNER_W = 925, CARD_X = 31, CARD_W = 615;
const COMPACT_BELOW = 1000; // narrower windows (phones, small tablets) get the stacked layout

/** Mounts the sign-in layout: artwork on the left, `card` (the form) on the right. */
export function AuthShell(root, card, { login: isLogin = false, below = null } = {}) {
  const cardEl = h("section", { class: ["auth-card", isLogin ? "is-login" : "is-form"], "aria-label": "Sign in" }, card);
  const art = h("div", { class: "auth-art" }, LoginStory());
  const dark = h("div", { class: "auth-dark" }, art);
  const right = h("div", { class: "auth-right" }, [cardEl, below && h("div", { class: "auth-below" }, below)]);
  const page = h("div", { class: "auth" }, [dark, right]);
  mount(root, page);

  const fit = () => {
    if (!page.isConnected) { removeEventListener("resize", fit); return; }
    const W = document.documentElement.clientWidth, H = window.innerHeight;
    const compact = W < COMPACT_BELOW || W / H < 0.9;
    page.classList.toggle("is-compact", compact);
    if (compact) { art.style.transform = right.style.transform = dark.style.width = ""; return; }
    // One scale for both halves, so the whole design fits the window; the spare width becomes four equal gaps.
    const k = Math.min(W / STAGE_W, H / STAGE_H);
    const gap = (W - (BANNER_W + CARD_W) * k) / 4, y = (H - STAGE_H * k) / 2;
    const split = BANNER_W * k + 2 * gap;
    dark.style.width = `${split}px`;
    art.style.transform = `translate(${gap - BANNER_X * k}px, ${y}px) scale(${k})`;
    right.style.transform = `translate(${split + gap - CARD_X * k}px, ${y}px) scale(${k})`;
  };
  addEventListener("resize", fit);
  fit();
  return page;
}

/** Header used by the other sign-in cards (create account, password reset, new academy). */
export function AuthHead(title, sub) {
  return [
    h("div", { class: "ac-head-logo" }, Lockup({ src: BRAND_IMAGES.logo, markH: 49, textX: 67.2, textY: 1.8, textScale: 0.4488 })),
    h("div", { class: "ac-pill" }, [ico("cap", 34), h("span", {}, "LMS")]),
    h("h1", { class: "ac-title", id: "page-title", tabindex: "-1" }, title),
    sub && h("p", { class: "ac-sub" }, sub),
  ];
}

const TILES = [
  { icon: "cap", title: "Build Courses", text: ["Create and share", "your knowledge"] },
  { icon: "play", title: "Learn Anywhere", text: ["Access courses on", "web and mobile"] },
  { icon: "group", title: "Join Community", text: ["Discuss, share and", "grow together"] },
];
// Tile icons as drawn in the design (60 × 52 box, bold green strokes).
const TILE_SVG = {
  cap: '<path d="M30 6 4 18l26 12 26-12Z"/><path d="M14 23.2v11.3c0 3.8 7.2 7.6 16 7.6s16-3.8 16-7.6V23.2"/><path d="M55.6 18.4v12.4"/><circle cx="55.6" cy="33.8" r="2.4" fill="currentColor"/>',
  play: '<rect x="12" y="6" width="36" height="25" rx="3"/><path d="M26.5 13v11l9.4-5.5Z" fill="currentColor" stroke-width="1.6"/><path d="M5.5 37.5h49a2.5 2.5 0 0 1-2.5 3.5H8a2.5 2.5 0 0 1-2.5-3.5Z"/><path d="M12 31.4v5.8M48 31.4v5.8"/>',
  group: '<circle cx="30" cy="12" r="7"/><path d="M17.6 44v-3.4c0-7.4 5.5-12.3 12.4-12.3s12.4 4.9 12.4 12.3V44Z"/><path d="M13.5 22.6a5 5 0 1 1 6-7.6"/><path d="M5.5 41.5v-2.4c0-5.2 3.4-8.6 7.6-9.2"/><path d="M46.5 22.6a5 5 0 1 0-6-7.6"/><path d="M54.5 41.5v-2.4c0-5.2-3.4-8.6-7.6-9.2"/>',
};
const tileSvg = (name) => `<svg viewBox="0 0 60 48" width="60" height="48" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TILE_SVG[name]}</svg>`;

export function LoginPage(root) {
  const email = h("input", { class: "ac-input", type: "email", autocomplete: "username", placeholder: "Enter your email", required: true, id: "login-email", "data-login-email": "" });
  const password = h("input", { class: "ac-input", type: "password", autocomplete: "current-password", placeholder: "Enter your password", required: true, id: "login-password", "data-login-password": "" });
  const eye = h("button", { class: "ac-eye", type: "button", "aria-label": "Show password", "aria-pressed": "false", onclick: () => {
    const show = password.type === "password";
    password.type = show ? "text" : "password";
    eye.setAttribute("aria-pressed", String(show));
    eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
    eye.replaceChildren(ico(show ? "eye-off" : "eye", 30));
  } }, ico("eye", 30));
  const remember = h("input", { type: "checkbox", class: "ac-check", id: "login-remember", "data-login-remember": "" });
  const error = h("div", { class: "ac-error", role: "alert", hidden: true, "data-login-error": "" });
  const sub = h("p", { class: "ac-sub ac-el", style: "--x:0;--y:199px;--w:615px" }, ["Access your learning workspace,", h("br"), "courses and community."]);
  const submit = h("button", { class: "ac-primary ac-el", type: "submit", style: "--x:30px;--y:504px;--w:555px;--h:58px", "data-login-submit": "" }, [ico("login", 34), h("span", {}, "Log In to LMS")]);

  const showError = (msg) => { error.textContent = msg; error.hidden = false; sub.hidden = true; };
  const form = h("form", { class: "ac-form", "aria-label": "LMS Login", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    error.hidden = true; sub.hidden = false;
    if (!/^\S+@\S+\.\S+$/.test(email.value.trim()) || !password.value) return showError("Enter your email address and password.");
    submit.disabled = true;
    try { setRemember(remember.checked); await loginReal(email.value.trim(), password.value); password.value = ""; navigate("/"); }
    catch (err) { showError(err.status === 401 ? "That email and password don't match an active account." : err.status === 429 ? err.message : err.message || "Sign-in is unavailable right now."); }
    finally { submit.disabled = false; }
  } }, [
    h("label", { class: "ac-label ac-el", for: "login-email", style: "--x:32px;--y:273.2px" }, "Email Address"),
    h("div", { class: "ac-field ac-el", style: "--x:31px;--y:302px;--w:554px;--h:48px" }, [h("span", { class: "ac-ico ac-ico-mail" }, ico("mail", 30)), email]),
    h("label", { class: "ac-label ac-el", for: "login-password", style: "--x:32px;--y:363.2px" }, "Password"),
    h("div", { class: "ac-field ac-el", style: "--x:31px;--y:392px;--w:554px;--h:46px" }, [h("span", { class: "ac-ico ac-ico-lock" }, ico("lock", 27)), password, eye]),
    h("div", { class: "ac-row ac-el", style: "--x:34px;--y:455px;--w:550px;--h:25px" }, [
      h("label", { class: "ac-remember", for: "login-remember" }, [remember, h("span", {}, "Remember me")]),
      h("a", { class: "ac-forgot", href: "#/forgot", "data-login-forgot": "" }, "Forgot Password?"),
    ]),
    submit,
    h("div", { class: "ac-or ac-el", style: "--x:31px;--y:579px;--w:554px;--h:36px", "aria-hidden": "true" }, h("span", {}, "OR")),
    h("a", { class: "ac-secondary ac-el", href: "#/signup", style: "--x:30px;--y:630px;--w:555px;--h:51px", "data-login-signup": "" }, [ico("user-plus", 34), h("span", {}, "Create LMS Account")]),
  ]);

  const tiles = h("div", { class: "ac-tiles ac-el", style: "--x:16px;--y:708px;--w:586px;--h:144px" }, TILES.map((t) => h("div", { class: "ac-tile" }, [
    h("span", { class: "ac-tile-ico", html: tileSvg(t.icon) }),
    h("strong", {}, t.title), h("span", {}, [t.text[0], h("br"), t.text[1]]),
  ])));
  const card = [
    h("div", { class: "ac-el ac-logo", style: "--x:139px;--y:20px" }, Lockup({ src: BRAND_IMAGES.logo, markH: 49, textX: 67.2, textY: 1.8, textScale: 0.4488 })),
    h("div", { class: "ac-pill ac-el", style: "--x:220px;--y:85px;--w:174px;--h:48px" }, [ico("cap", 50), h("span", {}, "LMS")]),
    h("h1", { class: "ac-title ac-el", id: "page-title", tabindex: "-1", style: "--x:0;--y:144.2px;--w:615px" }, "LMS Login"),
    sub, error,
    form,
    tiles,
  ];

  const demo = DEMO_ENABLED && h("div", { class: "auth-demo", "data-demo-workspaces": "" }, [
    h("span", {}, "Demo workspaces:"),
    ...["learner", "instructor", "admin"].map((role) => {
      const user = userById(DEMO_USER_BY_ROLE[role]);
      return h("button", { class: "auth-demo-btn", type: "button", "data-role": role, title: user?.name || "", onclick: async () => {
        try { await loginReal(DEMO_EMAIL_BY_ROLE[role], DEMO_PASSWORD); }
        catch (err) { console.warn("[login] backend unavailable, continuing in local-only demo mode:", err.message); login(user.id); }
        navigate("/");
      } }, role[0].toUpperCase() + role.slice(1));
    }),
  ]);

  const page = AuthShell(root, card, { login: true, below: demo });

  // ---- Sign in with WorkEasy360 (docs/workeasy360-sso.md) ----
  // Offered only when the backend has it configured, so without it this page is exactly the design. Never started
  // automatically from this page (integration guide 6a/6b): the person chooses. When LMS is SSO-only, the password way
  // in is not offered at all.
  const ssoCode = currentRoute().query?.sso_error;
  const showSsoError = (config) => {
    const message = ssoErrorMessage(ssoCode);
    if (!message) return;
    // No access to LMS (not bought, or no seat): a way back to the WorkEasy360 Store, where an owner can get it.
    const storeUrl = STORE_LINK_CODES.has(ssoCode) && safeStoreUrl(config?.storeUrl);
    error.replaceChildren(message, ...(storeUrl ? [" ", h("a", { href: storeUrl, target: "_top", rel: "noopener", "data-sso-store": "" }, "Open the WorkEasy360 Store")] : []));
    error.hidden = false; sub.hidden = true;
  };
  showSsoError(null);
  loadSsoConfig().then((config) => {
    if (!page.isConnected) return;
    showSsoError(config);
    if (!config?.enabled) return;
    const ssoButton = h("button", { class: ["ac-el", "ac-sso", config.ssoOnly ? "ac-primary" : "ac-secondary"], type: "button", "data-sso-start": "",
      onclick: () => startWorkeasy360SignIn({ next: currentRoute().query?.next }) }, [
      h("img", { class: "ac-sso-mark", src: BRAND_IMAGES.mark, alt: "", width: 32, height: 32 }),
      h("span", {}, "Continue with WorkEasy360"),
    ]);
    if (config.ssoOnly) {
      // Only WorkEasy360: the password fields, the account links and the "OR" line go; the button takes their place.
      const note = h("p", { class: "ac-sso-note ac-el" }, "One WorkEasy360 account for Academy Admin, Instructor and Learner.");
      form.hidden = true;
      form.after(ssoButton, note);
      place(ssoButton, 30, 290, 555, 58); place(note, 0, 366, 615); place(tiles, 16, 420);
      page.querySelector(".auth-card")?.classList.add("is-sso-only");
    } else {
      // Password sign-in stays. WorkEasy360 is the second way in: under "OR", above "Create LMS Account".
      const or = form.querySelector(".ac-or"), signup = form.querySelector("[data-login-signup]");
      or.after(ssoButton);
      place(or, 31, 572, 554, 32); place(ssoButton, 30, 612, 555, 46); place(signup, 30, 666, 555, 46); place(tiles, 16, 724);
    }
  });
}

// Refusals for which the WorkEasy360 Store is the way forward (the organization lacks LMS, or the person lacks a seat).
const STORE_LINK_CODES = new Set(["not_entitled", "no_seat"]);
/** The Store address from the backend's public config, only if it is an absolute https (or local http) URL. */
function safeStoreUrl(raw) {
  try { const u = new URL(raw); return u.protocol === "https:" || (u.protocol === "http:" && /^(localhost|127\.)/.test(u.hostname)) ? u.href : null; } catch { return null; }
}
/** Moves a design-positioned element (desktop layout; the stacked phone layout ignores these). */
function place(el, x, y, w, height) {
  el.style.setProperty("--x", x + "px"); el.style.setProperty("--y", y + "px");
  if (w != null) el.style.setProperty("--w", w + "px");
  if (height != null) el.style.setProperty("--h", height + "px");
}
