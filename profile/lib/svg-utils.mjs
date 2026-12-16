import crypto from "node:crypto";

export function escXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function shortHash(input) {
  return crypto.createHash("sha1").update(String(input)).digest("hex").slice(0, 7);
}

export function wrapText(text, maxChars, maxLines = 3) {
  const words = String(text || "").trim().split(/\s+/);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > maxChars - 3 ? `${last.slice(0, maxChars - 3)}...` : `${last}...`;
  }
  return lines;
}

export function formatShortDate(iso) {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  });
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString("en-US");
}

/**
 * Wrap SVG content with embedded base64 font CSS, animations CSS, and prefers-reduced-motion rule.
 * No <script>, no :hover, no external files.
 */
export function buildSvgDocument({ width, height, title, fontCss, animCss, palette, body }) {
  const reducedMotionCss = `@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none !important;transition:none !important;}}`;
  const baseTextCss = `text{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;}`;
  const css = `${fontCss}${baseTextCss}${animCss}${reducedMotionCss}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">`,
    `<title>${escXml(title)}</title>`,
    `<style>${css}</style>`,
    `<rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="12" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>`,
    body,
    `</svg>`
  ].join("");
}

/**
 * Render a small "Sample data" badge in top-right corner when data.isSample is true.
 */
export function sampleBadge(isSample, cardWidth, palette) {
  if (!isSample) return "";
  const w = 96;
  const h = 22;
  const x = cardWidth - w - 20;
  const y = 16;
  return [
    `<g aria-label="Sample data">`,
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>`,
    `<rect x="${x + 8}" y="${y + 7}" width="8" height="8" rx="2" fill="${palette.squares[3]}"/>`,
    `<text x="${x + 21}" y="${y + 14.5}" font-size="10.5" font-weight="700" fill="${palette.secondary}">Sample data</text>`,
    `</g>`
  ].join("");
}
