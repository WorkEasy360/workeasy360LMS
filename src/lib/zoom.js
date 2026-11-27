// Desktop fit. The signed-in screens are designed 1672 px wide (the product mockups). On a desktop window the whole app
// frame is scaled with CSS zoom so that design width fits the window, and pages scroll vertically like any web page.
// Two limits keep it readable on laptop screens (e.g. 1920 × 1080 at 150 % display scaling = a 1280 px wide window):
//  - text is never shrunk below READABLE_ZOOM; fitting the whole design height into a short window made it unreadable;
//  - the frame never gets narrower than MIN_FRAME_W, the narrowest width the desktop layout fits without overflowing.
// Phones and small tablets keep the ordinary responsive layout (no zoom).
// While the app is scaled, `body.ui-scaled` is set: layout rules written for narrow windows must not apply then.
const DESIGN_W = 1672;
const MIN_FRAME_W = 1560;   // the desktop top bar needs this much room
const READABLE_ZOOM = 0.82; // below this, body text drops under ~12 px
const MAX_ZOOM = 1.25;
const MIN_DESKTOP_W = 1101; // narrower windows use the responsive layout

let zoom = 1;
/** The current zoom of the app frame (1 when not scaled). Positions measured with getBoundingClientRect are in screen
 *  pixels; divide by this before using them as CSS lengths inside the frame. */
export const getZoom = () => zoom;

export function applyZoom(frame) {
  if (!frame) return;
  const W = document.documentElement.clientWidth, H = window.innerHeight;
  const scaled = W >= MIN_DESKTOP_W;
  document.body.classList.toggle("ui-scaled", scaled);
  if (!scaled) {
    zoom = 1;
    frame.style.zoom = frame.style.width = frame.style.height = "";
    return;
  }
  zoom = Math.min(MAX_ZOOM, W / MIN_FRAME_W, Math.max(W / DESIGN_W, READABLE_ZOOM));
  frame.style.zoom = String(zoom);
  // The frame's own size is zoomed too, so it is given in design pixels: it then covers the window exactly.
  frame.style.width = `${W / zoom}px`;
  frame.style.height = `${H / zoom}px`;
}
