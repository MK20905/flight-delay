"""
data_prep.py - Clean the 2015 Kaggle/BTS flight data and build small aggregate
files for Tableau (View A) and D3 (Views B, C, D).

Usage:
    1. Put flights.csv, airlines.csv, airports.csv in data/raw/
       (from https://www.kaggle.com/datasets/usdot/flight-delays)
    2. Optional, to keep October: put L_AIRPORT_ID.csv and L_AIRPORT.csv in data/raw/
       (BTS TranStats lookup tables). Without them, October is dropped.
    3. python data_prep.py

Outputs:
    data/tableau_airports.csv     -> Tableau map (View A)
    web/data/airports.json        -> airport list for D3
    web/data/heat.csv             -> heatmap cube (View C) + cause sums by hour
    web/data/causes_week.csv      -> streamgraph cube (View D)
    web/data/routes_month.csv     -> route map cube by month (View B)
    web/data/routes_hour.csv      -> route map cube by hour (View B, used when hours are brushed)
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

RAW = Path("data/raw")
OUT_TABLEAU = Path("data")
OUT_WEB = Path("web/data")
TOP_AIRPORTS = 50      # airports kept by name in D3 cubes; the rest become "OTH"
TOP_ROUTES = 300       # routes drawn in the route map
DELAY_THRESHOLD = 15   # BTS definition of "delayed": arrival 15+ minutes late

CAUSES = ["AIR_SYSTEM_DELAY", "SECURITY_DELAY", "AIRLINE_DELAY",
          "LATE_AIRCRAFT_DELAY", "WEATHER_DELAY"]
CAUSE_SHORT = {"AIR_SYSTEM_DELAY": "nas", "SECURITY_DELAY": "security",
               "AIRLINE_DELAY": "carrier", "LATE_AIRCRAFT_DELAY": "late_aircraft",
               "WEATHER_DELAY": "weather"}

USECOLS = ["MONTH", "DAY", "DAY_OF_WEEK", "AIRLINE", "TAIL_NUMBER",
           "ORIGIN_AIRPORT", "DESTINATION_AIRPORT", "SCHEDULED_DEPARTURE",
           "ARRIVAL_DELAY", "DIVERTED", "CANCELLED"] + CAUSES


def load():
    print("Loading flights.csv (this takes ~1 minute for 5.8M rows)...")
    flights = pd.read_csv(
        RAW / "flights.csv", usecols=USECOLS,
        dtype={"ORIGIN_AIRPORT": str, "DESTINATION_AIRPORT": str,
               "AIRLINE": "category", "TAIL_NUMBER": str},
    )
    airlines = pd.read_csv(RAW / "airlines.csv")
    airports = pd.read_csv(RAW / "airports.csv")
    print(f"  {len(flights):,} flights, {len(airlines)} airlines, {len(airports)} airports")
    return flights, airlines, airports

def fix_october_codes(f):
    """In October 2015 the airport columns hold 5-digit BTS IDs instead of IATA codes."""
    numeric = f["ORIGIN_AIRPORT"].str.isdigit()
    n_bad = int(numeric.sum())
    if n_bad == 0:
        return f
    id_file, iata_file = RAW / "L_AIRPORT_ID.csv", RAW / "L_AIRPORT.csv"
    if id_file.exists() and iata_file.exists():
        # Both lookups share the "Description" text (e.g. "Atlanta, GA: Hartsfield-Jackson ...")
        ids = pd.read_csv(id_file, dtype={"Code": str})
        iata = pd.read_csv(iata_file)
        mapping = ids.merge(iata, on="Description", suffixes=("_id", "_iata"))
        mapping = dict(zip(mapping["Code_id"], mapping["Code_iata"]))
        for col in ["ORIGIN_AIRPORT", "DESTINATION_AIRPORT"]:
            f[col] = f[col].map(lambda c: mapping.get(c, c))
        still_bad = f["ORIGIN_AIRPORT"].str.isdigit() | f["DESTINATION_AIRPORT"].str.isdigit()
        print(f"  October codes: mapped {n_bad - int(still_bad.sum()):,}, dropping {int(still_bad.sum()):,} unmapped")
        return f[~still_bad]
    print(f"  October codes: lookup tables not found, dropping {n_bad:,} October rows")
    return f[~numeric]


def clean(f, airports):
    f = fix_october_codes(f)

    # Scheduled departure is stored as HHMM (e.g. 1435 = 2:35 pm)
    f["HOUR"] = (f["SCHEDULED_DEPARTURE"] // 100).astype(int) % 24

    # Date parts
    date = pd.to_datetime(dict(year=2015, month=f["MONTH"], day=f["DAY"]))
    f["WEEK"] = ((date.dt.dayofyear - 1) // 7 + 1).clip(upper=52).astype(int)  # 1..52 (Dec 31 joins week 52)
    f["DOW"] = f["DAY_OF_WEEK"].astype(int)                      # 1 = Monday .. 7 = Sunday

    # Status flags
    f["COMPLETED"] = ((f["CANCELLED"] == 0) & (f["DIVERTED"] == 0)).astype(int)
    f["DELAYED"] = ((f["COMPLETED"] == 1) & (f["ARRIVAL_DELAY"] >= DELAY_THRESHOLD)).astype(int)
    # Arrival delay only counts for completed flights
    f["ARR_DELAY_DONE"] = np.where(f["COMPLETED"] == 1, f["ARRIVAL_DELAY"], 0.0)

    # Delay-cause columns are only filled for flights 15+ min late. We only use those flights
    # for the cause analysis: the cause sums below add up minutes from rows that HAVE cause data.
    f["HAS_CAUSE"] = f[CAUSES].notna().any(axis=1).astype(int)
    # Blank = "no cause reported", so it adds 0 minutes to the sums (it is NOT counted as a 0-minute delay)
    f[CAUSES] = f[CAUSES].fillna(0)
    print(f"  flights with cause data: {f['HAS_CAUSE'].sum():,}")

    # Missing airport coordinates (a few small airports in airports.csv)
    missing = airports[airports["LATITUDE"].isna()]["IATA_CODE"].tolist()
    if missing:
        print(f"  Airports missing coordinates (fill manually in MANUAL_COORDS): {missing}")
    for code, (lat, lon) in MANUAL_COORDS.items():
        airports.loc[airports["IATA_CODE"] == code, ["LATITUDE", "LONGITUDE"]] = [lat, lon]
    return f, airports


# Known gaps in airports.csv; check these against an official source before using
MANUAL_COORDS = {
    "ECP": (30.3583, -85.7956),  # Northwest Florida Beaches Intl, Panama City FL
    "PBG": (44.6509, -73.4681),  # Plattsburgh Intl, NY
    "UST": (29.9592, -81.3398),  # Northeast Florida Regional, St. Augustine FL
}

def validate(f):
    print("\nValidation:")
    print(f"  flights: {len(f):,}")
    print(f"  airlines: {f['AIRLINE'].nunique()}")
    print(f"  months present: {sorted(f['MONTH'].unique().tolist())}")
    print(f"  cancelled rate: {f['CANCELLED'].mean():.2%}")
    done = f[f["COMPLETED"] == 1]
    print(f"  delay rate (15+ min, completed flights): {done['DELAYED'].mean():.2%}")
    top = f["ORIGIN_AIRPORT"].value_counts().head(5)
    print("  busiest origins:", ", ".join(f"{k} ({v:,})" for k, v in top.items()))


SUMS = dict(flights=("COMPLETED", "size"), completed=("COMPLETED", "sum"),
            delayed=("DELAYED", "sum"), delay_sum=("ARR_DELAY_DONE", "sum"))


def tableau_table(f, airlines, airports):
    g = (f.groupby(["ORIGIN_AIRPORT", "AIRLINE", "MONTH"], observed=True)
           .agg(**SUMS, cancelled=("CANCELLED", "sum")).reset_index())
    g = g.merge(airports, left_on="ORIGIN_AIRPORT", right_on="IATA_CODE", how="left")
    g = g.merge(airlines.rename(columns={"IATA_CODE": "AIRLINE", "AIRLINE": "AIRLINE_NAME"}),
                on="AIRLINE", how="left")
    g = g.rename(columns={"ORIGIN_AIRPORT": "airport_code", "AIRPORT": "airport_name",
                          "CITY": "city", "STATE": "state", "LATITUDE": "lat",
                          "LONGITUDE": "lon", "AIRLINE": "airline_code",
                          "AIRLINE_NAME": "airline", "MONTH": "month"})
    cols = ["airport_code", "airport_name", "city", "state", "lat", "lon", "airline_code",
            "airline", "month", "flights", "cancelled", "completed", "delayed", "delay_sum"]
    g[cols].to_csv(OUT_TABLEAU / "tableau_airports.csv", index=False)
    print(f"  tableau_airports.csv: {len(g):,} rows")


def web_tables(f, airlines, airports):
    top = f["ORIGIN_AIRPORT"].value_counts().head(TOP_AIRPORTS).index
    f["ORIGIN_G"] = np.where(f["ORIGIN_AIRPORT"].isin(top), f["ORIGIN_AIRPORT"], "OTH")
    cause_sums = {CAUSE_SHORT[c]: (c, "sum") for c in CAUSES}

    # airports.json (top airports with coordinates) + airline names
    ap = airports[airports["IATA_CODE"].isin(top)]
    vol = f["ORIGIN_AIRPORT"].value_counts()
    meta = {
        "airports": [dict(code=r.IATA_CODE, name=r.AIRPORT, city=r.CITY, state=r.STATE,
                          lat=round(float(r.LATITUDE), 4), lon=round(float(r.LONGITUDE), 4),
                          flights=int(vol.get(r.IATA_CODE, 0))) for r in ap.itertuples()],
        "airlines": dict(zip(airlines["IATA_CODE"], airlines["AIRLINE"])),
    }
    (OUT_WEB / "airports.json").write_text(json.dumps(meta))

    # View C cube: origin x airline x weekday x hour (+ cause sums so View D can follow a brush)
    heat = (f.groupby(["ORIGIN_G", "AIRLINE", "DOW", "HOUR"], observed=True)
              .agg(**SUMS, **cause_sums).reset_index())
    save(heat, "heat.csv")

    # View D cube: origin x airline x week, cause minutes
    weekly = (f.groupby(["ORIGIN_G", "AIRLINE", "WEEK"], observed=True)
                .agg(**cause_sums).reset_index())
    save(weekly, "causes_week.csv")

    # View B cubes: top routes between top airports
    r = f[f["ORIGIN_AIRPORT"].isin(top) & f["DESTINATION_AIRPORT"].isin(top)]
    top_routes = (r.groupby(["ORIGIN_AIRPORT", "DESTINATION_AIRPORT"]).size()
                    .nlargest(TOP_ROUTES).reset_index()[["ORIGIN_AIRPORT", "DESTINATION_AIRPORT"]])
    r = r.merge(top_routes, on=["ORIGIN_AIRPORT", "DESTINATION_AIRPORT"])
    keys = ["ORIGIN_AIRPORT", "DESTINATION_AIRPORT", "AIRLINE"]
    save(r.groupby(keys + ["MONTH"], observed=True).agg(**SUMS).reset_index(), "routes_month.csv")
    save(r.groupby(keys + ["HOUR"], observed=True).agg(**SUMS).reset_index(), "routes_hour.csv")


def save(df, name):
    df = df.rename(columns=lambda c: c.lower())
    df = df.rename(columns={"origin_g": "origin", "origin_airport": "origin",
                            "destination_airport": "dest"})
    num = df.select_dtypes("number").columns
    df[num] = df[num].round(0).astype(int)
    df.to_csv(OUT_WEB / name, index=False)
    kb = (OUT_WEB / name).stat().st_size / 1024
    print(f"  {name}: {len(df):,} rows, {kb:,.0f} KB")


# ---------------------------------------------------------------- main
if __name__ == "__main__":
    OUT_WEB.mkdir(parents=True, exist_ok=True)
    flights, airlines, airports = load()
    flights, airports = clean(flights, airports)
    validate(flights)
    print("\nWriting aggregates:")
    tableau_table(flights, airlines, airports)
    web_tables(flights, airlines, airports)
    print("\nDone. Open web/ with a local server: python -m http.server -d web 8000")
