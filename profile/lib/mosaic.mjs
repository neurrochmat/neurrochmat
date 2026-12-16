import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const GRID = 40;

function colorDist(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function medianChannel(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] || 0;
}

/**
 * Detect plain border-connected background pixels using flood fill from upper-border median color.
 * Sampling top row + upper-half side borders cleanly isolates studio backgrounds without clipping shoulders.
 */
function detectBackground(pixels, width, height) {
  const bgMask = new Uint8Array(width * height);
  const samplePixels = [];
  const allBorderPixels = [];

  for (let x = 0; x < width; x++) {
    samplePixels.push(x);
    allBorderPixels.push(x);
    allBorderPixels.push((height - 1) * width + x);
  }
  const upperLimit = Math.floor(height * 0.55);
  for (let y = 1; y < height - 1; y++) {
    const left = y * width;
    const right = y * width + (width - 1);
    allBorderPixels.push(left, right);
    if (y < upperLimit) {
      samplePixels.push(left, right);
    }
  }

  const rs = [];
  const gs = [];
  const bs = [];
  for (const idx of samplePixels) {
    rs.push(pixels[idx * 3]);
    gs.push(pixels[idx * 3 + 1]);
    bs.push(pixels[idx * 3 + 2]);
  }
  const bgColor = [medianChannel(rs), medianChannel(gs), medianChannel(bs)];

  let closeCount = 0;
  for (const idx of samplePixels) {
    const rgb = [pixels[idx * 3], pixels[idx * 3 + 1], pixels[idx * 3 + 2]];
    if (colorDist(rgb, bgColor) <= 55) closeCount++;
  }

  if (closeCount / samplePixels.length < 0.35) {
    return bgMask;
  }

  const queue = [];
  const visited = new Uint8Array(width * height);

  for (const idx of allBorderPixels) {
    const rgb = [pixels[idx * 3], pixels[idx * 3 + 1], pixels[idx * 3 + 2]];
    if (colorDist(rgb, bgColor) <= 55) {
      visited[idx] = 1;
      bgMask[idx] = 1;
      queue.push(idx);
    }
  }

  let head = 0;
  let bgCount = queue.length;
  const maxBg = Math.floor(width * height * 0.72);

  while (head < queue.length && bgCount < maxBg) {
    const idx = queue[head++];
    const x = idx % width;
    const y = Math.floor(idx / width);

    const neighbors = [];
    if (x > 0) neighbors.push(idx - 1);
    if (x < width - 1) neighbors.push(idx + 1);
    if (y > 0) neighbors.push(idx - width);
    if (y < height - 1) neighbors.push(idx + width);

    for (const nIdx of neighbors) {
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      const rgb = [pixels[nIdx * 3], pixels[nIdx * 3 + 1], pixels[nIdx * 3 + 2]];
      if (colorDist(rgb, bgColor) <= 55) {
        bgMask[nIdx] = 1;
        bgCount++;
        queue.push(nIdx);
      }
    }
  }

  if (bgCount >= maxBg) {
    bgMask.fill(0);
  }

  return bgMask;
}

/**
 * Load portrait photo, crop cleanly to head/face at 40x40, and return a 40x40 grid of shade indices:
 *   0 = empty background square
 *   1..7 = 7 tonal shades (1 = brightest highlight, 7 = darkest shadow)
 */
export async function buildPortraitMosaic(photoPath) {
  const absPath = path.resolve(photoPath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Portrait photo not found at ${absPath}`);
  }

  const meta = await sharp(absPath).metadata();
  const isPortrait = (meta.height || 0) > (meta.width || 0);

  const { data, info } = await sharp(absPath)
    .resize(GRID, GRID, {
      fit: "cover",
      position: isPortrait ? "top" : sharp.strategy.attention
    })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const bgMask = detectBackground(data, width, height);

  const lums = new Float32Array(width * height);
  const fgLums = [];

  for (let i = 0; i < width * height; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    lums[i] = lum;
    if (!bgMask[i]) fgLums.push(lum);
  }

  fgLums.sort((a, b) => a - b);
  const lo = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.04)] : 0.05;
  const hi = fgLums.length ? fgLums[Math.floor(fgLums.length * 0.96)] : 0.95;
  const span = Math.max(0.15, hi - lo);

  const grid = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (bgMask[idx]) {
        row.push(0);
        continue;
      }
      const norm = Math.max(0, Math.min(1, (lums[idx] - lo) / span));
      const shade = Math.max(1, Math.min(7, 7 - Math.floor(norm * 6.999)));
      row.push(shade);
    }
    grid.push(row);
  }

  return grid;
}

/**
 * 7 accent shades for light and dark mode, flipped so the portrait always reads clearly as a face.
 * Index 0 = background empty square.
 * Indices 1..7 map from brightest highlights (1) to darkest shadows (7).
 */
export function getMosaicPalette(mode, colors) {
  const palette = colors[mode];
  if (Array.isArray(palette.mosaic) && palette.mosaic.length === 8) {
    return palette.mosaic;
  }
  const empty = palette.squares[0];
  if (mode === "light") {
    return [empty, "#C5EBD0", "#96DCA9", "#5CC97D", "#16A34A", "#117D3A", "#0B5829", "#063418"];
  }
  return [empty, "#C7F9D8", "#86F2AD", "#4ADE80", "#22C55E", "#188542", "#12542C", "#0D301C"];
}
