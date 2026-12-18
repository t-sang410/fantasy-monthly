// Pure roto maths. No network, no DOM: used by the site, the tests and the verify script.

// Raw ESPN stat ids we accumulate per team.
export const STAT = { PTS: 0, BLK: 1, STL: 2, AST: 3, REB: 6, FGM: 13, FGA: 14, FTM: 15, FTA: 16, TPM: 17, GP: 42 };
const RAW_IDS = Object.values(STAT);

// Lineup slots that do not count towards team totals.
const BENCH_SLOT = 12;
const IR_SLOT = 13;

// The league's eight scoring categories, in ESPN's display order.
export const CATEGORIES = [
  { key: 'fgp', label: 'FG%', pct: true, value: (t) => ratio(t[STAT.FGM], t[STAT.FGA]) },
  { key: 'ftp', label: 'FT%', pct: true, value: (t) => ratio(t[STAT.FTM], t[STAT.FTA]) },
  { key: 'tpm', label: '3PM', value: (t) => t[STAT.TPM] },
  { key: 'reb', label: 'REB', value: (t) => t[STAT.REB] },
  { key: 'ast', label: 'AST', value: (t) => t[STAT.AST] },
  { key: 'stl', label: 'STL', value: (t) => t[STAT.STL] },
  { key: 'blk', label: 'BLK', value: (t) => t[STAT.BLK] },
  { key: 'pts', label: 'PTS', value: (t) => t[STAT.PTS] },
];

function ratio(made, attempted) {
  return attempted > 0 ? made / attempted : 0;
}

export function emptyTotals() {
  return Object.fromEntries(RAW_IDS.map((id) => [id, 0]));
}

export function addTotals(a, b) {
  const out = emptyTotals();
  for (const id of RAW_IDS) out[id] = (a?.[id] ?? 0) + (b?.[id] ?? 0);
  return out;
}

/**
 * Turn one ESPN `view=mRoster&scoringPeriodId=N` response into
 * { [teamId]: totals } for that single day, counting active slots only.
 */
export function extractDay(leagueJson, period) {
  const out = {};
  for (const team of leagueJson.teams ?? []) {
    const totals = emptyTotals();
    for (const entry of team.roster?.entries ?? []) {
      if (entry.lineupSlotId === BENCH_SLOT || entry.lineupSlotId === IR_SLOT) continue;
      const stats = entry.playerPoolEntry?.player?.stats ?? [];
      for (const line of stats) {
        // statSourceId 0 = actual (1 = projected); statSplitTypeId 5 = single scoring period.
        if (line.scoringPeriodId !== period || line.statSourceId !== 0 || line.statSplitTypeId !== 5) continue;
        for (const id of RAW_IDS) totals[id] += line.stats?.[id] ?? 0;
      }
    }
    out[team.id] = totals;
  }
  return out;
}

/** Sum a list of per-day maps ({teamId: totals}) into one map. */
export function sumDays(days) {
  const out = {};
  for (const day of days) {
    for (const [teamId, totals] of Object.entries(day)) {
      out[teamId] = addTotals(out[teamId], totals);
    }
  }
  return out;
}

/**
 * Rank teams roto-style.
 * Input: { [teamId]: totals }. Output: array sorted best first, each row
 * { teamId, totals, values: {cat: number}, points: {cat: number}, total, rank, isLast }.
 * Best in a category earns N points, worst earns 1; tied teams share the average.
 */
export function rankRoto(totalsByTeam) {
  const rows = Object.entries(totalsByTeam).map(([teamId, totals]) => ({
    teamId: Number(teamId),
    totals,
    values: Object.fromEntries(CATEGORIES.map((c) => [c.key, c.value(totals)])),
    points: {},
    total: 0,
  }));
  const n = rows.length;

  for (const cat of CATEGORIES) {
    const sorted = [...rows].sort((a, b) => b.values[cat.key] - a.values[cat.key]);
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && nearlyEqual(sorted[j + 1].values[cat.key], sorted[i].values[cat.key])) j++;
      // Positions i..j are tied: points for position p are n - p, so share the average.
      const shared = n - (i + j) / 2;
      for (let k = i; k <= j; k++) sorted[k].points[cat.key] = shared;
      i = j + 1;
    }
  }

  for (const row of rows) {
    row.total = CATEGORIES.reduce((sum, c) => sum + row.points[c.key], 0);
  }
  rows.sort((a, b) => b.total - a.total || a.teamId - b.teamId);

  const lowest = n ? rows[n - 1].total : 0;
  rows.forEach((row, idx) => {
    // Teams level on total share the same rank.
    row.rank = idx > 0 && rows[idx - 1].total === row.total ? rows[idx - 1].rank : idx + 1;
    // Nobody is "last" when every team is level (e.g. a day with no games).
    row.isLast = n > 1 && row.total === lowest && rows[0].total !== lowest;
  });
  return rows;
}

function nearlyEqual(a, b) {
  return Math.abs(a - b) < 1e-9;
}

// ---- Calendar helpers -------------------------------------------------------

/** ISO date (YYYY-MM-DD) of a scoring period, given the date of period 1. */
export function periodDate(period, seasonStartIso) {
  const [y, m, d] = seasonStartIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + period - 1)).toISOString().slice(0, 10);
}

/**
 * Group scoring periods first..last into calendar months.
 * Returns [{ key: 'YYYY-MM', periods: [..], complete: bool }], where `complete`
 * means every day of that month that belongs to the season has been played
 * (latestPeriod is the period currently in progress).
 */
export function groupByMonth({ firstPeriod, finalPeriod, latestPeriod, seasonStartIso }) {
  const months = new Map();
  for (let p = firstPeriod; p <= finalPeriod; p++) {
    const key = periodDate(p, seasonStartIso).slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(p);
  }
  const out = [];
  for (const [key, all] of months) {
    const periods = all.filter((p) => p <= latestPeriod);
    if (!periods.length) continue;
    out.push({ key, periods, complete: all[all.length - 1] < latestPeriod });
  }
  return out;
}
