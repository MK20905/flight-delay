"""
make_sample.py - Generate a FAKE dataset with the same columns as the Kaggle files,
so you can test the pipeline and the dashboard before downloading the real data.
Never use these numbers in your report.

    python make_sample.py      (writes data/raw/flights.csv, airlines.csv, airports.csv)
"""
from pathlib import Path

import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
RAW = Path("data/raw")
RAW.mkdir(parents=True, exist_ok=True)

airlines = pd.DataFrame({
    "IATA_CODE": ["AA", "DL", "UA", "WN", "B6", "AS", "NK"],
    "AIRLINE": ["American Airlines Inc.", "Delta Air Lines Inc.", "United Air Lines Inc.",
                "Southwest Airlines Co.", "JetBlue Airways", "Alaska Airlines Inc.",
                "Spirit Air Lines"],
})
airports = pd.DataFrame([
    ("ATL", "Hartsfield-Jackson Atlanta Intl", "Atlanta", "GA", 33.64, -84.43),
    ("ORD", "Chicago O'Hare Intl", "Chicago", "IL", 41.98, -87.90),
    ("DFW", "Dallas/Fort Worth Intl", "Dallas-Fort Worth", "TX", 32.90, -97.04),
    ("DEN", "Denver Intl", "Denver", "CO", 39.86, -104.67),
    ("LAX", "Los Angeles Intl", "Los Angeles", "CA", 33.94, -118.41),
    ("SFO", "San Francisco Intl", "San Francisco", "CA", 37.62, -122.37),
    ("JFK", "John F. Kennedy Intl", "New York", "NY", 40.64, -73.78),
    ("LGA", "LaGuardia", "New York", "NY", 40.78, -73.87),
    ("SEA", "Seattle-Tacoma Intl", "Seattle", "WA", 47.45, -122.31),
    ("MIA", "Miami Intl", "Miami", "FL", 25.79, -80.29),
    ("BOS", "Logan Intl", "Boston", "MA", 42.36, -71.01),
    ("PHX", "Phoenix Sky Harbor Intl", "Phoenix", "AZ", 33.43, -112.01),
    ("IAH", "George Bush Intercontinental", "Houston", "TX", 29.98, -95.34),
    ("MSP", "Minneapolis-St Paul Intl", "Minneapolis", "MN", 44.88, -93.22),
    ("ANC", "Ted Stevens Anchorage Intl", "Anchorage", "AK", 61.17, -149.99),
    ("HNL", "Honolulu Intl", "Honolulu", "HI", 21.32, -157.92),
], columns=["IATA_CODE", "AIRPORT", "CITY", "STATE", "LATITUDE", "LONGITUDE"])
airports["COUNTRY"] = "USA"

N = 300_000
codes = airports["IATA_CODE"].to_numpy()
weights = np.linspace(3, 1, len(codes)); weights /= weights.sum()
origin = rng.choice(codes, N, p=weights)
dest = rng.choice(codes, N, p=weights)
for _ in range(5):  # re-draw destinations that equal the origin
    same = origin == dest
    dest[same] = rng.choice(codes, same.sum(), p=weights)
keep = origin != dest
origin, dest = origin[keep], dest[keep]
N = len(origin)

dates = pd.Timestamp("2015-01-01") + pd.to_timedelta(rng.integers(0, 365, N), unit="D")
hour = rng.choice(np.arange(5, 24), N)
minute = rng.choice([0, 15, 30, 45], N)
month = dates.month.to_numpy()

# Delay grows through the day and in winter/summer (fake pattern for testing)
base = 2 * (hour - 5) + np.where(np.isin(month, [1, 2, 6, 7, 12]), 12, 0)
arr_delay = rng.normal(base - 10, 25, N).round()
cancelled = (rng.random(N) < 0.015).astype(int)
diverted = ((rng.random(N) < 0.003) & (cancelled == 0)).astype(int)
arr_delay = np.where((cancelled == 1) | (diverted == 1), np.nan, arr_delay)

flights = pd.DataFrame({
    "YEAR": 2015, "MONTH": month, "DAY": dates.day, "DAY_OF_WEEK": dates.dayofweek + 1,
    "AIRLINE": rng.choice(airlines["IATA_CODE"], N), "FLIGHT_NUMBER": rng.integers(1, 6000, N),
    "TAIL_NUMBER": "N" + pd.Series(rng.integers(100, 999, N)).astype(str),
    "ORIGIN_AIRPORT": origin, "DESTINATION_AIRPORT": dest,
    "SCHEDULED_DEPARTURE": hour * 100 + minute,
    "ARRIVAL_DELAY": arr_delay, "DIVERTED": diverted, "CANCELLED": cancelled,
})
late = flights["ARRIVAL_DELAY"] >= 15
shares = rng.dirichlet([3, 0.1, 3, 4, 1], N)
for i, c in enumerate(["AIR_SYSTEM_DELAY", "SECURITY_DELAY", "AIRLINE_DELAY",
                       "LATE_AIRCRAFT_DELAY", "WEATHER_DELAY"]):
    flights[c] = np.where(late, (flights["ARRIVAL_DELAY"] * shares[:, i]).round(), np.nan)

flights.to_csv(RAW / "flights.csv", index=False)
airlines.to_csv(RAW / "airlines.csv", index=False)
airports.to_csv(RAW / "airports.csv", index=False)
print(f"Wrote FAKE sample: {N:,} flights to {RAW}/")
