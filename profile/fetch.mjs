import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_DIR = path.join(__dirname, "data");
const OUTPUT_PATH = path.join(DATA_DIR, "github.json");

const INITIAL_QUERY = `
  query($login: String!, $cursor: String) {
    user(login: $login) {
      followers {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              weekday
            }
          }
        }
      }
      repositories(
        first: 100
        after: $cursor
        ownerAffiliations: OWNER
        isFork: false
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        totalCount
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

async function graphqlRequest(token, query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "neurrochmat-profile-cards"
    },
    body: JSON.stringify({ query, variables })
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

function computeStreaks(days) {
  if (!days || days.length === 0) {
    return {
      longestStreak: { count: 0, start: null, end: null },
      currentStreak: { count: 0, start: null, end: null },
      totalRange: { start: null, end: null }
    };
  }

  let longest = { count: 0, start: null, end: null };
  let runCount = 0;
  let runStart = null;

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runCount === 0) runStart = day.date;
      runCount += 1;
      if (runCount > longest.count) {
        longest = { count: runCount, start: runStart, end: day.date };
      }
    } else {
      runCount = 0;
      runStart = null;
    }
  }

  // Standard GitHub streak logic: allow today having 0 contributions if yesterday had > 0
  let currentEndIdx = days.length - 1;
  if (days[currentEndIdx].contributionCount === 0 && currentEndIdx > 0 && days[currentEndIdx - 1].contributionCount > 0) {
    currentEndIdx -= 1;
  }

  let current = { count: 0, start: null, end: null };
  if (days[currentEndIdx].contributionCount > 0) {
    let idx = currentEndIdx;
    while (idx >= 0 && days[idx].contributionCount > 0) {
      idx -= 1;
    }
    const startIdx = idx + 1;
    current = {
      count: currentEndIdx - startIdx + 1,
      start: days[startIdx].date,
      end: days[currentEndIdx].date
    };
  }

  return {
    longestStreak: longest,
    currentStreak: current,
    totalRange: {
      start: days[0].date,
      end: days[days.length - 1].date
    }
  };
}

async function main() {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  if (!token) {
    console.log("GITHUB_TOKEN is not set; skipping GitHub API fetch (exit 0).");
    process.exit(0);
  }

  const configRaw = await fs.readFile(CONFIG_PATH, "utf8");
  const config = JSON.parse(configRaw);
  const login = config.username;

  let cursor = null;
  let hasNextPage = true;
  let userSnapshot = null;
  const repoNodes = [];

  while (hasNextPage) {
    const data = await graphqlRequest(token, INITIAL_QUERY, { login, cursor });
    if (!data?.user) {
      throw new Error(`GitHub user "${login}" not found.`);
    }
    if (!userSnapshot) {
      userSnapshot = data.user;
    }
    const repos = data.user.repositories;
    repoNodes.push(...(repos.nodes || []));
    hasNextPage = Boolean(repos.pageInfo?.hasNextPage);
    cursor = repos.pageInfo?.endCursor || null;
  }

  const contrib = userSnapshot.contributionsCollection;
  const calendar = contrib.contributionCalendar;
  const weeks = calendar.weeks || [];
  const days = weeks.flatMap((w) => w.contributionDays || []);

  let stars = 0;
  const langTotals = new Map();

  for (const repo of repoNodes) {
    stars += repo.stargazerCount || 0;
    const edges = repo.languages?.edges || [];
    for (const edge of edges) {
      const name = edge.node?.name;
      if (!name || !edge.size) continue;
      const existing = langTotals.get(name) || {
        name,
        color: edge.node.color || "#888888",
        bytes: 0
      };
      existing.bytes += edge.size;
      if (!existing.color && edge.node.color) existing.color = edge.node.color;
      langTotals.set(name, existing);
    }
  }

  const totalBytes = Array.from(langTotals.values()).reduce((sum, l) => sum + l.bytes, 0);
  const languages = Array.from(langTotals.values())
    .sort((a, b) => b.bytes - a.bytes)
    .map((l) => ({
      name: l.name,
      color: l.color,
      bytes: l.bytes,
      percent: totalBytes > 0 ? Number(((l.bytes / totalBytes) * 100).toFixed(2)) : 0
    }));

  const streaks = computeStreaks(days);

  const output = {
    isSample: false,
    fetchedAt: new Date().toISOString(),
    username: login,
    stats: {
      commits: contrib.totalCommitContributions || 0,
      prs: contrib.totalPullRequestContributions || 0,
      issues: contrib.totalIssueContributions || 0,
      stars,
      repos: userSnapshot.repositories.totalCount || repoNodes.length,
      followers: userSnapshot.followers?.totalCount || 0
    },
    languages,
    calendar: {
      totalContributions: calendar.totalContributions || 0,
      weeks,
      days
    },
    streaks
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2) + "\n", "utf8");
  console.log(`Saved GitHub data for ${login} to ${path.relative(ROOT_DIR, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error("Failed to fetch GitHub data:", err.message);
  process.exit(1);
});
