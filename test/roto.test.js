import test from 'node:test';
import assert from 'node:assert/strict';
import { STAT, emptyTotals, extractDay, sumDays, rankRoto, periodDate, groupByMonth } from '../js/roto.js';

const totals = (over) => ({ ...emptyTotals(), ...over });

test('extractDay counts active slots only, for the requested day', () => {
  const line = (period, pts, split = 5, source = 0) => ({
    scoringPeriodId: period, statSourceId: source, statSplitTypeId: split, stats: { 0: pts, 13: 1, 14: 2 },
  });
  const player = (slot, stats) => ({ lineupSlotId: slot, playerPoolEntry: { player: { stats } } });
  const json = {
    teams: [{
      id: 7,
      roster: { entries: [
        player(0, [line(40, 10), line(39, 99)]),   // starter: counts day 40 only
        player(12, [line(40, 20)]),                // bench
        player(13, [line(40, 30)]),                // IR
        player(11, [line(40, 5), line(40, 50, 5, 1), line(40, 70, 0)]), // projected + season split ignored
        player(4, []),                             // no game
      ] },
    }],
  };
  const day = extractDay(json, 40);
  assert.equal(day[7][STAT.PTS], 15);
  assert.equal(day[7][STAT.FGM], 2);
  assert.equal(day[7][STAT.FGA], 4);
});

test('sumDays adds across days and tolerates a team missing on a day', () => {
  const out = sumDays([
    { 1: totals({ [STAT.PTS]: 10 }), 2: totals({ [STAT.PTS]: 1 }) },
    { 1: totals({ [STAT.PTS]: 5 }) },
  ]);
  assert.equal(out[1][STAT.PTS], 15);
  assert.equal(out[2][STAT.PTS], 1);
});

test('rankRoto gives N..1 per category and flags the lowest total', () => {
  const rows = rankRoto({
    1: totals({ [STAT.PTS]: 300, [STAT.REB]: 30, [STAT.AST]: 30, [STAT.STL]: 30, [STAT.BLK]: 30, [STAT.TPM]: 30, [STAT.FGM]: 5, [STAT.FGA]: 10, [STAT.FTM]: 9, [STAT.FTA]: 10 }),
    2: totals({ [STAT.PTS]: 200, [STAT.REB]: 20, [STAT.AST]: 20, [STAT.STL]: 20, [STAT.BLK]: 20, [STAT.TPM]: 20, [STAT.FGM]: 4, [STAT.FGA]: 10, [STAT.FTM]: 8, [STAT.FTA]: 10 }),
    3: totals({ [STAT.PTS]: 100, [STAT.REB]: 10, [STAT.AST]: 10, [STAT.STL]: 10, [STAT.BLK]: 10, [STAT.TPM]: 10, [STAT.FGM]: 3, [STAT.FGA]: 10, [STAT.FTM]: 7, [STAT.FTA]: 10 }),
  });
  assert.deepEqual(rows.map((r) => r.teamId), [1, 2, 3]);
  assert.deepEqual(rows.map((r) => r.total), [24, 16, 8]);
  assert.deepEqual(rows.map((r) => r.rank), [1, 2, 3]);
  assert.deepEqual(rows.map((r) => r.isLast), [false, false, true]);
});

test('rankRoto splits points between tied teams', () => {
  const rows = rankRoto({
    1: totals({ [STAT.PTS]: 100 }),
    2: totals({ [STAT.PTS]: 100 }),
    3: totals({ [STAT.PTS]: 50 }),
  });
  const byId = Object.fromEntries(rows.map((r) => [r.teamId, r]));
  assert.equal(byId[1].points.pts, 2.5);
  assert.equal(byId[2].points.pts, 2.5);
  assert.equal(byId[3].points.pts, 1);
  // Every other category is a three-way tie at zero: (3+2+1)/3 = 2 each.
  assert.equal(byId[3].points.reb, 2);
  assert.equal(byId[1].rank, byId[2].rank);
});

test('percentages use summed makes and attempts', () => {
  const summed = sumDays([
    { 1: totals({ [STAT.FGM]: 1, [STAT.FGA]: 1 }) },   // 100% on one shot
    { 1: totals({ [STAT.FGM]: 0, [STAT.FGA]: 9 }) },   // 0% on nine
  ]);
  const [row] = rankRoto(summed);
  assert.equal(row.values.fgp, 0.1);
});

test('periodDate maps scoring periods to calendar dates', () => {
  assert.equal(periodDate(1, '2026-10-20'), '2026-10-20');
  assert.equal(periodDate(43, '2026-10-20'), '2026-12-01');
  assert.equal(periodDate(74, '2026-10-20'), '2027-01-01');
});

test('groupByMonth splits periods by month and marks finished months', () => {
  const months = groupByMonth({ firstPeriod: 32, finalPeriod: 174, latestPeriod: 58, seasonStartIso: '2026-10-20' });
  assert.deepEqual(months.map((m) => m.key), ['2026-11', '2026-12']);
  assert.deepEqual([months[0].periods[0], months[0].periods.at(-1)], [32, 42]);
  assert.equal(months[0].complete, true);
  assert.deepEqual([months[1].periods[0], months[1].periods.at(-1)], [43, 58]);
  assert.equal(months[1].complete, false);
});

test('nobody is flagged last when every team is level', () => {
  const rows = rankRoto({ 1: totals({}), 2: totals({}), 3: totals({}) });
  assert.deepEqual(rows.map((r) => r.isLast), [false, false, false]);
  assert.deepEqual(rows.map((r) => r.rank), [1, 1, 1]);
});
