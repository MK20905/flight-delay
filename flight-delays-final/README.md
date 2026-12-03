# Why Is My Flight Late? — DS 330 Final Project

Interactive dashboard of 2015 U.S. flight delays: Tableau map (View A) + D3.js route map,
heatmap, and streamgraph (Views B–D), all linked.

```
flight-delays/
├── data_prep.py        # clean + aggregate the Kaggle data (Python)
├── make_sample.py      # FAKE test data with the same columns (for testing only)
├── data/
│   ├── raw/            # put flights.csv, airlines.csv, airports.csv here
│   └── tableau_airports.csv   # created by data_prep.py -> open in Tableau
└── web/                # the dashboard (deploy this folder)
    ├── index.html, style.css
    ├── data/           # created by data_prep.py
    └── js/  main.js  state.js  utils.js  tableau.js  routes.js  heatmap.js  streamgraph.js  compare.js
```

## 1. Run the data pipeline

```bash
pip install pandas numpy
# download the 3 CSVs from https://www.kaggle.com/datasets/usdot/flight-delays into data/raw/
python data_prep.py
```

- Takes 1–2 minutes and ~2 GB of RAM. If your laptop struggles, run it in Google Colab.
- **October fix (optional):** October uses 5-digit airport IDs. To keep October, download the
  `L_AIRPORT_ID` and `L_AIRPORT` lookup tables from BTS TranStats as `data/raw/L_AIRPORT_ID.csv`
  and `data/raw/L_AIRPORT.csv`. Without them, October is dropped (the script tells you).
- Read the "Validation" printout and copy the numbers into your report.
- **Check the 3 airports in `MANUAL_COORDS`** against an official source before you rely on them.
- No data yet? `python make_sample.py` creates FAKE data so you can test everything. Never report those numbers.

## 2. View the D3 dashboard locally

```bash
python -m http.server 8000 -d web
# open http://localhost:8000
```

(Opening index.html by double-click will not work; browsers block loading CSVs from file://.)

## 3. Build the Tableau map (View A)

1. Tableau Desktop → Connect → Text file → `data/tableau_airports.csv`.
2. Create calculated fields:
   - `Delay Rate` = `SUM([delayed]) / SUM([completed])`
   - `Avg Arrival Delay` = `SUM([delay_sum]) / SUM([completed])`
   - `Cancellation Rate` = `SUM([cancelled]) / SUM([flights])`
3. Set `lat` → Geographic Role → Latitude, `lon` → Longitude. Drag `lon` to Columns, `lat` to Rows
   (as Dimensions, or AVG).
4. Drag `airport_code` and `airport_name` to Detail. Marks type: Circle.
5. Size = `SUM(flights)`; Color = `Delay Rate` (Orange-Red sequential); Tooltip = name, flights,
   Delay Rate, Avg Arrival Delay, Cancellation Rate.
6. Filters: add `airline` (show as single-value dropdown) and `month` (show as slider).
   **Keep the field named `airline`**, because the web page filters it by that name.
7. Name the sheet `AirportMap`. File → Save to Tableau Public.
8. Copy the share URL (looks like `https://public.tableau.com/views/FlightDelays2015/AirportMap`)
   and paste it into `url:` in `web/js/tableau.js`.

Clicking an airport in the Tableau map now filters Views B–D, and the page's Airline dropdown
filters the Tableau map. If the link misbehaves, the Airport dropdown at the top works as a fallback.

## 4. Publish with GitHub Pages

Push the repo → Settings → Pages → deploy from branch, folder `/docs` after copying the contents of `web/` into `docs/` (or upload the contents of `web/` to the repository root and select `/(root)`). Your dashboard will be at `https://<username>.github.io/<repo>/`.

## How the linking works

All views share one `state` object (`js/state.js`): `airport`, `airline`, `slot` (brushed hours),
`month`. Any interaction calls `setState()`, and every view re-renders from the shared state.

| Interaction | Effect |
| --- | --- |
| Click airport (A, B, or dropdown) | B highlights its routes; C and D show only its departures |
| Brush hours in C | B shows routes in those hours; D switches to an hour axis for that block |
| Airline dropdown or bar in D | B–D and Tableau filter to that airline; E uses independent airline picks |
| Month slider / Play in B | Animates the route network month by month |
| Two dropdowns in View E | Compare two airlines: delay rate by hour + cause mix (follows airport and brushed weekdays) |
| Reset | Clears shared filters; local view controls remain independent |

Note: View D's airline bars ignore the airline filter on purpose, so airlines can be compared.

## Final release notes
The included aggregates cover 5,332,914 flights (January–September and November–December 2015). October airport identifiers were inconsistent and excluded. Weekly streamgraph also omits weeks 40–44 because they overlap October; other views retain the available days in those weeks. Route brushing uses hours only; comparison brushing uses weekdays only. The route month slider affects only the route view. Tableau has its own month filter. Do not run make_sample.py over real raw data.

To run the included aggregates, no Python packages or raw CSVs are needed: `python3 -m http.server 8001 -d web`.
For GitHub Pages, upload the CONTENTS of web/ to the repository root, then select Settings > Pages > Deploy from a branch > main > /(root). External CDN and Tableau Public access are required.
