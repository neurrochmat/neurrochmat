import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CARDS_DIR = path.join(__dirname, "cards");
const README_PATH = path.join(ROOT_DIR, "README.md");

const EXPECTED_BASES = [
  "header",
  "about",
  "stack",
  "stats",
  "languages",
  "streak",
  "projects-heading",
  "project-1",
  "project-2",
  "project-3",
  "project-4",
  "link-1",
  "link-2",
  "link-3",
  "link-4",
  "footer"
];

const SAMPLE_CARDS = new Set([
  "stats-light.svg",
  "stats-dark.svg",
  "languages-light.svg",
  "languages-dark.svg",
  "streak-light.svg",
  "streak-dark.svg"
]);

async function main() {
  const modeArg = process.argv.includes("--expect-sample")
    ? "sample"
    : process.argv.includes("--expect-live")
      ? "live"
      : "any";

  const files = (await fs.readdir(CARDS_DIR)).filter((f) => f.endsWith(".svg")).sort();
  const expectedFiles = EXPECTED_BASES.flatMap((b) => [`${b}-light.svg`, `${b}-dark.svg`]).sort();

  if (JSON.stringify(files) !== JSON.stringify(expectedFiles)) {
    throw new Error(
      `Card set mismatch.\nExpected: ${expectedFiles.join(", ")}\nActual:   ${files.join(", ")}`
    );
  }

  // Strict XML parse check on all SVGs via Python ElementTree
  execFileSync(
    "python3",
    [
      "-c",
      `import sys, glob, xml.etree.ElementTree as ET
for p in sorted(glob.glob(sys.argv[1] + "/*.svg")):
    ET.parse(p)
print(f"XML parsed OK: {len(glob.glob(sys.argv[1] + '/*.svg'))} SVGs")`,
      CARDS_DIR
    ],
    { stdio: "inherit" }
  );

  const readme = await fs.readFile(README_PATH, "utf8");
  const errors = [];

  for (const file of files) {
    const content = await fs.readFile(path.join(CARDS_DIR, file), "utf8");

    if (!content.includes("data:font/woff2;base64,")) {
      errors.push(`${file}: missing embedded base64 WOFF2 font`);
    }
    if (!content.includes("@keyframes")) {
      errors.push(`${file}: missing @keyframes animation`);
    }
    if (!content.includes("prefers-reduced-motion")) {
      errors.push(`${file}: missing prefers-reduced-motion media rule`);
    }
    if (/<script\b/i.test(content)) {
      errors.push(`${file}: contains forbidden <script> tag`);
    }
    if (/:hover\b/i.test(content)) {
      errors.push(`${file}: contains forbidden :hover rule`);
    }

    // Strip standard SVG xmlns before checking for external URLs
    const withoutXmlns = content.replaceAll('xmlns="http://www.w3.org/2000/svg"', "");
    if (/https?:\/\//i.test(withoutXmlns)) {
      errors.push(`${file}: contains external http(s) URL`);
    }

    if (modeArg === "sample" && SAMPLE_CARDS.has(file) && !content.includes("Sample data")) {
      errors.push(`${file}: expected "Sample data" label in sample mode`);
    }
    if (modeArg === "live" && content.includes("Sample data")) {
      errors.push(`${file}: unexpected "Sample data" label in live mode`);
    }

    if (!readme.includes(`profile/cards/${file}`)) {
      errors.push(`README.md does not reference profile/cards/${file}`);
    }
  }

  if (!readme.includes('media="(prefers-color-scheme: dark)"')) {
    errors.push("README.md missing prefers-color-scheme: dark <picture> sources");
  }
  if (!readme.includes('width="100%"') || !readme.includes('width="49%"') || !readme.includes('width="23%"')) {
    errors.push("README.md missing expected 100% / 49% / 23% widths");
  }

  if (errors.length > 0) {
    throw new Error(`Verification failed:\n- ${errors.join("\n- ")}`);
  }

  console.log(`All ${files.length} SVG cards and README.md verified successfully (mode=${modeArg}).`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
