// Checks our day-by-day rebuild against ESPN's own season totals.
// Run: node scripts/verify.mjs
import { CONFIG, leagueUrl } from '../js/config.js';
import { STAT, extractDay, sumDays } from '../js/roto.js';

const get = async (params) => {
  const res = await fetch(leagueUrl(CONFIG, params));
  if (!res.ok) throw new Error(`ESPN returned ${res.status} for ${params}`);
  return res.json();
};

const league = await get('view=mTeam&view=mStatus&view=mStandings');
const first = league.status.firstScoringPeriod;
const latest = Math.min(league.status.latestScoringPeriod, league.status.finalScoringPeriod);

const days = [];
for (let p = first; p <= latest; p++) {
  days.push(extractDay(await get(`view=mRoster&scoringPeriodId=${p}`), p));
}

// ESPN's season totals leave out the day in progress until its nightly update,
// so they should equal our sum either with or without the latest period.
function countMismatches(ours, log) {
  let n = 0;
  for (const team of league.teams) {
    for (const [name, id] of Object.entries(STAT)) {
      const a = ours[team.id]?.[id] ?? 0;
      const b = team.valuesByStat?.[id] ?? 0;
      if (a !== b) {
        n++;
        if (log) console.log(`MISMATCH ${team.name} ${name}: ours ${a}, ESPN ${b}`);
      }
    }
  }
  return n;
}

const withoutToday = countMismatches(sumDays(days.slice(0, -1)), false);
const withToday = countMismatches(sumDays(days), false);
const checks = league.teams.length * Object.keys(STAT).length;
if (withoutToday === 0) {
  console.log(`OK: periods ${first}-${latest - 1} match ESPN's season totals (${checks} values; today's games not yet in ESPN's totals)`);
} else if (withToday === 0) {
  console.log(`OK: periods ${first}-${latest} match ESPN's season totals (${checks} values)`);
} else {
  countMismatches(sumDays(days.slice(0, -1)), true);
  console.log(`FAILED: ${withoutToday} of ${checks} values differ from ESPN`);
  process.exit(1);
}
