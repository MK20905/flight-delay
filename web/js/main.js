import { state, setState, onChange, resetState } from "./state.js";
import { createHeatmap } from "./heatmap.js";
import { createStreamgraph } from "./streamgraph.js";
import { createRoutes } from "./routes.js";
import { createTableau } from "./tableau.js";
import { createCompare } from "./compare.js";
import { DOW, hourLabel } from "./utils.js";

const [meta, heat, weekly, routesMonth, routesHour, us] = await Promise.all([
  d3.json("data/airports.json"),
  d3.csv("data/heat.csv", d3.autoType),
  d3.csv("data/causes_week.csv", d3.autoType),
  d3.csv("data/routes_month.csv", d3.autoType),
  d3.csv("data/routes_hour.csv", d3.autoType),
  d3.json("https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json"),
]);

// Global controls
const airlineSel = d3.select("#airline");
airlineSel.selectAll("option.a").data(Object.entries(meta.airlines).sort((a, b) => d3.ascending(a[1], b[1])))
  .join("option").attr("class", "a").attr("value", (d) => d[0]).text((d) => d[1]);
airlineSel.on("change", function () { setState({ airline: this.value || null }); });

const airportSel = d3.select("#airport");
airportSel.selectAll("option.a").data(meta.airports.slice().sort((a, b) => d3.ascending(a.code, b.code)))
  .join("option").attr("class", "a").attr("value", (d) => d.code).text((d) => `${d.code} · ${d.city}`);
airportSel.on("change", function () { setState({ airport: this.value || null }); });

d3.select("#reset").on("click", resetState);

// Views
const tableau = createTableau("#view-a", meta.airlines);
createRoutes("#view-b", meta, routesMonth, routesHour, us);
createHeatmap("#view-c", heat);
createStreamgraph("#view-d", weekly, heat, meta.airlines);
createCompare("#view-e", heat, meta.airlines);

// Keep controls + the "current selection" chips in sync with the shared state
let lastAirline = null;
onChange(() => {
  airlineSel.property("value", state.airline ?? "");
  airportSel.property("value", state.airport ?? "");
  if (state.airline !== lastAirline) { tableau.setAirline(state.airline); lastAirline = state.airline; }
  const chips = [];
  if (state.airport) chips.push(`Airport: ${state.airport}`);
  if (state.airline) chips.push(`Airline: ${meta.airlines[state.airline] ?? state.airline}`);
  if (state.slot) {
    const s = state.slot;
    chips.push(`Time: ${DOW[s.dowMin - 1]}${s.dowMax > s.dowMin ? "–" + DOW[s.dowMax - 1] : ""}, ` +
               `${hourLabel(s.hourMin)}–${hourLabel((s.hourMax + 1) % 24)}`);
  }
  d3.select("#chips").selectAll("span").data(chips.length ? chips : ["No filters: all available 2015 flights"])
    .join("span").attr("class", "chip").text((d) => d);
});
setState({}); // first render of the chips
