// Talks to ESPN's public fantasy API and caches finished days in the browser.
import { CONFIG, leagueUrl } from './config.js';
import { extractDay } from './roto.js';

const CACHE_PREFIX = `fm:v1:${CONFIG.leagueId}:${CONFIG.seasonId}:`;
// Days this recent are refetched every time, in case ESPN issues stat corrections.
const FRESH_DAYS = 2;
const CONCURRENCY = 4;

async function get(params) {
  const res = await fetch(leagueUrl(CONFIG, params), { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`ESPN returned ${res.status}`);
  return res.json();
}

/** League name, teams and the season's scoring-period range. */
export async function loadLeague() {
  const json = await get('view=mTeam&view=mStatus&view=mSettings');
  const status = json.status;
  return {
    name: json.settings?.name ?? 'Fantasy League',
    firstPeriod: status.firstScoringPeriod,
    finalPeriod: status.finalScoringPeriod,
    latestPeriod: Math.min(status.latestScoringPeriod, status.finalScoringPeriod),
    teams: Object.fromEntries(
      json.teams.map((t) => [t.id, { id: t.id, name: t.name ?? `Team ${t.id}`, abbrev: t.abbrev ?? '', logo: t.logo ?? '' }]),
    ),
  };
}

function readCache(period) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + period);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(period, day) {
  try {
    localStorage.setItem(CACHE_PREFIX + period, JSON.stringify(day));
  } catch {
    // Storage full or blocked: the site still works, just without the cache.
  }
}

async function loadDay(period, latestPeriod) {
  const cacheable = period <= latestPeriod - FRESH_DAYS;
  if (cacheable) {
    const hit = readCache(period);
    if (hit) return hit;
  }
  const day = extractDay(await get(`view=mRoster&scoringPeriodId=${period}`), period);
  if (cacheable) writeCache(period, day);
  return day;
}

/** Load per-team totals for each period. Calls onProgress(done, total) as days arrive. */
export async function loadDays(periods, latestPeriod, onProgress = () => {}) {
  const results = new Array(periods.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < periods.length) {
      const i = next++;
      results[i] = await loadDay(periods[i], latestPeriod);
      onProgress(++done, periods.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, periods.length) }, worker));
  return results;
}
