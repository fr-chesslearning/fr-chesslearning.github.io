// Jeu de pièces vectoriel original (SVG), encodé en data-URL
const BASE = '<path d="M10.5 39.5h24a1.5 1.5 0 0 0 1.5-1.5v-1.5a2.5 2.5 0 0 0-2.5-2.5h-22A2.5 2.5 0 0 0 9 36.5V38a1.5 1.5 0 0 0 1.5 1.5z"/>';

const SHAPES = {
  p: `<circle cx="22.5" cy="12.5" r="5.2"/>
      <path d="M17 21.5c0-1.6 2.4-2.8 5.5-2.8s5.5 1.2 5.5 2.8c0 .9-.8 1.6-2 2 1.8 3.4 3.8 6.6 5.3 10.5H13.7c1.5-3.9 3.5-7.1 5.3-10.5-1.2-.4-2-1.1-2-2z"/>${BASE}`,
  r: `<path d="M12 10h4.5v3.2h3.5V10h5v3.2h3.5V10H33v7.5l-3.2 2.7 1.2 12.8H14l1.2-12.8-3.2-2.7z"/>
      <path class="d" d="M15.5 20.3h14M15 32h15" fill="none"/>${BASE}`,
  n: `<path d="M13 34c0-6.5 3-10 7.2-13.2 1.3-1-.1-2.6-1.6-1.6-2.2 1.5-3.4 2.6-5.6 2.2-2.1-.4-3-2.3-2.4-4.1 1-3.2 4-6.4 7.3-8.4l.6-3.4 2.4 2.6c7.8.4 13.2 7.3 13.2 17.4V34z"/>
      <circle class="e" cx="17.6" cy="13.6" r="1.3"/>
      <path class="d" d="M11.4 18.6c.8.2 1.6 0 2.2-.4" fill="none"/>${BASE}`,
  b: `<circle cx="22.5" cy="8.6" r="2.6"/>
      <path d="M22.5 11.2c-5.4 4.6-8.3 9.3-8.3 13.6 0 3.3 1.9 5.6 4.3 6.6l-1.6 2.6h11.2l-1.6-2.6c2.4-1 4.3-3.3 4.3-6.6 0-4.3-2.9-9-8.3-13.6z"/>
      <path class="d" d="M24.6 17.3l-4.3 5.8M17.5 30.5h10" fill="none"/>${BASE}`,
  q: `<circle cx="8.6" cy="13.5" r="2.4"/><circle cx="15.6" cy="9.8" r="2.4"/><circle cx="22.5" cy="8.3" r="2.4"/><circle cx="29.4" cy="9.8" r="2.4"/><circle cx="36.4" cy="13.5" r="2.4"/>
      <path d="M9.4 15.8l4.3 17.2h17.6l4.3-17.2-6.4 8.4-.6-11.6-5.3 10.7-.8-.1-.8.1-5.3-10.7-.6 11.6z"/>
      <path class="d" d="M14.3 29h16.4" fill="none"/>${BASE}`,
  k: `<path d="M21.2 4.5h2.6v2.6h2.6v2.6h-2.6v3.8h-2.6V9.7h-2.6V7.1h2.6z"/>
      <path d="M22.5 15c-1.5-2.4-3.5-3.4-5.6-3.4-4.6 0-7.6 4.2-6 9.2 1.4 4.3 3.6 7.6 3.7 12.2h15.8c.1-4.6 2.3-7.9 3.7-12.2 1.6-5-1.4-9.2-6-9.2-2.1 0-4.1 1-5.6 3.4z"/>
      <path class="d" d="M22.5 15.5v9.5M14.6 28.8h15.8" fill="none"/>${BASE}`,
};

const cache = {};
export function pieceUrl(color, type) {
  const key = color + type;
  if (cache[key]) return cache[key];
  const white = color === 'w';
  const fill = white ? '#fbf7ef' : '#2c2a29';
  const stroke = white ? '#2a2623' : '#0f0e0d';
  const detail = white ? '#2a2623' : '#e9e2d4';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">
    <style>path,circle{fill:${fill};stroke:${stroke};stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round}.d{stroke:${detail};stroke-width:1.3}.e{fill:${detail};stroke:none}</style>
    ${SHAPES[type]}</svg>`;
  cache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return cache[key];
}
