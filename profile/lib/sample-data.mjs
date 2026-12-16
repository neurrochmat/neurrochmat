function buildSampleCalendar() {
  const weeks = [];
  const days = [];
  const end = new Date("2026-12-16T00:00:00Z");
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 52 * 7 - end.getUTCDay());

  let totalContributions = 0;
  let cur = new Date(start);

  for (let w = 0; w < 53; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const iso = cur.toISOString().slice(0, 10);
      if (cur <= end) {
        // Deterministic pattern with a clean 14-day longest streak around week 34-35
        let count = 0;
        if (w >= 34 && w <= 35) {
          count = ((w * 7 + d) % 4) + 2;
        } else if (w === 52 && d <= end.getUTCDay()) {
          count = d === 0 ? 1 : 3;
        } else {
          const hash = (w * 31 + d * 17) % 11;
          if (hash >= 7) count = hash - 5;
          else if (hash === 5) count = 1;
        }
        totalContributions += count;
        const dayObj = { date: iso, contributionCount: count, weekday: d };
        contributionDays.push(dayObj);
        days.push(dayObj);
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    if (contributionDays.length > 0) {
      weeks.push({ contributionDays });
    }
  }

  return { totalContributions, weeks, days };
}

export function getSampleData(username) {
  const calendar = buildSampleCalendar();
  return {
    isSample: true,
    fetchedAt: null,
    username,
    stats: {
      commits: 184,
      prs: 23,
      issues: 14,
      stars: 19,
      repos: 28,
      followers: 12
    },
    languages: [
      { name: "TypeScript", color: "#3178C6", bytes: 420000, percent: 38.18 },
      { name: "Dart", color: "#00B4AB", bytes: 260000, percent: 23.64 },
      { name: "PHP", color: "#4F5D95", bytes: 190000, percent: 17.27 },
      { name: "Python", color: "#3572A5", bytes: 130000, percent: 11.82 },
      { name: "JavaScript", color: "#F1E05A", bytes: 100000, percent: 9.09 }
    ],
    calendar,
    streaks: {
      longestStreak: { count: 14, start: "2026-08-09", end: "2026-08-22" },
      currentStreak: { count: 4, start: "2026-12-13", end: "2026-12-16" },
      totalRange: {
        start: calendar.days[0]?.date || "2025-12-14",
        end: calendar.days[calendar.days.length - 1]?.date || "2026-12-16"
      }
    }
  };
}
