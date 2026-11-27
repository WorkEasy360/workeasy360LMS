// Charts for the Home screens: a percentage area chart and a donut. Inline SVG, labelled for screen readers.
import { h } from "../lib/dom.js";

const NS = "http://www.w3.org/2000/svg";
const s = (tag, attrs = {}, text) => { const el = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => v != null && el.setAttribute(k, v)); if (text != null) el.textContent = text; return el; };
let seq = 0;

/** points: [{t, value (0-100 or null), future}] — gaps where value is null, nothing drawn for future days. */
export function PercentArea(points, { height = 300, ariaLabel = "Completion trend", ticks = 7 } = {}) {
  const W = 560, pad = { t: 14, b: 34, l: 52, r: 18 };
  const id = `pa${++seq}`;
  const n = Math.max(1, points.length - 1);
  const x = (i) => pad.l + (i / n) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (height - pad.t - pad.b) * (1 - v / 100);
  const root = s("svg", { viewBox: `0 0 ${W} ${height}`, width: "100%", role: "img", style: "display:block;height:auto" });
  const defs = s("defs");
  const grad = s("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(s("stop", { offset: "0", "stop-color": "#22C55E", "stop-opacity": ".28" }), s("stop", { offset: "1", "stop-color": "#22C55E", "stop-opacity": "0" }));
  defs.append(grad); root.append(defs);
  [0, 20, 40, 60, 80, 100].forEach((v) => {
    root.append(s("line", { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), stroke: "#E6EBF1" }));
    root.append(s("text", { x: pad.l - 10, y: y(v) + 4, "text-anchor": "end", "font-size": 15, fill: "#1F2A3C" }, `${v}%`));
  });
  root.append(s("line", { x1: pad.l, x2: pad.l, y1: pad.t, y2: height - pad.b, stroke: "#CBD5E1" }));
  // contiguous runs of known values
  const runs = [];
  let cur = [];
  points.forEach((p, i) => { if (p.value != null && !p.future) cur.push([i, p.value]); else if (cur.length) { runs.push(cur); cur = []; } });
  if (cur.length) runs.push(cur);
  runs.forEach((run) => {
    const line = run.map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    root.append(s("path", { d: `${line} L${x(run.at(-1)[0]).toFixed(1)},${y(0)} L${x(run[0][0]).toFixed(1)},${y(0)} Z`, fill: `url(#${id})` }));
    root.append(s("path", { d: line, fill: "none", stroke: "#16A34A", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round", class: "chart-line" }));
  });
  const every = Math.max(1, Math.round(points.length / (ticks - 1)));
  points.forEach((p, i) => {
    const label = i % every === 0 || i === points.length - 1;
    if (p.value != null && !p.future && (label || points.length <= 12)) {
      const dot = s("circle", { cx: x(i), cy: y(p.value), r: 5.5, fill: "#16A34A", stroke: "#fff", "stroke-width": 2 });
      dot.append(s("title", {}, `${fmtDay(p.t)}: ${p.value}%`));
      root.append(dot);
    }
    const last = i === points.length - 1;
    if ((i % every === 0 && (i === 0 || points.length - 1 - i >= every)) || last) root.append(s("text", { x: x(i), y: height - 8, "text-anchor": i === points.length - 1 ? "end" : i === 0 ? "start" : "middle", "font-size": 15, fill: "#1F2A3C" }, fmtDay(p.t)));
  });
  const known = points.filter((p) => p.value != null && !p.future);
  root.setAttribute("aria-label", known.length ? `${ariaLabel}: ${known.map((p) => `${fmtDay(p.t)} ${p.value}%`).join(", ")}` : `${ariaLabel}: no enrolments in this period`);
  return h("div", { class: "area-chart" }, [root, !known.length && h("p", { class: "chart-empty small muted" }, "No enrolments in this period yet.")]);
}
const fmtDay = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** parts: [{label, value, color}] with a centre label. */
export function Donut(parts, { size = 176, stroke = 30, center, centerSub } = {}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const root = s("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: "img", "aria-label": parts.map((p) => `${p.label} ${p.value}`).join(", ") });
  root.append(s("circle", { cx: size / 2, cy: size / 2, r, fill: "none", stroke: "#EEF2F6", "stroke-width": stroke }));
  let off = 0;
  if (total) parts.forEach((p) => {
    if (!p.value) return;
    const len = (p.value / total) * c;
    root.append(s("circle", { cx: size / 2, cy: size / 2, r, fill: "none", stroke: p.color, "stroke-width": stroke, "stroke-dasharray": `${len} ${c - len}`, "stroke-dashoffset": -off, transform: `rotate(-90 ${size / 2} ${size / 2})` }));
    off += len;
  });
  return h("div", { class: "donut", style: `width:${size}px;height:${size}px` }, [root, h("div", { class: "donut-center" }, [h("strong", {}, center ?? String(total)), centerSub && h("span", {}, centerSub)])]);
}
