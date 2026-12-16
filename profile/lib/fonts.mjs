import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");
const FONT_DIR = path.join(ROOT_DIR, "node_modules/@fontsource/jetbrains-mono/files");

const regularBuf = fs.readFileSync(path.join(FONT_DIR, "jetbrains-mono-latin-400-normal.woff2"));
const boldBuf = fs.readFileSync(path.join(FONT_DIR, "jetbrains-mono-latin-700-normal.woff2"));

/**
 * Deduplicate characters from card text and subset JetBrains Mono (400 & 700) to base64 WOFF2.
 * Always includes basic ASCII space and punctuation safety chars.
 */
export async function buildSubsetFontCss(text) {
  const minimalChars = Array.from(new Set(` ${text || ""}`)).join("");

  const [subRegular, subBold] = await Promise.all([
    subsetFont(regularBuf, minimalChars, { targetFormat: "woff2" }),
    subsetFont(boldBuf, minimalChars, { targetFormat: "woff2" })
  ]);

  if (!subRegular?.length || !subBold?.length) {
    throw new Error("Font subsetting produced an empty buffer");
  }

  const b64Regular = Buffer.from(subRegular).toString("base64");
  const b64Bold = Buffer.from(subBold).toString("base64");

  return [
    `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,${b64Regular}) format('woff2');}`,
    `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;font-display:block;src:url(data:font/woff2;base64,${b64Bold}) format('woff2');}`
  ].join("");
}
