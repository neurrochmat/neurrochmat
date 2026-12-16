import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  renderAboutCard,
  renderFooterCard,
  renderHeaderCard,
  renderLanguagesCard,
  renderLinkCard,
  renderProjectCard,
  renderProjectsHeadingCard,
  renderStackCard,
  renderStatsCard,
  renderStreakCard
} from "./lib/cards.mjs";
import { buildPortraitMosaic } from "./lib/mosaic.mjs";
import { getSampleData } from "./lib/sample-data.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_PATH = path.join(__dirname, "data", "github.json");
const CARDS_DIR = path.join(__dirname, "cards");
const README_PATH = path.join(ROOT_DIR, "README.md");

function pictureBlock({ name, alt, width, href = null }) {
  const darkSrc = `profile/cards/${name}-dark.svg`;
  const lightSrc = `profile/cards/${name}-light.svg`;
  const safeAlt = String(alt).replace(/"/g, "&quot;");
  const pic = `<picture><source media="(prefers-color-scheme: dark)" srcset="${darkSrc}"><img src="${lightSrc}" alt="${safeAlt}" width="${width}"></picture>`;
  return href ? `<a href="${href}">${pic}</a>` : pic;
}

function buildReadme(config) {
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const lines = [
    `<div align="center">`,
    ``,
    pictureBlock({
      name: "header",
      alt: `${config.shortName} - ${config.role}`,
      width: "100%"
    }),
    ``,
    pictureBlock({
      name: "about",
      alt: `About ${config.username} as git log`,
      width: "100%"
    }),
    ``,
    pictureBlock({
      name: "stack",
      alt: `Tech stack for ${config.username}`,
      width: "100%"
    }),
    ``,
    `<p align="center">`,
    `  ${pictureBlock({ name: "stats", alt: `GitHub stats for ${config.username}`, width: "49%" })}`,
    `  ${pictureBlock({ name: "languages", alt: `Top languages for ${config.username}`, width: "49%" })}`,
    `</p>`,
    ``,
    pictureBlock({
      name: "streak",
      alt: `Contribution streak and yearly graph for ${config.username}`,
      width: "100%"
    }),
    ``,
    pictureBlock({
      name: "projects-heading",
      alt: "Featured projects",
      width: "100%"
    }),
    ``,
    `<p align="center">`,
    ...projects.slice(0, 2).map(
      (p, i) => `  ${pictureBlock({ name: `project-${i + 1}`, alt: `${p.name} - ${p.description}`, width: "49%", href: p.url })}`
    ),
    `</p>`,
    ``,
    `<p align="center">`,
    ...projects.slice(2, 4).map(
      (p, i) => `  ${pictureBlock({ name: `project-${i + 3}`, alt: `${p.name} - ${p.description}`, width: "49%", href: p.url })}`
    ),
    `</p>`,
    ``,
    `<p align="center">`,
    ...links.map(
      (l, i) => `  ${pictureBlock({ name: `link-${i + 1}`, alt: `${l.label}: ${l.handle}`, width: "23%", href: l.url })}`
    ),
    `</p>`,
    ``,
    pictureBlock({
      name: "footer",
      alt: "git push origin main - Everything up-to-date",
      width: "100%"
    }),
    ``,
    `</div>`,
    ``
  ];

  return lines.join("\n");
}

async function loadGithubData(username) {
  try {
    const raw = await fs.readFile(DATA_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return { ...parsed, isSample: Boolean(parsed.isSample) };
  } catch (err) {
    if (err.code === "ENOENT") {
      console.log("No profile/data/github.json found; rendering stats/languages/streak with sample data.");
      return getSampleData(username);
    }
    throw err;
  }
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  const data = await loadGithubData(config.username);
  const photoPath = path.resolve(ROOT_DIR, config.photo || "profile/photo.jpg");
  const mosaicGrid = await buildPortraitMosaic(photoPath);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const tasks = [];
  for (const mode of ["light", "dark"]) {
    tasks.push({ file: `header-${mode}.svg`, promise: renderHeaderCard(config, mosaicGrid, mode) });
    tasks.push({ file: `about-${mode}.svg`, promise: renderAboutCard(config, mode) });
    tasks.push({ file: `stack-${mode}.svg`, promise: renderStackCard(config, mode) });
    tasks.push({ file: `stats-${mode}.svg`, promise: renderStatsCard(config, data, mode) });
    tasks.push({ file: `languages-${mode}.svg`, promise: renderLanguagesCard(config, data, mode) });
    tasks.push({ file: `streak-${mode}.svg`, promise: renderStreakCard(config, data, mode) });
    tasks.push({ file: `projects-heading-${mode}.svg`, promise: renderProjectsHeadingCard(config, mode) });

    (config.projects || []).slice(0, 4).forEach((proj, idx) => {
      tasks.push({
        file: `project-${idx + 1}-${mode}.svg`,
        promise: renderProjectCard(config, proj, idx, mode)
      });
    });

    (config.links || []).slice(0, 4).forEach((link, idx) => {
      tasks.push({
        file: `link-${idx + 1}-${mode}.svg`,
        promise: renderLinkCard(config, link, idx, mode)
      });
    });

    tasks.push({ file: `footer-${mode}.svg`, promise: renderFooterCard(config, mode) });
  }

  const rendered = await Promise.all(
    tasks.map(async (t) => ({
      file: t.file,
      svg: await t.promise
    }))
  );

  await Promise.all(
    rendered.map((item) => fs.writeFile(path.join(CARDS_DIR, item.file), item.svg, "utf8"))
  );

  const readme = buildReadme(config);
  await fs.writeFile(README_PATH, readme, "utf8");

  console.log(
    `Rendered ${rendered.length} SVG cards (${data.isSample ? "sample data" : "live GitHub data"}) into profile/cards/ and updated README.md.`
  );
}

main().catch((err) => {
  console.error("Failed to render profile cards:", err);
  process.exit(1);
});
