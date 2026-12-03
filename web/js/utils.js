export const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const hourLabel = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? "a" : "p");
export const pct = d3.format(".1%");
export const num = d3.format(",");
export const short = d3.format(".3~s");

// Delay causes in the BTS data (column names come from data_prep.py)
export const CAUSES = [
  { key: "late_aircraft", label: "Late aircraft" },
  { key: "carrier", label: "Airline (carrier)" },
  { key: "nas", label: "Air traffic system (NAS)" },
  { key: "weather", label: "Weather" },
  { key: "security", label: "Security" },
];
export const causeColor = d3.scaleOrdinal(
  CAUSES.map((c) => c.key),
  ["#e15759", "#4e79a7", "#f28e2b", "#59a14f", "#b07aa1"]
);

// One sequential color scale for "delay rate", shared by Views B and C
export function delayColor(rates) {
  const sorted = rates.filter((d) => d != null && isFinite(d)).sort(d3.ascending);
  const lo = d3.quantileSorted(sorted, 0.05) ?? 0;
  const hi = d3.quantileSorted(sorted, 0.95) ?? 0.5;
  return d3.scaleSequential(d3.interpolateYlOrRd).domain([lo, hi > lo ? hi : lo + 0.01]).clamp(true);
}

// Small gradient legend for a sequential scale
export function colorLegend(g, scale, { width = 160, title = "Delay rate" } = {}) {
  g.selectAll("*").remove();
  const id = "grad-" + Math.random().toString(36).slice(2);
  const [lo, hi] = scale.domain();
  const grad = g.append("defs").append("linearGradient").attr("id", id);
  d3.range(0, 1.01, 0.1).forEach((t) =>
    grad.append("stop").attr("offset", t).attr("stop-color", scale(lo + t * (hi - lo))));
  g.append("text").attr("class", "legend-title").attr("y", -6).text(title);
  g.append("rect").attr("width", width).attr("height", 10).attr("fill", `url(#${id})`);
  g.append("text").attr("class", "tick-label").attr("y", 24).text(pct(lo));
  g.append("text").attr("class", "tick-label").attr("x", width).attr("y", 24)
    .attr("text-anchor", "end").text(pct(hi) + "+");
}

// One shared tooltip
const tip = d3.select("body").append("div").attr("class", "tooltip").style("opacity", 0);
export function showTip(event, html) {
  tip.html(html).style("opacity", 1);
  const { innerWidth: w } = window;
  const x = event.pageX + 14, y = event.pageY + 14;
  const box = tip.node().getBoundingClientRect();
  tip.style("left", (x + box.width > w ? event.pageX - box.width - 14 : x) + "px")
     .style("top", y + "px");
}
export const hideTip = () => tip.style("opacity", 0);

// Sum a list of rows over the given numeric fields
export function sumFields(rows, fields) {
  const out = Object.fromEntries(fields.map((f) => [f, 0]));
  for (const r of rows) for (const f of fields) out[f] += r[f];
  return out;
}
