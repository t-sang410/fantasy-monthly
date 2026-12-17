// League to show. Change these three values to point the site at another season or league.
export const CONFIG = {
  leagueId: 736358590,
  seasonId: 2027,
  // Calendar date of ESPN scoring period 1 (NBA opening night) for this season.
  seasonStartIso: '2026-10-20',
};

export function leagueUrl({ leagueId, seasonId }, params) {
  const base = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${seasonId}/segments/0/leagues/${leagueId}`;
  return `${base}?${params}`;
}
