// Course pictures. A course without an uploaded cover shows one of six photos (from the product design), picked by the
// course's cover icon: laptop & growth chart, AI chip, laptop & dashboard, growth chart, team summit and handshake.
// An uploaded cover image (cover.image) always wins — see Cover() in Domain.js.
const BASE = "/src/assets/covers/";

const SCENE_BY_ICON = {
  target: "deskChart", chart: "deskChart", compass: "deskChart",
  layers: "deskCrm", book: "deskCrm", cap: "deskCrm",
  zap: "aiChip", bulb: "aiChip", sparkles: "aiChip",
  rocket: "growth", flag: "summit", users: "summit",
  message: "partners", shield: "partners",
};
const PHOTO = { deskChart: "digital-marketing", aiChip: "ai-tools", deskCrm: "crm", growth: "sales-growth", summit: "leadership", partners: "business-growth" };

export const sceneFor = (cover = {}) => SCENE_BY_ICON[cover.icon] || "deskChart";
export const coverPhoto = (cover = {}) => `${BASE}${PHOTO[sceneFor(cover)]}.webp`;

/** Markup for a course's picture (decorative; the card or link around it names the course). */
export function coverArt(cover = {}) {
  return `<img class="cover-art" src="${coverPhoto(cover)}" alt="" decoding="async" draggable="false">`;
}
