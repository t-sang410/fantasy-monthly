import { CONFIG } from './config.js';
import { CATEGORIES, STAT, groupByMonth, periodDate, rankRoto, sumDays } from './roto.js';
import { loadDays, loadLeague } from './espn.js';

const $ = (id) => document.getElementById(id);
const SEASON_KEY = 'season';
const DAY_KEY = 'day';

let league;
let views = []; // [{ key, label, periods, complete }]
let rows = [];  // ranked rows for the selected view
// Both tables start in rank order (best first); null key means "by rank".
const RANK_SORT = { key: null, dir: 1 };
const sort = { points: { ...RANK_SORT }, stats: { ...RANK_SORT } };
let loadToken = 0;

init().catch(showError);

async function init() {
  league = await loadLeague();
  document.title = `${league.name} – Monthly Standings`;
  $('league-name').textContent = league.name;
  $('espn-link').href = `https://fantasy.espn.com/basketball/league/standings?leagueId=${CONFIG.leagueId}&seasonId=${CONFIG.seasonId}`;

  const months = groupByMonth({ ...league, seasonStartIso: CONFIG.seasonStartIso });
  views = months.map((m) => ({ ...m, label: monthLabel(m.key) }));
  views.push({
    key: SEASON_KEY,
    label: 'Full season',
    periods: months.flatMap((m) => m.periods),
    complete: league.latestPeriod >= league.finalPeriod && months.every((m) => m.complete),
  });

  renderTabs();
  setUpDayNav();
  window.addEventListener('hashchange', () => select(currentView()));
  await select(currentView());
}

function currentView() {
  const fromHash = location.hash.slice(1);
  if (fromHash === DAY_KEY || fromHash.startsWith(`${DAY_KEY}-`)) return dayView(fromHash.slice(DAY_KEY.length + 1));
  // Default: the month in progress (the last calendar month in the list).
  return views.find((v) => v.key === fromHash) ?? views[views.length - 2] ?? views[0];
}

// ---- Daily view ---------------------------------------------------------------

const isoOf = (period) => periodDate(period, CONFIG.seasonStartIso);

/** Scoring period for an ISO date, clamped to the days played so far. Bad input means today. */
function periodOf(iso) {
  const ms = Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${CONFIG.seasonStartIso}T00:00:00Z`);
  const period = Number.isFinite(ms) ? Math.round(ms / 86400000) + 1 : league.latestPeriod;
  return Math.min(Math.max(period, league.firstPeriod), league.latestPeriod);
}

function dayView(iso) {
  const period = periodOf(iso);
  const [y, m, d] = isoOf(period).split('-').map(Number);
  return {
    key: DAY_KEY,
    isDay: true,
    period,
    label: new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
    periods: [period],
    complete: period < league.latestPeriod,
  };
}

function goToDay(period) {
  location.hash = `${DAY_KEY}-${isoOf(Math.min(Math.max(period, league.firstPeriod), league.latestPeriod))}`;
}

function setUpDayNav() {
  const picker = $('day-picker');
  picker.min = isoOf(league.firstPeriod);
  picker.max = isoOf(league.latestPeriod);
  picker.addEventListener('change', () => { if (picker.value) goToDay(periodOf(picker.value)); });
  $('day-prev').addEventListener('click', () => goToDay(periodOf(picker.value) - 1));
  $('day-next').addEventListener('click', () => goToDay(periodOf(picker.value) + 1));
}

function renderDayNav(view) {
  $('day-nav').hidden = !view.isDay;
  if (!view.isDay) return;
  $('day-picker').value = isoOf(view.period);
  $('day-prev').disabled = view.period <= league.firstPeriod;
  $('day-next').disabled = view.period >= league.latestPeriod;
}

function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function renderTabs() {
  const nav = $('tabs');
  nav.replaceChildren(
    ...[...views, { key: DAY_KEY, label: 'Daily' }].map((v) => {
      const a = document.createElement('a');
      a.href = `#${v.key}`;
      a.textContent = v.label;
      a.dataset.key = v.key;
      a.className = 'tab';
      return a;
    }),
  );
}

async function select(view) {
  const token = ++loadToken;
  for (const tab of $('tabs').children) tab.classList.toggle('active', tab.dataset.key === view.key);

  $('error').hidden = true;
  $('content').hidden = true;
  $('loading').hidden = false;
  setProgress(0, view.periods.length);

  try {
    const days = await loadDays(view.periods, league.latestPeriod, (done, total) => {
      if (token === loadToken) setProgress(done, total);
    });
    if (token !== loadToken) return; // a newer selection took over
    rows = rankRoto(sumDays(days));
    renderView(view);
    $('loading').hidden = true;
    $('content').hidden = false;
  } catch (err) {
    if (token === loadToken) showError(err);
  }
}

function setProgress(done, total) {
  $('progress-text').textContent = `Loading day ${Math.min(done + 1, total)} of ${total} from ESPN…`;
  $('progress-bar').style.width = `${total ? (done / total) * 100 : 0}%`;
}

function showError(err) {
  console.error(err);
  $('loading').hidden = true;
  $('content').hidden = true;
  $('error').hidden = false;
  $('error').textContent = `Couldn't load stats from ESPN (${err.message}). Try refreshing in a minute.`;
}

function renderView(view) {
  const from = dayLabel(periodDate(view.periods[0], CONFIG.seasonStartIso));
  const to = dayLabel(periodDate(view.periods[view.periods.length - 1], CONFIG.seasonStartIso));
  $('view-title').textContent = view.label;
  const noGames = rows.every((r) => r.totals[STAT.GP] === 0);
  $('view-range').textContent = view.isDay
    ? (noGames ? (view.complete ? 'No games counted for any team on this day' : 'No games counted yet today') : (view.complete ? 'Single day' : 'Single day · in progress, includes live games'))
    : `${from} – ${to} · ${view.periods.length} days${view.complete ? '' : ' · in progress, includes today’s live games'}`;
  renderDayNav(view);
  $('status').textContent = view.complete ? 'Final' : 'In progress';
  $('status').className = `pill ${view.complete ? 'final' : 'live'}`;

  const losers = rows.filter((r) => r.isLast).map((r) => league.teams[r.teamId]?.name ?? `Team ${r.teamId}`);
  const isMonth = view.key !== SEASON_KEY && !view.isDay;
  $('loser').hidden = !isMonth;
  if (isMonth) {
    $('loser-label').textContent = view.complete
      ? (losers.length > 1 ? 'Tied for last – punishment pending a tiebreak' : 'Punishment goes to')
      : 'Currently in last place';
    $('loser-name').textContent = losers.join(' & ');
  }

  // Every month opens in rank order, whatever was sorted before.
  sort.points = { ...RANK_SORT };
  sort.stats = { ...RANK_SORT };
  renderTable('points');
  renderTable('stats');
}

// ---- Tables -----------------------------------------------------------------

const fmtPoints = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const fmtPct = (n) => n.toFixed(4).replace(/^0/, '');
const fmtCount = (n) => Math.round(n).toLocaleString('en-US');

function columns(kind) {
  if (kind === 'points') {
    return [
      ...CATEGORIES.map((c) => ({ key: c.key, label: c.label, get: (r) => r.points[c.key], fmt: fmtPoints })),
      { key: 'total', label: 'TOT', get: (r) => r.total, fmt: fmtPoints, strong: true },
    ];
  }
  return [
    ...CATEGORIES.map((c) => ({ key: c.key, label: c.label, get: (r) => r.values[c.key], fmt: c.pct ? fmtPct : fmtCount })),
    { key: 'gp', label: 'GP', get: (r) => r.totals[STAT.GP], fmt: fmtCount, muted: true },
  ];
}

function renderTable(kind) {
  const cols = columns(kind);
  const state = sort[kind];
  const sortCol = cols.find((c) => c.key === state.key);
  const byRank = (a, b) => (a.rank - b.rank || a.teamId - b.teamId) * (sortCol ? 1 : state.dir);
  const sorted = [...rows].sort((a, b) =>
    sortCol ? (sortCol.get(a) - sortCol.get(b)) * state.dir || byRank(a, b) : byRank(a, b),
  );

  const table = $(`${kind}-table`);
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  // RK sorts by rank: best first, then reversed on a second click.
  const headers = [{ key: null, label: 'RK', cls: 'rk sortable', firstDir: 1 }, ...cols.map((c) => ({ ...c, cls: 'num sortable', firstDir: -1 }))];
  for (const col of headers) {
    const cell = th(col.label, col.cls);
    if (state.key === col.key) cell.classList.add('sorted', state.dir < 0 ? 'desc' : 'asc');
    cell.tabIndex = 0;
    cell.setAttribute('role', 'button');
    cell.title = col.key === null ? 'Sort by rank' : `Sort by ${col.label}`;
    const activate = () => {
      sort[kind] = { key: col.key, dir: state.key === col.key ? -state.dir : col.firstDir };
      renderTable(kind);
    };
    cell.addEventListener('click', activate);
    cell.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
    headRow.append(cell);
    if (col.key === null) headRow.append(th('Team', 'team'));
  }
  thead.append(headRow);

  const tbody = document.createElement('tbody');
  for (const row of sorted) {
    const tr = document.createElement('tr');
    if (row.isLast) tr.className = 'last-place';
    tr.append(td(String(row.rank), 'rk'), teamCell(league.teams[row.teamId], row));
    for (const col of cols) {
      const cls = ['num'];
      if (col.strong) cls.push('strong');
      if (col.muted) cls.push('muted');
      if (state.key === col.key) cls.push('sorted');
      tr.append(td(col.fmt(col.get(row)), cls.join(' ')));
    }
    tbody.append(tr);
  }
  table.replaceChildren(thead, tbody);
}

function th(text, cls) {
  const el = document.createElement('th');
  el.textContent = text;
  el.className = cls;
  el.scope = 'col';
  return el;
}

function td(text, cls) {
  const el = document.createElement('td');
  el.textContent = text;
  el.className = cls;
  return el;
}

function teamCell(team, row) {
  const el = document.createElement('td');
  el.className = 'team';
  const inner = document.createElement('div');
  inner.className = 'team-inner';
  if (team?.logo) {
    const img = document.createElement('img');
    img.src = team.logo;
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove());
    inner.append(img);
  }
  const name = document.createElement('span');
  name.className = 'team-name';
  name.textContent = team?.name ?? `Team ${row.teamId}`;
  inner.append(name);
  if (row.isLast) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = 'Last';
    inner.append(tag);
  }
  el.append(inner);
  return el;
}
