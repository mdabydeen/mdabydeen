#!/usr/bin/env node
// Pull the viewer's contribution calendar via the GraphQL API and rewrite the
// managed block in README.md. Run by .github/workflows/contribution-stats.yml.
const token = process.env.GH_TOKEN;
if (!token) { console.error('GH_TOKEN is required'); process.exit(1); }

const now = new Date();
const year = now.getUTCFullYear();
const from = `${year}-01-01T00:00:00Z`;
const to = `${year}-12-31T23:59:59Z`;
const query = `query($from: DateTime, $to: DateTime) {
  viewer {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ query, variables: { from, to } }),
});
const body = await res.json();
if (body.errors) { console.error(JSON.stringify(body.errors, null, 2)); process.exit(1); }
const cal = body.data?.viewer?.contributionsCollection?.contributionCalendar;
if (!cal) { console.error('no contributionCalendar in response'); process.exit(1); }

const days = cal.weeks.flatMap(w => w.contributionDays).sort((a, b) => a.date.localeCompare(b.date));

// Longest run of consecutive days with >= 1 contribution.
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }

// Current streak: consecutive days back from the latest day (skip a zero-count today).
let current = 0;
let i = days.length - 1;
if (days[i]?.contributionCount === 0) i -= 1;
for (; i >= 0; i--) {
  if (days[i].contributionCount > 0) current++; else break;
}

const total = cal.totalContributions;
const fmt = n => n.toLocaleString('en-US');
const block = `<!-- CONTRIBUTION-STATS:START -->
| This year | Current streak | Longest streak |
| --- | --- | --- |
| ${fmt(total)} | ${fmt(current)} days | ${fmt(longest)} days |

Contributions and streaks from the [contribution graph](https://github.com/mdabydeen?tab=overview), refreshed by the [contribution-stats workflow](.github/workflows/contribution-stats.yml) on a daily schedule.
<!-- CONTRIBUTION-STATS:END -->`;

const readme = await import('node:fs/promises').then(fs => fs.readFile('README.md', 'utf8'));
const START = '<!-- CONTRIBUTION-STATS:START -->';
const END = '<!-- CONTRIBUTION-STATS:END -->';
const start = readme.indexOf(START);
const end = readme.indexOf(END);
if (start === -1 || end === -1) { console.error('managed block not found in README.md'); process.exit(1); }
const updated = readme.slice(0, start) + block + readme.slice(end + END.length);
await import('node:fs/promises').then(fs => fs.writeFile('README.md', updated));
console.log(`total=${total} current=${current} longest=${longest}`);
