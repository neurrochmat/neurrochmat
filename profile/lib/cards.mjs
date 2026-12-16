import { buildSubsetFontCss } from "./fonts.mjs";
import { getIconMarkup } from "./icons.mjs";
import { getMosaicPalette } from "./mosaic.mjs";
import { buildPixelNameGrid } from "./pixel-font.mjs";
import {
  buildSvgDocument,
  escXml,
  formatNumber,
  formatShortDate,
  sampleBadge,
  shortHash,
  wrapText
} from "./svg-utils.mjs";

function pillColor(palette, mode) {
  if (palette.pill) return palette.pill;
  return mode === "light" ? "#E7F4EB" : "#102016";
}

function accentColor(palette, mode) {
  return mode === "light" ? palette.squares[3] : palette.squares[4];
}

function contributionLevel(count, maxCount) {
  if (!count || count <= 0) return 0;
  if (maxCount <= 1) return 4;
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

function allocateHundredSquares(languages) {
  const valid = (languages || []).filter((l) => l.bytes > 0 || l.percent > 0);
  if (valid.length === 0) return [];

  const top = valid.slice(0, 5);
  const restBytes = valid.slice(5).reduce((s, l) => s + (l.bytes || 0), 0);
  const items = top.map((l) => ({ ...l }));
  if (restBytes > 0) {
    items.push({
      name: "Other",
      color: "#8E7774",
      bytes: restBytes,
      percent: 0
    });
  }

  const totalBytes = items.reduce((s, l) => s + (l.bytes || l.percent || 0), 0) || 1;
  const exact = items.map((l) => ((l.bytes || l.percent || 0) / totalBytes) * 100);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = 100 - floors.reduce((s, v) => s + v, 0);

  const order = exact
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floors[order[i % order.length].idx] += 1;
  }

  return items.map((item, idx) => ({
    name: item.name,
    color: item.color || "#E1141A",
    squares: floors[idx],
    percent: ((item.bytes || item.percent || 0) / totalBytes) * 100
  }));
}

/**
 * 1. Header card (1280x420)
 */
export async function renderHeaderCard(config, mosaicGrid, mode) {
  const width = 1280;
  const height = 420;
  const palette = config.colors[mode];
  const mosaicColors = getMosaicPalette(mode, config.colors);
  const accent = accentColor(palette, mode);
  const sheenColor = mode === "light" ? "#F4FFF7" : "#D6FFE3";

  const textUsed = `@${config.username} ${config.role} ${config.location} ${config.shortName}`;
  const fontCss = await buildSubsetFontCss(textUsed);

  // Left: 40x40 portrait mosaic at (44, 40), pitch 8.5px, size 7px
  const mPitch = 8.5;
  const mSize = 7;
  const mOffsetX = 44;
  const mOffsetY = 40;
  const mosaicEls = [];

  for (let y = 0; y < mosaicGrid.length; y++) {
    for (let x = 0; x < mosaicGrid[y].length; x++) {
      const shade = mosaicGrid[y][x];
      const fill = mosaicColors[shade];
      const cx = (mOffsetX + x * mPitch + mSize / 2).toFixed(2);
      const cy = (mOffsetY + y * mPitch + mSize / 2).toFixed(2);
      const wave = Math.floor((x + y) / 5); // 0..15
      const cls = shade === 0 ? `mw mw-${wave} m-bg` : `mw mw-${wave}`;
      mosaicEls.push(
        `<g transform="translate(${cx},${cy})"><rect class="${cls}" x="${(-mSize / 2).toFixed(2)}" y="${(-mSize / 2).toFixed(2)}" width="${mSize}" height="${mSize}" rx="2" fill="${fill}"/></g>`
      );
    }
  }

  // Right: 5x7 pixel font name on contribution-style grid scaled dynamically to fit right panel
  const nameGrid = buildPixelNameGrid(config.shortName, 44, 11);
  const nOffsetX = 432;
  const maxGridWidth = 802;
  const nPitch = Math.min(18, Math.floor((maxGridWidth / nameGrid.cols) * 10) / 10);
  const nSize = Number((nPitch * 0.78).toFixed(2));
  const nRx = nSize >= 12 ? 3 : 2;
  const gridHeight = (nameGrid.rows - 1) * nPitch + nSize;
  const nOffsetY = Number((48 + Math.max(0, (204 - gridHeight) / 2)).toFixed(2));
  const nameBgEls = [];
  const nameLitEls = [];
  const nameSheenEls = [];

  for (const cell of nameGrid.cells) {
    const cx = (nOffsetX + cell.col * nPitch + nSize / 2).toFixed(2);
    const cy = (nOffsetY + cell.row * nPitch + nSize / 2).toFixed(2);
    const half = (-nSize / 2).toFixed(2);
    const bgFill = palette.squares[cell.bgLevel];
    nameBgEls.push(
      `<rect x="${(nOffsetX + cell.col * nPitch).toFixed(2)}" y="${(nOffsetY + cell.row * nPitch).toFixed(2)}" width="${nSize}" height="${nSize}" rx="${nRx}" fill="${bgFill}"/>`
    );
    if (cell.isText) {
      nameLitEls.push(
        `<g transform="translate(${cx},${cy})"><rect class="np np-c${cell.col}" x="${half}" y="${half}" width="${nSize}" height="${nSize}" rx="${nRx}" fill="${accent}"/></g>`
      );
      nameSheenEls.push(
        `<g transform="translate(${cx},${cy})"><rect class="ns ns-c${cell.col}" x="${half}" y="${half}" width="${nSize}" height="${nSize}" rx="${nRx}" fill="${sheenColor}"/></g>`
      );
    }
  }

  // Wave classes for mosaic (16 waves, 0..15)
  const waveRules = Array.from({ length: 16 }, (_, i) => `.mw-${i}{animation-delay:${(i * 0.055).toFixed(3)}s;}`).join("");
  // Column classes for pixel name left-to-right build & sweep
  const colStep = Math.min(0.024, 1.15 / nameGrid.cols);
  const colRules = Array.from({ length: nameGrid.cols }, (_, c) => {
    const d = (c * colStep).toFixed(3);
    return `.np-c${c}{animation-delay:${d}s;}.ns-c${c}{animation-delay:${d}s;}`;
  }).join("");

  const animCss = [
    `@keyframes mPop{0%{opacity:0;transform:scale(0.25);}7%{opacity:1;transform:scale(1);}84%{opacity:1;transform:scale(1);}92%{opacity:0;transform:scale(0.25);}100%{opacity:0;transform:scale(0.25);}}`,
    `@keyframes nLit{0%,8%{opacity:0;transform:scale(0.3);}16%{opacity:1;transform:scale(1.08);}20%,84%{opacity:1;transform:scale(1);}92%,100%{opacity:0;transform:scale(0.3);}}`,
    `@keyframes nSweep{0%,22%{opacity:0;}28%{opacity:0.65;}36%,100%{opacity:0;}}`,
    `@keyframes hMeta{0%,14%{opacity:0;transform:translateY(6px);}24%,84%{opacity:1;transform:translateY(0);}92%,100%{opacity:0;transform:translateY(6px);}}`,
    `.mw{animation:mPop 12s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.m-bg{opacity:0.7;}`,
    `.np{animation:nLit 12s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.ns{opacity:0;animation:nSweep 12s ease-in-out infinite backwards;}`,
    `.hmeta{animation:hMeta 12s ease-out infinite backwards;}`,
    waveRules,
    colRules
  ].join("");

  const pinIcon = getIconMarkup("pin", 442, 362, 16, accent);

  const body = [
    `<rect x="34" y="30" width="360" height="360" rx="10" fill="${pillColor(palette, mode)}" stroke="${palette.border}" stroke-width="1"/>`,
    mosaicEls.join(""),
    `<g class="name-grid">${nameBgEls.join("")}${nameLitEls.join("")}${nameSheenEls.join("")}</g>`,
    `<g class="hmeta">`,
    `<rect x="432" y="284" width="10" height="10" rx="2.5" fill="${accent}"/>`,
    `<text x="450" y="294" font-size="14" font-weight="700" fill="${accent}">@${escXml(config.username)}</text>`,
    `<text x="432" y="328" font-size="19" font-weight="700" fill="${palette.text}">${escXml(config.role)}</text>`,
    pinIcon,
    `<text x="458" y="367" font-size="14.5" font-weight="400" fill="${palette.secondary}">${escXml(config.location)}</text>`,
    `</g>`
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: `${config.shortName} - ${config.role}`,
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 2. About card (1280x275) - git log --graph panel
 */
export async function renderAboutCard(config, mode) {
  const width = 1280;
  const height = 275;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);
  const commits = (config.about || []).slice(0, 4);

  const hashes = commits.map((c) => shortHash(`${c.message}|${c.date}`));
  const allText = [
    "$ git log --graph --oneline -n 4 (HEAD -> main)",
    ...commits.map((c, i) => `* ${hashes[i]} ${c.message} ${c.date}`)
  ].join(" ");
  const fontCss = await buildSubsetFontCss(allText);

  const lineX = 56;
  const startY = 92;
  const rowGap = 44;
  const endY = startY + Math.max(0, commits.length - 1) * rowGap;
  const lineLen = Math.max(10, endY - startY);

  const rowEls = commits.map((c, i) => {
    const y = startY + i * rowGap;
    const isHead = i === 0;
    const nodeFill = isHead ? accent : palette.squares[2];
    const hash = hashes[i];
    const headTag = isHead ? `(HEAD -&gt; main) ` : "";
    const msgX = isHead ? 286 : 158;

    return [
      `<g class="gl-row gl-r${i}">`,
      `<g transform="translate(${lineX},${y})"><rect class="gl-node" x="-6" y="-6" width="12" height="12" rx="3" fill="${nodeFill}" stroke="${palette.card}" stroke-width="2"/></g>`,
      `<text x="80" y="${y + 4.5}" font-size="14" font-weight="700" fill="${accent}">${escXml(hash)}</text>`,
      isHead ? `<text x="158" y="${y + 4.5}" font-size="13.5" font-weight="700" fill="${palette.squares[3]}">${headTag}</text>` : "",
      `<text x="${msgX}" y="${y + 4.5}" font-size="14.5" font-weight="${isHead ? "700" : "400"}" fill="${palette.text}">${escXml(c.message)}</text>`,
      `<text x="1236" y="${y + 4.5}" font-size="13" font-weight="400" text-anchor="end" fill="${palette.secondary}">${escXml(c.date)}</text>`,
      `</g>`
    ].join("");
  });

  const delayRules = commits.map((_, i) => `.gl-r${i}{animation-delay:${(0.18 + i * 0.24).toFixed(2)}s;}`).join("");

  const animCss = [
    `@keyframes glLine{0%{stroke-dashoffset:${lineLen};}14%,84%{stroke-dashoffset:0;}92%,100%{stroke-dashoffset:${lineLen};}}`,
    `@keyframes glRow{0%{opacity:0;transform:translateX(-8px);}10%,84%{opacity:1;transform:translateX(0);}92%,100%{opacity:0;transform:translateX(-8px);}}`,
    `.gl-line{stroke-dasharray:${lineLen};stroke-dashoffset:0;animation:glLine 12s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.gl-row{animation:glRow 12s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    delayRules
  ].join("");

  const body = [
    `<rect x="24" y="18" width="${width - 48}" height="38" rx="8" fill="${pillColor(palette, mode)}" stroke="${palette.border}" stroke-width="1"/>`,
    `<rect x="38" y="32" width="10" height="10" rx="2" fill="${palette.squares[1]}"/>`,
    `<rect x="54" y="32" width="10" height="10" rx="2" fill="${palette.squares[2]}"/>`,
    `<rect x="70" y="32" width="10" height="10" rx="2" fill="${accent}"/>`,
    `<text x="94" y="42" font-size="13" font-weight="700" fill="${palette.secondary}">$ git log --graph --oneline -n ${commits.length}</text>`,
    `<line class="gl-line" x1="${lineX}" y1="${startY}" x2="${lineX}" y2="${endY}" stroke="${palette.squares[2]}" stroke-width="3" stroke-linecap="round"/>`,
    rowEls.join("")
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: "About - git log",
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 3. Stack card (1280x336) - 8 square tiles per row flipping in one by one
 */
export async function renderStackCard(config, mode) {
  const width = 1280;
  const height = 336;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);
  const stack = (config.stack || []).slice(0, 16);

  const allText = `STACK ${stack.length} tools ${stack.map((s) => s.name).join(" ")}`;
  const fontCss = await buildSubsetFontCss(allText);

  const cols = 8;
  const tileSize = 114;
  const gapX = 34;
  const gapY = 18;
  const startX = 65;
  const startY = 74;

  const tileEls = stack.map((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (tileSize + gapX);
    const y = startY + row * (tileSize + gapY);
    const cx = (x + tileSize / 2).toFixed(2);
    const cy = (y + tileSize / 2).toFixed(2);
    const half = (-tileSize / 2).toFixed(2);
    const icon = getIconMarkup(item.icon, 0, -11, 36, accent);

    return [
      `<g transform="translate(${cx},${cy})">`,
      `<g class="st-tile st-${idx}">`,
      `<rect x="${half}" y="${half}" width="${tileSize}" height="${tileSize}" rx="10" fill="${pillColor(palette, mode)}" stroke="${palette.border}" stroke-width="1.2"/>`,
      `<rect x="-46" y="-46" width="6" height="6" rx="1.5" fill="${palette.squares[2]}"/>`,
      icon,
      `<text x="0" y="34" font-size="12.5" font-weight="700" text-anchor="middle" fill="${palette.text}">${escXml(item.name)}</text>`,
      `</g>`,
      `</g>`
    ].join("");
  });

  const delayRules = stack.map((_, i) => `.st-${i}{animation-delay:${(i * 0.085).toFixed(3)}s;}`).join("");

  const animCss = [
    `@keyframes tileFlip{0%{opacity:0;transform:scaleX(0.05) scaleY(0.9);}8%{opacity:1;transform:scaleX(1.04) scaleY(1);}12%,83%{opacity:1;transform:scaleX(1) scaleY(1);}91%,100%{opacity:0;transform:scaleX(0.05) scaleY(0.9);}}`,
    `.st-tile{animation:tileFlip 12s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    delayRules
  ].join("");

  const body = [
    `<rect x="34" y="28" width="12" height="12" rx="3" fill="${accent}"/>`,
    `<text x="56" y="39" font-size="15" font-weight="700" fill="${palette.text}">STACK</text>`,
    `<text x="1246" y="39" font-size="13" font-weight="400" text-anchor="end" fill="${palette.secondary}">${stack.length} tools</text>`,
    tileEls.join("")
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: "Tech Stack",
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 4. Stats card (630x320) - stacked block towers on log scale
 */
export async function renderStatsCard(config, data, mode) {
  const width = 630;
  const height = 320;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);

  const metrics = [
    { label: "Commits", value: data.stats.commits },
    { label: "PRs", value: data.stats.prs },
    { label: "Issues", value: data.stats.issues },
    { label: "Stars", value: data.stats.stars },
    { label: "Repos", value: data.stats.repos }
  ];

  const allText = `STATS Sample data ${metrics.map((m) => `${m.label} ${formatNumber(m.value)}`).join(" ")}`;
  const fontCss = await buildSubsetFontCss(allText);

  const maxBlocks = 10;
  const blockW = 64;
  const blockH = 13;
  const pitchY = 17;
  const baseY = 264;
  const colPitch = 114;
  const startX = 54;

  const colEls = [];
  const blockDelays = [];

  metrics.forEach((m, colIdx) => {
    const val = Number(m.value || 0);
    const levels = val === 0 ? 0 : Math.max(1, Math.min(maxBlocks, Math.round(1 + Math.log10(val + 1) * 3)));
    const x = startX + colIdx * colPitch;
    const cx = x + blockW / 2;

    // Ghost column slots
    for (let b = 0; b < maxBlocks; b++) {
      const y = baseY - (b + 1) * pitchY;
      colEls.push(
        `<rect x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${palette.squares[0]}" opacity="0.45"/>`
      );
    }

    // Active stacked blocks
    for (let b = 0; b < levels; b++) {
      const y = baseY - (b + 1) * pitchY;
      const shadeIdx = Math.min(4, Math.max(1, Math.ceil(((b + 1) / maxBlocks) * 4)));
      const fill = palette.squares[shadeIdx];
      const by = (y + blockH / 2).toFixed(2);
      const delay = (colIdx * 0.14 + b * 0.055).toFixed(3);
      const cls = `sb-${colIdx}-${b}`;
      blockDelays.push(`.${cls}{animation-delay:${delay}s;}`);
      colEls.push(
        `<g transform="translate(${cx},${by})"><rect class="sb ${cls}" x="${-blockW / 2}" y="${-blockH / 2}" width="${blockW}" height="${blockH}" rx="3" fill="${fill}"/></g>`
      );
    }

    const labelTopY = baseY - levels * pitchY - 10;
    const valDelay = (colIdx * 0.14 + levels * 0.055 + 0.08).toFixed(3);
    blockDelays.push(`.sv-${colIdx}{animation-delay:${valDelay}s;}`);

    colEls.push(
      `<text class="sv sv-${colIdx}" x="${cx}" y="${labelTopY}" font-size="14" font-weight="700" text-anchor="middle" fill="${palette.text}">${escXml(formatNumber(val))}</text>`,
      `<text x="${cx}" y="290" font-size="12.5" font-weight="700" text-anchor="middle" fill="${palette.secondary}">${escXml(m.label)}</text>`
    );
  });

  const animCss = [
    `@keyframes blockDrop{0%{opacity:0;transform:translateY(-26px) scale(0.85);}8%{opacity:1;transform:translateY(0) scale(1);}84%{opacity:1;transform:translateY(0) scale(1);}92%,100%{opacity:0;transform:translateY(-16px) scale(0.85);}}`,
    `@keyframes valPop{0%{opacity:0;transform:translateY(6px);}10%,84%{opacity:1;transform:translateY(0);}92%,100%{opacity:0;transform:translateY(6px);}}`,
    `.sb{animation:blockDrop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.sv{animation:valPop 11s ease-out infinite backwards;}`,
    blockDelays.join("")
  ].join("");

  const body = [
    `<rect x="24" y="22" width="12" height="12" rx="3" fill="${accent}"/>`,
    `<text x="44" y="33" font-size="15" font-weight="700" fill="${palette.text}">STATS</text>`,
    sampleBadge(data.isSample, width, palette),
    colEls.join("")
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: "GitHub Stats",
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 5. Languages card (630x320) - 10x10 grid (1% per square) + legend
 */
export async function renderLanguagesCard(config, data, mode) {
  const width = 630;
  const height = 320;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);

  const alloc = allocateHundredSquares(data.languages);
  const allText = `LANGUAGES Sample data ${alloc.map((a) => `${a.name} ${a.percent.toFixed(1)}%`).join(" ")}`;
  const fontCss = await buildSubsetFontCss(allText);

  const squares = [];
  for (const item of alloc) {
    for (let i = 0; i < item.squares; i++) {
      squares.push(item.color);
    }
  }
  while (squares.length < 100) {
    squares.push(palette.squares[1]);
  }

  const gridX = 30;
  const gridY = 74;
  const pitch = 21;
  const size = 17;
  const gridEls = [];

  for (let i = 0; i < 100; i++) {
    const col = i % 10;
    const row = Math.floor(i / 10);
    const x = gridX + col * pitch;
    const y = gridY + row * pitch;
    const cx = (x + size / 2).toFixed(2);
    const cy = (y + size / 2).toFixed(2);
    const half = (-size / 2).toFixed(2);
    gridEls.push(
      `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="3" fill="${palette.squares[0]}" opacity="0.5"/>`,
      `<g transform="translate(${cx},${cy})"><rect class="lq lq-${i}" x="${half}" y="${half}" width="${size}" height="${size}" rx="3" fill="${squares[i]}"/></g>`
    );
  }

  const delayRules = Array.from({ length: 100 }, (_, i) => `.lq-${i}{animation-delay:${(i * 0.017).toFixed(3)}s;}`).join("");

  const legendEls = alloc.map((item, idx) => {
    const y = 92 + idx * 34;
    return [
      `<g class="lg-row lg-r${idx}">`,
      `<rect x="272" y="${y - 11}" width="14" height="14" rx="3.5" fill="${item.color}"/>`,
      `<text x="296" y="${y}" font-size="13.5" font-weight="700" fill="${palette.text}">${escXml(item.name)}</text>`,
      `<text x="598" y="${y}" font-size="13" font-weight="400" text-anchor="end" fill="${palette.secondary}">${item.percent.toFixed(1)}%</text>`,
      `<rect x="272" y="${y + 7}" width="326" height="4" rx="2" fill="${palette.squares[0]}"/>`,
      `<rect x="272" y="${y + 7}" width="${Math.max(4, Math.round((item.percent / 100) * 326))}" height="4" rx="2" fill="${item.color}"/>`,
      `</g>`
    ].join("");
  });

  const legendDelays = alloc.map((_, i) => `.lg-r${i}{animation-delay:${(0.15 + i * 0.14).toFixed(2)}s;}`).join("");

  const animCss = [
    `@keyframes lqPop{0%{opacity:0;transform:scale(0.2);}7%{opacity:1;transform:scale(1.06);}10%,84%{opacity:1;transform:scale(1);}92%,100%{opacity:0;transform:scale(0.2);}}`,
    `@keyframes lgSlide{0%{opacity:0;transform:translateX(8px);}10%,84%{opacity:1;transform:translateX(0);}92%,100%{opacity:0;transform:translateX(8px);}}`,
    `.lq{animation:lqPop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.lg-row{animation:lgSlide 11s ease-out infinite backwards;}`,
    delayRules,
    legendDelays
  ].join("");

  const body = [
    `<rect x="24" y="22" width="12" height="12" rx="3" fill="${accent}"/>`,
    `<text x="44" y="33" font-size="15" font-weight="700" fill="${palette.text}">LANGUAGES</text>`,
    `<text x="148" y="33" font-size="12" font-weight="400" fill="${palette.secondary}">(1 square = 1%)</text>`,
    sampleBadge(data.isSample, width, palette),
    gridEls.join(""),
    legendEls.join("")
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: "Top Languages",
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 6. Streak card (1280x300) - full year contribution graph + longest streak animation + stats
 */
export async function renderStreakCard(config, data, mode) {
  const width = 1280;
  const height = 300;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);

  const weeks = data.calendar?.weeks || [];
  const days = data.calendar?.days || [];
  const maxCount = days.reduce((m, d) => Math.max(m, d.contributionCount || 0), 1);

  const ls = data.streaks?.longestStreak || { count: 0, start: null, end: null };
  const cs = data.streaks?.currentStreak || { count: 0, start: null, end: null };
  const totalRange = data.streaks?.totalRange || { start: null, end: null };
  const totalContrib = data.calendar?.totalContributions || 0;

  const totalRangeLabel = `${formatShortDate(totalRange.start)} - ${formatShortDate(totalRange.end)}`;
  const curRangeLabel = cs.count > 0 ? `${formatShortDate(cs.start)} - ${formatShortDate(cs.end)}` : "No active streak";
  const longRangeLabel = ls.count > 0 ? `${formatShortDate(ls.start)} - ${formatShortDate(ls.end)}` : "No contributions";

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const allText = [
    "STREAK & CONTRIBUTIONS Sample data Less More Total Current Longest days day",
    monthNames.join(" "),
    formatNumber(totalContrib),
    String(cs.count),
    String(ls.count),
    totalRangeLabel,
    curRangeLabel,
    longRangeLabel
  ].join(" ");
  const fontCss = await buildSubsetFontCss(allText);

  const graphX = 34;
  const graphY = 90;
  const pitch = 15;
  const sqSize = 12;

  const baseEls = [];
  const streakEls = [];
  const monthLabels = [];
  let prevMonth = -1;
  let streakIndex = 0;
  const streakDelays = [];

  weeks.forEach((week, wIdx) => {
    const firstDay = week.contributionDays?.[0];
    if (firstDay?.date) {
      const m = new Date(`${firstDay.date}T00:00:00Z`).getUTCMonth();
      if (m !== prevMonth && wIdx < weeks.length - 1) {
        prevMonth = m;
        monthLabels.push(
          `<text x="${graphX + wIdx * pitch}" y="${graphY - 12}" font-size="11" font-weight="400" fill="${palette.secondary}">${monthNames[m]}</text>`
        );
      }
    }

    for (const day of week.contributionDays || []) {
      const dIdx = day.weekday ?? 0;
      const x = graphX + wIdx * pitch;
      const y = graphY + dIdx * pitch;
      const lvl = contributionLevel(day.contributionCount, maxCount);
      const fill = palette.squares[lvl];
      const wave = Math.floor(wIdx / 5);

      baseEls.push(
        `<rect class="cal-w cal-w${wave}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${fill}"/>`
      );

      const inLongest =
        ls.count > 0 &&
        ls.start &&
        ls.end &&
        day.date >= ls.start &&
        day.date <= ls.end;

      if (inLongest) {
        const cx = (x + sqSize / 2).toFixed(2);
        const cy = (y + sqSize / 2).toFixed(2);
        const half = (-sqSize / 2).toFixed(2);
        const delay = (1.15 + streakIndex * Math.min(0.085, 1.8 / Math.max(1, ls.count))).toFixed(3);
        streakDelays.push(`.sk-${streakIndex}{animation-delay:${delay}s;}`);
        streakEls.push(
          `<g transform="translate(${cx},${cy})"><rect class="sk sk-${streakIndex}" x="${half}" y="${half}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${accent}" stroke="${palette.text}" stroke-width="1"/></g>`
        );
        streakIndex += 1;
      }
    }
  });

  const waveDelays = Array.from({ length: 12 }, (_, i) => `.cal-w${i}{animation-delay:${(i * 0.055).toFixed(3)}s;}`).join("");

  const animCss = [
    `@keyframes calIn{0%{opacity:0;}8%,86%{opacity:1;}94%,100%{opacity:0;}}`,
    `@keyframes skPop{0%,6%{opacity:0;transform:scale(0.35);}12%{opacity:1;transform:scale(1.22);}16%,85%{opacity:1;transform:scale(1);}93%,100%{opacity:0;transform:scale(0.35);}}`,
    `@keyframes skStat{0%,8%{opacity:0;transform:translateX(8px);}18%,85%{opacity:1;transform:translateX(0);}93%,100%{opacity:0;transform:translateX(8px);}}`,
    `.cal-w{animation:calIn 14s ease-out infinite backwards;}`,
    `.sk{animation:skPop 14s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.sk-stat{animation:skStat 14s ease-out infinite backwards;}`,
    waveDelays,
    streakDelays.join("")
  ].join("");

  // Legend below graph
  const legendY = 216;
  const legendBoxes = palette.squares
    .map((c, idx) => `<rect x="${738 + idx * 16}" y="${legendY - 10}" width="12" height="12" rx="2.5" fill="${c}"/>`)
    .join("");

  // Right stats panel
  const statPanelX = 856;
  const statCards = [
    {
      title: "Total Contributions",
      value: formatNumber(totalContrib),
      sub: totalRangeLabel,
      highlight: false
    },
    {
      title: "Current Streak",
      value: `${cs.count} ${cs.count === 1 ? "day" : "days"}`,
      sub: curRangeLabel,
      highlight: false
    },
    {
      title: "Longest Streak",
      value: `${ls.count} ${ls.count === 1 ? "day" : "days"}`,
      sub: longRangeLabel,
      highlight: true
    }
  ];

  const statEls = statCards.map((st, idx) => {
    const y = 72 + idx * 68;
    return [
      `<g class="sk-stat" style="animation-delay:${(0.2 + idx * 0.18).toFixed(2)}s">`,
      `<rect x="${statPanelX}" y="${y}" width="390" height="58" rx="8" fill="${pillColor(palette, mode)}" stroke="${st.highlight ? accent : palette.border}" stroke-width="${st.highlight ? "1.5" : "1"}"/>`,
      `<rect x="${statPanelX + 14}" y="${y + 23}" width="12" height="12" rx="3" fill="${st.highlight ? accent : palette.squares[2]}"/>`,
      `<text x="${statPanelX + 36}" y="${y + 25}" font-size="12" font-weight="400" fill="${palette.secondary}">${escXml(st.title)}</text>`,
      `<text x="${statPanelX + 36}" y="${y + 45}" font-size="11.5" font-weight="400" fill="${palette.secondary}">${escXml(st.sub)}</text>`,
      `<text x="${statPanelX + 372}" y="${y + 35}" font-size="18" font-weight="700" text-anchor="end" fill="${st.highlight ? accent : palette.text}">${escXml(st.value)}</text>`,
      `</g>`
    ].join("");
  });

  const body = [
    `<rect x="34" y="24" width="12" height="12" rx="3" fill="${accent}"/>`,
    `<text x="54" y="35" font-size="15" font-weight="700" fill="${palette.text}">STREAK &amp; CONTRIBUTIONS</text>`,
    sampleBadge(data.isSample, width, palette),
    monthLabels.join(""),
    baseEls.join(""),
    streakEls.join(""),
    `<text x="728" y="${legendY}" font-size="11" text-anchor="end" fill="${palette.secondary}">Less</text>`,
    legendBoxes,
    `<text x="822" y="${legendY}" font-size="11" fill="${palette.secondary}">More</text>`,
    statEls.join("")
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: "Contribution Streak",
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 7a. Projects heading card (1280x72)
 */
export async function renderProjectsHeadingCard(config, mode) {
  const width = 1280;
  const height = 72;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);
  const count = (config.projects || []).length;

  const textUsed = `PROJECTS ${count} featured repositories`;
  const fontCss = await buildSubsetFontCss(textUsed);

  const squares = [0, 1, 2, 3].map((i) => {
    const x = 34 + i * 16;
    return `<g transform="translate(${x + 6},36)"><rect class="ph-sq ph-${i}" x="-6" y="-6" width="12" height="12" rx="3" fill="${palette.squares[i + 1]}"/></g>`;
  });

  const animCss = [
    `@keyframes phPop{0%{opacity:0;transform:scale(0.3);}10%,84%{opacity:1;transform:scale(1);}92%,100%{opacity:0;transform:scale(0.3);}}`,
    `.ph-sq{animation:phPop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.ph-0{animation-delay:0s;}.ph-1{animation-delay:0.08s;}.ph-2{animation-delay:0.16s;}.ph-3{animation-delay:0.24s;}`
  ].join("");

  const body = [
    squares.join(""),
    `<text x="108" y="42" font-size="16" font-weight="700" fill="${palette.text}">PROJECTS</text>`,
    `<text x="1246" y="41" font-size="13" font-weight="400" text-anchor="end" fill="${palette.secondary}">${count} featured repositories</text>`
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: "Projects",
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 7b. Single Project card (630x210)
 */
export async function renderProjectCard(config, project, index, mode) {
  const width = 630;
  const height = 210;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);

  const lines = wrapText(project.description, 52, 3);
  const tags = (project.tags || []).slice(0, 3);
  const allText = `${project.name} ${lines.join(" ")} ${project.language} ${tags.join(" ")}`;
  const fontCss = await buildSubsetFontCss(allText);

  const repoIcon = getIconMarkup("repo", 40, 42, 18, accent);
  const extIcon = getIconMarkup("external", 590, 42, 16, palette.secondary);

  const descEls = lines.map(
    (line, idx) =>
      `<text x="30" y="${84 + idx * 22}" font-size="13.5" font-weight="400" fill="${palette.secondary}">${escXml(line)}</text>`
  );

  // Tag pills right-aligned along bottom row
  let tagCursor = 600;
  const tagEls = [];
  for (let i = tags.length - 1; i >= 0; i--) {
    const label = tags[i];
    const pillW = Math.max(54, label.length * 7.8 + 24);
    tagCursor -= pillW;
    const tx = tagCursor;
    const cx = (tx + pillW / 2).toFixed(2);
    tagEls.unshift(
      `<g transform="translate(${cx},173)"><g class="pj-tag pj-t${i}"><rect x="${(-pillW / 2).toFixed(2)}" y="-13" width="${pillW}" height="26" rx="6" fill="${pillColor(palette, mode)}" stroke="${palette.border}" stroke-width="1"/><text x="0" y="4" font-size="11.5" font-weight="700" text-anchor="middle" fill="${palette.text}">${escXml(label)}</text></g></g>`
    );
    tagCursor -= 8;
  }

  // Accent corner square mosaic (3x2)
  const cornerSquares = [0, 1, 2].map((i) => {
    const sx = 540 + i * 13;
    return `<g transform="translate(${sx},42)"><rect class="pj-sq pj-s${i}" x="-4.5" y="-4.5" width="9" height="9" rx="2" fill="${palette.squares[i + 2]}"/></g>`;
  });

  const baseDelay = index * 0.1;
  const animCss = [
    `@keyframes pjPop{0%{opacity:0;transform:scale(0.4);}10%,84%{opacity:1;transform:scale(1);}92%,100%{opacity:0;transform:scale(0.4);}}`,
    `@keyframes pjBody{0%{opacity:0;transform:translateY(4px);}12%,84%{opacity:1;transform:translateY(0);}92%,100%{opacity:0;transform:translateY(4px);}}`,
    `.pj-sq{animation:pjPop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.pj-tag{animation:pjPop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.pj-body{animation:pjBody 11s ease-out infinite backwards;animation-delay:${baseDelay.toFixed(2)}s;}`,
    `.pj-s0{animation-delay:${(baseDelay + 0.05).toFixed(2)}s;}.pj-s1{animation-delay:${(baseDelay + 0.13).toFixed(2)}s;}.pj-s2{animation-delay:${(baseDelay + 0.21).toFixed(2)}s;}`,
    `.pj-t0{animation-delay:${(baseDelay + 0.12).toFixed(2)}s;}.pj-t1{animation-delay:${(baseDelay + 0.20).toFixed(2)}s;}.pj-t2{animation-delay:${(baseDelay + 0.28).toFixed(2)}s;}`
  ].join("");

  const body = [
    repoIcon,
    `<text x="58" y="48" font-size="16.5" font-weight="700" fill="${palette.text}">${escXml(project.name)}</text>`,
    cornerSquares.join(""),
    extIcon,
    `<g class="pj-body">${descEls.join("")}</g>`,
    `<rect x="30" y="167" width="12" height="12" rx="3" fill="${project.languageColor || accent}"/>`,
    `<text x="49" y="177.5" font-size="13" font-weight="700" fill="${palette.text}">${escXml(project.language)}</text>`,
    tagEls.join("")
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: `${project.name} - ${project.language}`,
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 8. Link button card (300x88)
 */
export async function renderLinkCard(config, link, index, mode) {
  const width = 300;
  const height = 88;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);

  const allText = `${link.label} ${link.handle}`;
  const fontCss = await buildSubsetFontCss(allText);
  const icon = getIconMarkup(link.icon, 0, 0, 22, accent);

  const delay = (index * 0.12).toFixed(2);
  const animCss = [
    `@keyframes lkFlip{0%{opacity:0;transform:scale(0.55);}10%,84%{opacity:1;transform:scale(1);}92%,100%{opacity:0;transform:scale(0.55);}}`,
    `@keyframes lkSq{0%{opacity:0;}12%,84%{opacity:1;}92%,100%{opacity:0;}}`,
    `.lk-icon{animation:lkFlip 10s cubic-bezier(0.22,1,0.36,1) infinite backwards;animation-delay:${delay}s;}`,
    `.lk-sq0{animation:lkSq 10s infinite backwards;animation-delay:${delay}s;}`,
    `.lk-sq1{animation:lkSq 10s infinite backwards;animation-delay:${(index * 0.12 + 0.08).toFixed(2)}s;}`,
    `.lk-sq2{animation:lkSq 10s infinite backwards;animation-delay:${(index * 0.12 + 0.16).toFixed(2)}s;}`
  ].join("");

  const body = [
    `<g transform="translate(45,44)"><g class="lk-icon"><rect x="-23" y="-23" width="46" height="46" rx="10" fill="${pillColor(palette, mode)}" stroke="${palette.border}" stroke-width="1.2"/>${icon}</g></g>`,
    `<text x="82" y="38" font-size="14.5" font-weight="700" fill="${palette.text}">${escXml(link.label)}</text>`,
    `<text x="82" y="59" font-size="11.5" font-weight="400" fill="${palette.secondary}">${escXml(link.handle)}</text>`,
    `<rect class="lk-sq0" x="262" y="18" width="7" height="7" rx="1.8" fill="${palette.squares[1]}"/>`,
    `<rect class="lk-sq1" x="272" y="18" width="7" height="7" rx="1.8" fill="${palette.squares[2]}"/>`,
    `<rect class="lk-sq2" x="272" y="28" width="7" height="7" rx="1.8" fill="${accent}"/>`
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: `${link.label} - ${link.handle}`,
    fontCss,
    animCss,
    palette,
    body
  });
}

/**
 * 9. Footer card (1280x116)
 */
export async function renderFooterCard(config, mode) {
  const width = 1280;
  const height = 116;
  const palette = config.colors[mode];
  const accent = accentColor(palette, mode);

  const cmdText = "$ git push origin main";
  const doneText = "Everything up-to-date";
  const fontCss = await buildSubsetFontCss(`${cmdText} ${doneText} 100%`);

  const count = 24;
  const barX = 36;
  const barY = 66;
  const pitch = 19;
  const size = 14;
  const barEls = [];
  const barDelays = [];

  for (let i = 0; i < count; i++) {
    const x = barX + i * pitch;
    const cx = (x + size / 2).toFixed(2);
    const cy = (barY + size / 2).toFixed(2);
    const shadeIdx = Math.min(4, 1 + Math.floor((i / count) * 4));
    const fill = palette.squares[shadeIdx];
    barDelays.push(`.ft-${i}{animation-delay:${(i * 0.065).toFixed(3)}s;}`);
    barEls.push(
      `<rect x="${x}" y="${barY}" width="${size}" height="${size}" rx="3" fill="${palette.squares[0]}" opacity="0.55"/>`,
      `<g transform="translate(${cx},${cy})"><rect class="ft-sq ft-${i}" x="-7" y="-7" width="${size}" height="${size}" rx="3" fill="${fill}"/></g>`
    );
  }

  const animCss = [
    `@keyframes ftPop{0%{opacity:0;transform:scale(0.25);}8%,85%{opacity:1;transform:scale(1);}93%,100%{opacity:0;transform:scale(0.25);}}`,
    `@keyframes ftDone{0%,15%{opacity:0;transform:translateX(-6px);}22%,85%{opacity:1;transform:translateX(0);}93%,100%{opacity:0;transform:translateX(-6px);}}`,
    `.ft-sq{animation:ftPop 12s cubic-bezier(0.22,1,0.36,1) infinite backwards;}`,
    `.ft-done{animation:ftDone 12s ease-out infinite backwards;animation-delay:0.2s;}`,
    barDelays.join("")
  ].join("");

  const body = [
    `<rect x="36" y="30" width="10" height="10" rx="2.5" fill="${accent}"/>`,
    `<text x="54" y="40" font-size="14" font-weight="700" fill="${palette.secondary}">${escXml(cmdText)}</text>`,
    barEls.join(""),
    `<text class="ft-done" x="514" y="78" font-size="14.5" font-weight="700" fill="${accent}">${escXml(doneText)}</text>`,
    `<text class="ft-done" x="1244" y="78" font-size="13" font-weight="700" text-anchor="end" fill="${palette.secondary}">100%</text>`
  ].join("");

  return buildSvgDocument({
    width,
    height,
    title: "git push origin main - Everything up-to-date",
    fontCss,
    animCss,
    palette,
    body
  });
}
