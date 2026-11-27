// Sign-in artwork (left panel of the LMS Login design): neon background swooshes, the brand block, the four feature
// tiles, the "One Login for Everyone" banner and the 3D laptop showing the Academy Admin home. Everything is drawn in
// the design's own coordinate space (995 × 941 of the 1672 × 941 design) and scaled by AuthShell to fit any desktop
// monitor; the background reaches well past the panel on every side so a wider dark panel never shows an edge.
// The laptop screen is laid out flat (1240 × 800) and projected onto the lid with a perspective transform measured
// from the design. Purely decorative: hidden from assistive technology.
import { h } from "../lib/dom.js";
import { icon as ico } from "../lib/icons.js";
import { BRAND_IMAGES } from "./Brand.js";
import { coverArt } from "./CoverArt.js";

// Flat 1240×800 screen → lid quad TL(428,402.7) TR(960.3,338.8) BR(939,762.4) BL(387.7,756.9), as CSS matrix3d.
const SCREEN_MATRIX = "matrix3d(0.3028054672,-0.096151236,0,-0.0001316971,-0.0701348164,0.4041732525,0,-0.0000509668,0,0,1,0,428,402.7,0,1)";

/** The WorkEasy360 lockup drawn from the brand artwork, with the mark and the wordmark scaled independently so both
 *  land exactly where the design places them. */
export function Lockup({ src, markH, textX, textY, textScale }) {
  const k1 = markH / 120, k2 = textScale;
  const w = textX + 592 * k2, hh = Math.max(markH, textY + 120 * k2);
  return h("div", { class: "lk", role: "img", "aria-label": "WorkEasy360", style: `width:${w}px;height:${hh}px` }, [
    h("span", { class: "lk-part", style: `left:0;top:0;width:${134 * k1}px;height:${120 * k1}px;background-image:url(${src});background-size:${742 * k1}px ${120 * k1}px;background-position:0 0` }),
    h("span", { class: "lk-part", style: `left:${textX}px;top:${textY}px;width:${592 * k2}px;height:${120 * k2}px;background-image:url(${src});background-size:${742 * k2}px ${120 * k2}px;background-position:${-150 * k2}px 0` }),
  ]);
}

const BG_SVG = `
<svg class="la-bg" viewBox="-1300 -700 3000 2341" width="3000" height="2341" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="la-base" x1="0" y1="0" x2="995" y2="941" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#012337"/><stop offset=".45" stop-color="#001E30"/><stop offset=".8" stop-color="#012233"/><stop offset="1" stop-color="#013B48"/>
    </linearGradient>
    <radialGradient id="la-right" cx="1010" cy="420" r="1" gradientTransform="translate(1010 420) scale(310 430) translate(-1010 -420)" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#02A893" stop-opacity="1"/><stop offset=".45" stop-color="#019486" stop-opacity=".6"/><stop offset="1" stop-color="#016A6C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="la-c2" cx="638" cy="-107" r="344" gradientUnits="userSpaceOnUse">
      <stop offset=".62" stop-color="#016F70"/><stop offset=".86" stop-color="#01957F"/><stop offset="1" stop-color="#02B892"/>
    </radialGradient>
    <radialGradient id="la-c1" cx="607" cy="-19" r="258" gradientUnits="userSpaceOnUse">
      <stop offset=".5" stop-color="#02987A"/><stop offset=".74" stop-color="#03BA86"/><stop offset=".9" stop-color="#02E096"/><stop offset=".97" stop-color="#03F3A8"/><stop offset="1" stop-color="#05FBB8"/>
    </radialGradient>
    <!-- the soft glow inside the crescent: brightest along its rim, fading inward and toward the lower left -->
    <radialGradient id="la-c0" cx="494" cy="-133" r="293" gradientUnits="userSpaceOnUse">
      <stop offset=".47" stop-color="#012538" stop-opacity="0"/><stop offset=".59" stop-color="#014451"/><stop offset=".73" stop-color="#016260"/><stop offset=".9" stop-color="#01846F"/><stop offset="1" stop-color="#029474"/>
    </radialGradient>
    <linearGradient id="la-fade-a" x1="262" y1="-200.6" x2="397" y2="-304" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".294" stop-color="#fff" stop-opacity=".4"/><stop offset=".529" stop-color="#fff" stop-opacity=".72"/><stop offset=".765" stop-color="#fff" stop-opacity=".92"/><stop offset="1" stop-color="#fff" stop-opacity="1"/>
    </linearGradient>
    <radialGradient id="la-lift" cx="760" cy="120" r="520" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#025A6B" stop-opacity=".5"/><stop offset=".5" stop-color="#025A6B" stop-opacity=".24"/><stop offset="1" stop-color="#025A6B" stop-opacity="0"/>
    </radialGradient>
    <mask id="la-fade-a-mask" maskUnits="userSpaceOnUse" x="-1300" y="-700" width="3000" height="2341"><rect x="-1300" y="-700" width="3000" height="2341" fill="url(#la-fade-a)"/></mask>
    <mask id="la-band" maskUnits="userSpaceOnUse" x="-1300" y="-700" width="3000" height="2341"><circle cx="638" cy="-107" r="344" fill="#fff"/><circle cx="607" cy="-19" r="258" fill="#000"/></mask>
    <mask id="la-crescent" maskUnits="userSpaceOnUse" x="-1300" y="-700" width="3000" height="2341"><circle cx="607" cy="-19" r="258" fill="#fff"/><circle cx="494" cy="-133" r="293" fill="#000"/></mask>
    <filter id="la-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter>
    <radialGradient id="la-edge0" cx="494" cy="-133" r="340" gradientUnits="userSpaceOnUse">
      <stop offset=".86" stop-color="#05F7AE" stop-opacity=".95"/><stop offset=".95" stop-color="#03E39A" stop-opacity=".5"/><stop offset="1" stop-color="#02C88A" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="la-fade" x1="305.7" y1="-234.1" x2="476.4" y2="-364.8" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".19" stop-color="#fff" stop-opacity=".22"/><stop offset=".395" stop-color="#fff" stop-opacity=".38"/><stop offset=".507" stop-color="#fff" stop-opacity=".5"/><stop offset=".674" stop-color="#fff" stop-opacity=".72"/><stop offset=".805" stop-color="#fff" stop-opacity=".88"/><stop offset="1" stop-color="#fff" stop-opacity="1"/>
    </linearGradient>
    <mask id="la-fade-mask" maskUnits="userSpaceOnUse" x="-1300" y="-700" width="3000" height="2341"><rect x="-1300" y="-700" width="3000" height="2341" fill="url(#la-fade)"/></mask>
    <linearGradient id="la-wave" x1="0" y1="725" x2="0" y2="960" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#05FBA6"/><stop offset=".45" stop-color="#01FA96"/><stop offset=".6" stop-color="#01B276"/><stop offset=".78" stop-color="#015F52"/><stop offset="1" stop-color="#023339"/>
    </linearGradient>
    <linearGradient id="la-wave-h" x1="-60" y1="0" x2="995" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".0995" stop-color="#fff" stop-opacity="1"/><stop offset=".1327" stop-color="#fff" stop-opacity=".78"/><stop offset=".1754" stop-color="#fff" stop-opacity=".62"/><stop offset=".2085" stop-color="#fff" stop-opacity=".45"/><stop offset=".2464" stop-color="#fff" stop-opacity=".35"/><stop offset=".8815" stop-color="#fff" stop-opacity=".55"/><stop offset=".9384" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="1"/>
    </linearGradient>
    <mask id="la-wave-mask" maskUnits="userSpaceOnUse" x="-1300" y="-700" width="3000" height="2341"><rect x="-1300" y="600" width="3000" height="600" fill="url(#la-wave-h)"/></mask>
    <radialGradient id="la-halo" cx="0" cy="0" r="1" gradientTransform="translate(1000 712) scale(85 55)" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#03B996" stop-opacity=".75"/><stop offset=".6" stop-color="#02967F" stop-opacity=".35"/><stop offset="1" stop-color="#02967F" stop-opacity="0"/>
    </radialGradient>
    <filter id="la-blur18" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="la-blur6" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
    <radialGradient id="la-shadow" cx="0" cy="0" r="1" gradientTransform="translate(570 843) scale(425 22)" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#000814" stop-opacity="1"/><stop offset=".55" stop-color="#000814" stop-opacity=".95"/><stop offset=".85" stop-color="#000814" stop-opacity=".55"/><stop offset="1" stop-color="#000814" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="-1300" y="-700" width="3000" height="2341" fill="url(#la-base)"/>
  <rect x="300" y="-100" width="1400" height="1100" fill="url(#la-right)"/>
  <rect x="200" y="-420" width="1500" height="1100" fill="url(#la-lift)"/>
  <g mask="url(#la-fade-mask)"><circle cx="638" cy="-107" r="344" fill="url(#la-c2)" mask="url(#la-band)"/></g>
  <g mask="url(#la-fade-a-mask)"><circle cx="494" cy="-133" r="293" fill="url(#la-c0)"/></g>
  <g mask="url(#la-fade-mask)"><g mask="url(#la-crescent)">
    <circle cx="607" cy="-19" r="258" fill="url(#la-c1)"/>
    <circle cx="494" cy="-133" r="340" fill="url(#la-edge0)"/>
  </g></g>
  <g mask="url(#la-wave-mask)">
    <path d="M-1300 842 C-600 842 -150 838 0 827 C14 821 28 813 50 810.5 C68 809 82 811 95 816 C150 815 230 811 320 809 C430 807 560 811 690 806 C740 803 765 800 790 795 C860 786 915 752 995 716 C1062 686 1132 668 1222 660 L1700 655 L1700 1700 L-1300 1700 Z" fill="url(#la-wave)"/>
    <path d="M-1300 890 C-600 890 -150 876 0 862 C40 856 80 852 140 852 C230 851 320 853 420 857 C560 862 690 856 790 846 C860 850 915 832 995 814 C1062 796 1132 786 1222 782 L1700 778 L1700 1700 L-1300 1700 Z" fill="#023238" filter="url(#la-blur18)"/>
  </g>
  <ellipse cx="570" cy="843" rx="425" ry="22" fill="url(#la-shadow)"/>
  <ellipse cx="1000" cy="712" rx="85" ry="55" fill="url(#la-halo)"/>
</svg>`;

// ---------------------------------------------------------------- laptop body (lid rim, bezel, hinge, deck, keyboard)
const LAPTOP_SVG = `
<svg class="la-laptop" viewBox="0 0 995 941" width="995" height="941" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="lp-rim" x1="380" y1="330" x2="980" y2="780" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#B9C2CC"/><stop offset=".35" stop-color="#F4F6F9"/><stop offset=".7" stop-color="#E3E7EE"/><stop offset="1" stop-color="#9AA3B2"/>
    </linearGradient>
    <linearGradient id="lp-deck" x1="207" y1="790" x2="946" y2="820" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#F6F7F9"/><stop offset=".18" stop-color="#E9EBF0"/><stop offset=".4" stop-color="#A4ACC1"/><stop offset=".7" stop-color="#B0B8CC"/><stop offset="1" stop-color="#A6AEC3"/>
    </linearGradient>
    <linearGradient id="lp-front" x1="0" y1="806" x2="0" y2="842" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#DADDE7"/><stop offset=".55" stop-color="#CDD1DD"/><stop offset=".78" stop-color="#8E95A9"/><stop offset="1" stop-color="#1E2738"/>
    </linearGradient>
    <linearGradient id="lp-side" x1="0" y1="788" x2="0" y2="840" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#C9CEDA"/><stop offset=".3" stop-color="#A2AAB8"/><stop offset="1" stop-color="#5C6779"/>
    </linearGradient>
    <linearGradient id="lp-keys" x1="350" y1="0" x2="880" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#151A2A"/><stop offset="1" stop-color="#0A0F1E"/>
    </linearGradient>
    <linearGradient id="lp-notch" x1="0" y1="813" x2="0" y2="823" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C9CDD8"/>
    </linearGradient>
    <pattern id="lp-keycaps" x="0" y="0" width="13" height="6" patternUnits="userSpaceOnUse" patternTransform="matrix(1 0.021 -0.35 1 0 0)">
      <rect x="1" y="0.8" width="10.6" height="4.3" rx="1" fill="#1D2335"/>
    </pattern>
  </defs>
  <!-- lid: silver rim, then the black bezel -->
  <path d="M435 380.5 L963 317 Q980.5 315 980.3 331 L957.5 781 Q957.2 785 953 785 L377 777 Q372.6 777 373 772.6 L417 397 Q419 382.5 435 380.5 Z" fill="url(#lp-rim)"/>
  <path d="M966 318.2 Q978.4 317.6 978.2 331 L955.6 780" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-opacity=".9"/>
  <path d="M436.5 383.4 L962 320.2 Q975.6 318.6 975.4 332 L952.6 782.6 L377.4 774.6 L420.2 398 Q422 385.2 436.5 383.4 Z" fill="#050506"/>
  <path d="M436.5 383.4 L962 320.2 Q975.6 318.6 975.4 332" fill="none" stroke="#FFFFFF" stroke-opacity=".85" stroke-width="1.4"/>
  <!-- deck: silhouette, top surface, front face, right side with ports -->
  <path d="M207 806 L376 776 L946 788 L945.5 794 L915 807 L885 816 L870 820 L840 831 L800 841.5 L700 840.5 L600 837.5 L500 834.5 L420 832.5 L360 831 L300 828.5 L230 828.5 L209 826 Q205.5 824 205.6 818 Z" fill="url(#lp-front)"/>
  <path d="M207 806 L376 776 L946 788 L915 793 L885 801 L870 805 L840 812.5 L815 819.8 L800 820.5 L700 819.5 L600 818 L420 813 L300 811 L210 809.2 Q206 808.6 207 806 Z" fill="url(#lp-deck)"/>
  <path d="M946 788 L915 793 L885 801 L870 805 L840 812.5 L815 819.8 L800 841.5 L840 831 L870 820 L885 816 L915 807 L945.5 794 Z" fill="url(#lp-side)"/>
  <path d="M840 812.5 L870 805 L885 801 L915 793 L946 788" fill="none" stroke="#FAFBFD" stroke-width="1.6"/>
  <path d="M210 808.8 L300 810.6 L420 812.6 L600 817.6 L700 819.1 L800 820.1 L815 819.6 L840 812.5" fill="none" stroke="#EEF0F5" stroke-width="1.2"/>
  <g fill="#05070B">
    <path d="M899 803 L911 799.6 Q913 799.2 913 801 L913 804.3 L900.6 807.8 Q898.8 808.2 898.9 806.4 Z"/>
    <path d="M916 798.4 L926 795.6 Q927.6 795.2 927.6 796.8 L927.6 800 L917.4 802.8 Q915.9 803.2 915.9 801.6 Z"/>
    <path d="M930.6 794.3 L938.4 792.1 Q939.8 791.8 939.8 793.2 L939.8 796.1 L931.8 798.3 Q930.5 798.6 930.5 797.2 Z"/>
  </g>
  <!-- keyboard well and keycaps -->
  <path d="M358 779.4 L876 788.6 L846 806.2 L350 796.4 Z" fill="url(#lp-keys)"/>
  <path d="M358 779.4 L876 788.6 L846 806.2 L350 796.4 Z" fill="url(#lp-keycaps)" opacity=".9"/>
  <!-- hinge highlight -->
  <path d="M376 776.2 L946 788.2" stroke="#E9EAF0" stroke-width="2.6"/>
  <path d="M378 779 L944 790.6" stroke="#5B5D6E" stroke-width="1"/>
  <!-- thumb notch on the front lip -->
  <path d="M423 814.2 Q423 813 425 813 L527 815.4 Q529.4 815.5 529.4 817.6 L529.2 820.8 Q529 823 526.6 822.9 L425.4 820.6 Q423 820.5 423 818.4 Z" fill="url(#lp-notch)"/>
</svg>`;

// ---------------------------------------------------------------- avatars (cartoon portraits for the decorative screen)
function face({ skin = "#E0A57E", hair = "#1F1A17", shirt = "#2563EB", bg = "#E8EDF5", beard = false, long = false }) {
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="fc"><circle cx="32" cy="32" r="32"/></clipPath></defs><g clip-path="url(#fc)">
    <rect width="64" height="64" fill="${bg}"/>
    ${long ? `<path d="M14 30c0-14 8-22 18-22s18 8 18 22v30H14z" fill="${hair}"/>` : ""}
    <path d="M10 64c2-13 11-18 22-18s20 5 22 18z" fill="${shirt}"/>
    <path d="M26 40h12v9c-2 3-10 3-12 0z" fill="${skin}" opacity=".92"/>
    <ellipse cx="32" cy="29" rx="11.5" ry="13.5" fill="${skin}"/>
    ${beard ? `<path d="M20.8 30c0 9 5 14 11.2 14s11.2-5 11.2-14c-2 4-5 5-11.2 5s-9.2-1-11.2-5z" fill="${hair}"/>` : ""}
    <path d="${long ? "M20 30c-1-11 4-18 12-18s13 7 12 18c-3-6-7-9-12-9s-9 3-12 9z" : "M20.5 26c0-9 5-14 11.5-14s11.5 5 11.5 14c-2-4-6-6-11.5-6s-9.5 2-11.5 6z"}" fill="${hair}"/>
    <circle cx="27.6" cy="29" r="1.3" fill="#1B1B1F"/><circle cx="36.4" cy="29" r="1.3" fill="#1B1B1F"/>
    <path d="M28.5 35.4c2 1.6 5 1.6 7 0" stroke="#7A3E2B" stroke-width="1.3" fill="none" stroke-linecap="round"/>
  </g></svg>`;
}

// ---------------------------------------------------------------- the flat 1240×800 dashboard on the laptop screen
function ScreenDashboard() {
  const i = (name, size, cls = "") => { const el = ico(name, size); if (cls) el.classList.add(cls); return el; };
  const at = (x, y, w, hh, cls, kids, extra = "") => h("div", { class: ["sd-abs", ...[].concat(cls)], style: `left:${x}px;top:${y}px;${w != null ? `width:${w}px;` : ""}${hh != null ? `height:${hh}px;` : ""}${extra}` }, kids);
  const text = (x, baseline, size, cls, str, extra = "") => h("div", { class: ["sd-text", ...[].concat(cls)], style: `left:${x}px;top:${baseline - size * 0.863}px;font-size:${size}px;${extra}` }, str);
  const kpi = (x, y, w, hh, iconEl, iconBg, ix, iy, value, vx, vb, label, lx, lb, lsize = 18.5, color = "#16A34A") => [
    at(x, y, w, hh, "sd-kpi"),
    at(ix - 6, iy - 6, 62, 58, "sd-kpi-glow", null, `background:${iconBg}`),
    at(ix, iy, 50, 46, "sd-kpi-icon", iconEl, `color:${color}`),
    text(vx, vb, 34, "sd-kpi-value", value),
    text(lx, lb, lsize, "sd-kpi-label", label),
  ];
  const course = (x, y, w, hh, imgH, scene, chip, chipX, chipY, chipW, chipCls, title, tb, lessons, lsb, barX, barY, barW, pct, pctX, pctB) => [
    at(x, y, w, hh, "sd-course"),
    at(x, y, w, imgH, "sd-course-img", null, ""),
    at(chipX, chipY, chipW, 37, ["sd-chip", chipCls], chip),
    text(x + 13, tb, 23, "sd-course-title", title),
    text(x + 13, lsb, 20, "sd-course-sub", lessons),
    at(barX, barY, barW, 10, "sd-bar", h("i", { style: `width:${pct}%` })),
    text(pctX, pctB, 19.5, "sd-pct", `${pct}%`),
  ].map((el, idx) => { if (idx === 1) el.innerHTML = coverArt({ icon: scene }); return el; });

  const menu = [["course-box", "Courses", 233], ["users", "People", 315], ["chats", "Community", 396], ["report", "Reports", 478], ["settings", "Settings", 555]];
  const faces = [
    { skin: "#C98E6B", hair: "#2A1C15", shirt: "#1E40AF", bg: "#DCE7F5", beard: true },
    { skin: "#E3AE8C", hair: "#3B2218", shirt: "#B91C1C", bg: "#F5E7DC", long: true },
    { skin: "#D9A07A", hair: "#1C1512", shirt: "#0F766E", bg: "#E5ECF3", long: true },
    { skin: "#C48A64", hair: "#16110E", shirt: "#334155", bg: "#E6EAF0" },
  ];
  const root = h("div", { class: "sd" }, [
    // chrome: dark top bar + sidebar
    h("div", { class: "sd-notch" }),
    h("div", { class: "sd-logo-mark", style: `background-image:url(${BRAND_IMAGES.logo})` }),
    text(120, 52, 34.5, "sd-logo-text", h("span", {}, ["WorkEasy", h("b", {}, "360"), " LMS"])),
    at(1034, 24, 38, 40, "sd-top-ico", [i("bell", 38), h("span", { class: "sd-dot" })]),
    at(1102, 25, 40, 40, "sd-top-ico", i("help", 40)),
    at(1168, 19, 58, 58, "sd-avatar", null, ""),
    at(11, 105, 271, 73, "sd-nav-on", [i("home", 40), h("span", {}, "Home")]),
    ...menu.map(([n, label, b]) => [at(40, b - 33, 42, 42, "sd-nav-ico", i(n, 40)), text(108, b, 27, "sd-nav-text", label)]).flat(),
    // main panel
    at(300, 74, 970, 740, "sd-main"),
    text(333, 134, 41, "sd-hello", "Good Evening, Manoj! 👋"),
    text(333, 166, 21.5, "sd-sub", "Your LMS overview at a glance."),
    ...kpi(328, 193, 220, 105, i("cap", 48), "radial-gradient(circle,#D7FBE3 0,#ECFDF3 55%,rgba(236,253,243,0) 72%)", 346, 216, "24", 422, 240, "Total Courses", 421, 272),
    ...kpi(570, 198, 212, 100, i("users", 46), "radial-gradient(circle,#DCE9FF 0,#EEF4FF 55%,rgba(238,244,255,0) 72%)", 588, 222, "1,428", 652, 248, "Active Learners", 651, 277, 18, "#2563EB"),
    ...kpi(803, 202, 195, 101, i("book-open", 46), "radial-gradient(circle,#EFE2FF 0,#F7F0FF 55%,rgba(247,240,255,0) 72%)", 820, 225, "186", 886, 252, "Enrolments", 885, 281, 18.5, "#9333EA"),
    ...kpi(1016, 206, 206, 101, h("span", { class: "sd-trophy", html: TROPHY }), "radial-gradient(circle,#FFF0D6 0,#FFF7EA 55%,rgba(255,247,234,0) 72%)", 1030, 229, "92%", 1098, 256, "Avg. Completion", 1091, 286, 17.5),
    at(322, 322, 900, 312, "sd-panel"),
    text(341, 362, 26.5, "sd-h2", "My Courses"),
    text(1108, 378, 21, "sd-viewall", h("span", {}, ["View All ", "→"])),
    ...course(337, 388, 283, 234, 117, "chart", "Published", 495, 400, 115, "is-pub", "Digital Marketing", 540, "12 Lessons", 569, 349, 590, 201, 80, 562, 606),
    ...course(648, 395, 272, 233, 117, "layers", "Published", 797, 409, 111, "is-pub", "CRM for Business", 546, "10 Lessons", 575, 660, 598, 192, 65, 865, 612),
    ...course(945, 400, 267, 232, 120, "zap", "Draft", 1105, 416, 95, "is-draft", "AI Tools for SMBs", 552, "8 Lessons", 580, 959, 604, 194, 0, 1168, 616),
    // pending + community
    at(322, 648, 473, 134, "sd-panel"),
    at(342, 657, 30, 34, "sd-ico-blue", i("file-text", 32)),
    text(388, 682, 24, "sd-h3", "Pending for Review"),
    at(343, 703, 437, 37, "sd-row"),
    at(360, 711, 22, 22, "sd-row-ico", i("file-text", 22)),
    text(395, 728, 19, "sd-row-text", "Course: Sales Automation"),
    at(724, 708, 53, 30, "sd-badge", "3"),
    at(343, 742, 437, 36, "sd-row"),
    at(360, 749, 22, 22, "sd-row-ico", i("clipboard", 22)),
    text(395, 765, 19, "sd-row-text", "Assignment: Module 3"),
    at(724, 745, 53, 30, "sd-badge", "12"),
    at(818, 655, 404, 127, "sd-panel"),
    at(832, 664, 38, 34, "sd-ico-green", i("users", 34)),
    text(880, 690, 24, "sd-h3", "Community"),
    text(1122, 690, 19, "sd-viewall", h("span", {}, ["View All ", "→"])),
    ...[0, 1, 2].map((n) => at(846 + n * 29, 720, 42, 42, "sd-face")),
    at(935, 722, 55, 38, "sd-more", "+124"),
    at(1006, 712, 202, 53, "sd-stat", [h("span", {}, "Active Discussions"), h("b", {}, "26")]),
  ]);
  root.querySelector(".sd-avatar").innerHTML = face(faces[3]);
  root.querySelectorAll(".sd-face").forEach((el, n) => (el.innerHTML = face(faces[n])));
  return root;
}

const TROPHY = `<svg viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="tr-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC24A"/><stop offset="1" stop-color="#F08A00"/></linearGradient></defs>
  <path d="M13 6h22v12a11 11 0 0 1-22 0z" fill="url(#tr-g)"/><path d="M13 10H6v3a8 8 0 0 0 8 8M35 10h7v3a8 8 0 0 1-8 8" fill="none" stroke="#F59E0B" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M21 29h6v6h-6z" fill="#F59E0B"/><path d="M15 36h18l1.5 6h-21z" fill="url(#tr-g)"/></svg>`;

// Feature tile icons, drawn in the tile's own 80 × 75 box as in the design: white strokes, deep-green fills.
const TILE_ICONS = {
  course: `<rect x="18" y="17.5" width="45" height="29.5" rx="4" fill="#0A5A0C" fill-opacity=".55"/><rect x="18" y="17.5" width="45" height="29.5" rx="4"/><path d="M35.6 25.6 47.4 32.2 35.6 38.8Z" fill="#fff" stroke-width="2"/><rect x="11.5" y="47.2" width="57" height="8.4" rx="4.2" fill="#0A5A0C" fill-opacity=".5"/>`,
  people: `<circle cx="40" cy="24.5" r="9.4" fill="#0A5A0C" fill-opacity=".45"/><path d="M26 52.4v-2.4c0-8.2 6.2-13.4 14-13.4s14 5.2 14 13.4v2.4Z" fill="#0A5A0C" fill-opacity=".45"/><path d="M18.3 33.4a5.9 5.9 0 1 1 7.1-8.9"/><path d="M12.4 52.4v-2.6c0-5.6 3.6-9.4 8.4-10.1"/><path d="M61.7 33.4a5.9 5.9 0 1 0-7.1-8.9"/><path d="M67.6 52.4v-2.6c0-5.6-3.6-9.4-8.4-10.1"/>`,
  chats: `<path d="M55.5 31.4h4.2a5.8 5.8 0 0 1 5.8 5.8v8.4a5.8 5.8 0 0 1-5.8 5.8h-1.4v5.6l-6.3-5.6H42.1a5.8 5.8 0 0 1-5.8-5.8v-4.6"/><path d="M21.6 12.4h28.1a5.8 5.8 0 0 1 5.8 5.8v16.8a5.8 5.8 0 0 1-5.8 5.8H30.4l-8.2 6.4v-6.4h-.6a5.8 5.8 0 0 1-5.8-5.8V18.2a5.8 5.8 0 0 1 5.8-5.8Z" fill="#0A5A0C" fill-opacity=".5"/><g fill="#fff" stroke="none"><circle cx="26.8" cy="26.4" r="2.7"/><circle cx="35.4" cy="26.4" r="2.7"/><circle cx="44" cy="26.4" r="2.7"/></g>`,
  certificate: `<path d="M39.6 49.4H22.2a4.2 4.2 0 0 1-4.2-4.2V11.3a4.2 4.2 0 0 1 4.2-4.2h35.3a4.2 4.2 0 0 1 4.2 4.2v20.8" fill="#0A5A0C" fill-opacity=".45"/><path d="M26.8 18.3h27.4M26.8 25.8h17.6M26.8 33.3h10"/><circle cx="48.6" cy="38.6" r="8.4" fill="#0A5A0C" fill-opacity=".45"/><path d="M43.7 45.6l-1.9 10.2 4.4-2.1 3.2 3.2M53.4 45.6l1.9 10.2-4.4-2.1"/>`,
};
const tileIcon = (name) => `<svg viewBox="0 0 80 75" width="80" height="75" fill="none" stroke="#fff" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TILE_ICONS[name]}</svg>`;

// ---------------------------------------------------------------- the whole left panel
const FEATURES = [
  { y: 412, icon: "course", title: ["Course Management"], text: ["Create and publish lessons,", "quizzes and assignments."], ty: [431.3], dy: [457.2, 479.2], tx: 149, dx: 150 },
  { y: 508, icon: "people", title: ["Learners & Instructors"], text: ["Enroll learners and", "track progress."], ty: [527.3], dy: [553.4, 575.4], tx: 149, dx: 151.5 },
  { y: 604, icon: "chats", title: ["Community &", "Discussions"], text: ["Ask questions and", "learn together."], ty: [614.4, 638.4], dy: [665.4, 687.4], tx: 153, dx: 154 },
  { y: 706, icon: "certificate", title: ["Certificates & Reports"], text: ["Recognize completion", "and measure results."], ty: [726.4], dy: [753.4, 775.4], tx: 151, dx: 153.4 },
];

export function LoginStory() {
  const line = (x, baseline, size, cls, content, ls = 0) => h("div", { class: ["ls-text", ...[].concat(cls)], style: `left:${x}px;top:${baseline - size * 0.863}px;font-size:${size}px;letter-spacing:${ls}em` }, content);
  const screen = h("div", { class: "la-screen", style: `transform:${SCREEN_MATRIX}` }, ScreenDashboard());
  return h("div", { class: "ls", "aria-hidden": "true" }, [
    h("div", { class: "ls-bgwrap", html: BG_SVG }),
    h("div", { class: "ls-logo" }, Lockup({ src: BRAND_IMAGES.logoWhite, markH: 46, textX: 63.3, textY: 3.1, textScale: 0.4386 })),
    h("div", { class: "ls-pill" }, [ico("cap", 60), h("span", {}, "LMS & Community")]),
    line(63, 227.6, 72.3, "ls-h1", "WorkEasy", -0.024), line(436, 227.6, 72, ["ls-h1", "ls-h1-b"], "LMS", -0.0455),
    ...[["Create", 68], ["Teach", 216], ["Learn", 353], ["Grow", 487]].map(([w, x]) => line(x, 270.8, 32, "ls-tag", w, -0.006)),
    ...[193.5, 329, 464].map((x) => h("i", { class: "ls-dot", style: `left:${x - 4}px;top:258px` })),
    line(69, 310.2, 25.3, "ls-lead", "Simple Learning & Community Platform for  Your Business", 0.011),
    line(70, 347.3, 20.2, "ls-body", "Create courses, enroll learners, engage communities,", -0.0135),
    line(70.6, 373.3, 19.3, "ls-body", "track progress and issue certificates.", -0.015),
    ...FEATURES.flatMap((f) => [
      h("div", { class: "ls-tile", style: `top:${f.y}px`, html: tileIcon(f.icon) }),
      ...f.title.map((t, n) => line(f.tx, f.ty[n], 21, "ls-ftitle", t, -0.004)),
      ...f.text.map((t, n) => line(f.dx, f.dy[n], 17.4, "ls-fbody", t, -0.02)),
    ]),
    // laptop: body behind, screen projected into the lid
    h("div", { class: "la-wrap" }, [h("div", { class: "la-body", html: LAPTOP_SVG }), screen]),
    h("div", { class: "ls-banner" }, [
      ico("users", 40),
      h("p", {}, [h("span", { class: "ls-ban1" }, [h("strong", {}, "One Login for Everyone – "), "Academy Admin, Instructor and Learner use the same ", h("strong", {}, "WorkEasy360 account.")]), h("br"), h("span", { class: "ls-ban2" }, "After signing in, you will get your role-based view and access automatically.")]),
    ]),
  ]);
}
