import * as simpleIcons from "simple-icons";

const iconBySlug = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === "object" && typeof value.slug === "string" && typeof value.path === "string") {
    iconBySlug.set(value.slug.toLowerCase(), value);
  }
}

const SLUG_ALIASES = {
  js: "javascript",
  ts: "typescript",
  nextjs: "nextdotjs",
  "next.js": "nextdotjs",
  tailwind: "tailwindcss",
  "tailwind css": "tailwindcss",
  postgres: "postgresql",
  k8s: "kubernetes",
  tf: "tensorflow",
  x: "x"
};

const LINE_ICONS = {
  linkedin: `<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 11v5"/><path d="M8 8v.01"/><path d="M12 16v-5"/><path d="M16 16v-3a2 2 0 0 0-4 0"/>`,
  mail: `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>`,
  pin: `<path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>`,
  repo: `<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>`,
  external: `<path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>`,
  fallback: `<polyline points="8 9 4 12 8 15"/><polyline points="16 9 20 12 16 15"/><line x1="13.5" y1="6" x2="10.5" y2="18"/>`
};

/**
 * Render an icon centered at (x, y) with bounding size `size`.
 * Uses simple-icons filled SVG path when available, otherwise a crisp 24x24 line icon.
 */
export function getIconMarkup(slug, x, y, size, color) {
  const raw = String(slug || "").toLowerCase().trim();
  const key = SLUG_ALIASES[raw] || raw;
  const scale = (size / 24).toFixed(4);
  const tx = (x - size / 2).toFixed(2);
  const ty = (y - size / 2).toFixed(2);

  const si = iconBySlug.get(key);
  if (si) {
    return `<g transform="translate(${tx},${ty}) scale(${scale})"><path d="${si.path}" fill="${color}"/></g>`;
  }

  const lineBody = LINE_ICONS[key] || LINE_ICONS.fallback;
  return `<g transform="translate(${tx},${ty}) scale(${scale})" fill="none" stroke="${color}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${lineBody}</g>`;
}
