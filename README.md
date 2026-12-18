# Fantasy Monthly

Monthly roto standings for an ESPN fantasy basketball league. ESPN only shows season-long standings; this site re-ranks the league using one calendar month at a time, so the team that finishes last each month can take its punishment.

**Live site:** https://t-sang410.github.io/fantasy-monthly/

## What it shows

- A tab for each month of the season, plus a full-season tab.
- A **Daily** tab that ranks the league on a single day's stats. It opens on today; use Prev, Next or the date picker to move around. Each day has its own link, e.g. `#day-2026-12-16`.
- **Roto Standings**: points earned in each category (FG%, FT%, 3PM, REB, AST, STL, BLK, PTS) and the total.
- **Stats**: the raw numbers behind those points, plus games played.
- The last-place team is highlighted. The punishment banner only appears on month tabs: a finished month says "Punishment goes to"; the current month says "Currently in last place".
- Click a column header to sort by it; click **RK** to go back to rank order.
- Each month has its own link, e.g. `#2026-11` for November 2026.

## How the standings are worked out

1. For every day in the month, the site reads each team's lineup and that day's player stats from ESPN.
2. Only players in active lineup slots count. Bench and IR are ignored, as on ESPN.
3. Stats are added up across the month. FG% and FT% come from the month's total makes and attempts, not from averaging daily percentages.
4. Teams are ranked in each category. The best gets as many points as there are teams, the worst gets 1, and tied teams split the points.
5. The eight category scores are added up. Lowest total is last.

If two teams tie for last, both are flagged; there is no built-in tiebreak.

ESPN's season-long games-played limit is not applied per month.

## How it updates

There is no server and no scheduled job. Each time the page is opened or refreshed, the browser fetches the data from ESPN's public API and recalculates.

- Today and yesterday are fetched fresh on every load, so live games are included.
- Older days are saved in the browser (localStorage) after the first load, to keep later visits fast.
- The page does not refresh itself while open; reload to see new numbers.
- If ESPN corrects a stat more than two days after the game, clear the site's data in your browser to pick it up.

## Running it locally

It is plain HTML, CSS and JavaScript with no build step and no dependencies. Serve the folder with any static server:

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173.

## Tests and checks

Requires Node 20 or newer.

```bash
npm test
```

runs the unit tests for the ranking maths.

```bash
npm run verify
```

rebuilds the whole season day by day and confirms the totals match ESPN's own season totals for every team.

## Using it for another league or season

Edit `js/config.js`:

- `leagueId` and `seasonId`: from your league's ESPN URL.
- `seasonStartIso`: the date of the NBA season's opening night (ESPN's scoring period 1).

The league must be set to public on ESPN, and it must be a roto league using the eight categories above.

## Files

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Page and styling |
| `js/config.js` | League, season and season start date |
| `js/roto.js` | Summing stats, ranking and calendar maths |
| `js/espn.js` | Fetching from ESPN and browser caching |
| `js/app.js` | Tabs, tables and sorting |
| `test/roto.test.js` | Unit tests |
| `scripts/verify.mjs` | Check against ESPN's season totals |

## Disclaimer

This uses ESPN's unofficial fantasy API, which can change without notice. Not affiliated with or endorsed by ESPN.
