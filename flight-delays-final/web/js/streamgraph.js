// View D - "Why?" streamgraph of delay causes + small linked bar chart of cause mix per airline.
import { state, setState, onChange, matchAirport, matchAirline, matchSlot } from "./state.js";
import { CAUSES, causeColor, pct, short, hourLabel, showTip, hideTip } from "./utils.js";

const KEYS = CAUSES.map((c) => c.key);
const LABEL = Object.fromEntries(CAUSES.map((c) => [c.key, c.label]));
// Weeks 40–44 overlap October; omit these partial/missing weeks from the weekly plot.
const OCT_WEEKS = new Set([40,41,42,43,44]);
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// week number (1..52) in which each month starts
const MONTH_WEEKS = d3.range(12).map((m) => Math.floor((Date.UTC(2015, m, 1) - Date.UTC(2015, 0, 1)) / 864e5 / 7) + 1);

export function createStreamgraph(selector, weekly, heat, airlineNames) {
  const W = 620, H = 250, m = { top: 10, right: 16, bottom: 34, left: 16 };
  const root = d3.select(selector);
  let mode = "abs";      // "abs" = delay minutes, "pct" = share of delay minutes
  let isolated = null;   // a cause key, or null for all

  // Controls: mode toggle + legend that isolates a cause
  const controls = root.append("div").attr("class", "stream-controls");
  const toggle = controls.append("div").attr("class", "toggle");
  toggle.selectAll("button").data([["abs", "Minutes"], ["pct", "% of total"]]).join("button")
    .text((d) => d[1]).on("click", (_, d) => { mode = d[0]; update(); });
  const legend = controls.append("div").attr("class", "legend");
  legend.selectAll("button").data(CAUSES).join("button").attr("class", "legend-item")
    .html((d) => `<span class="swatch" style="background:${causeColor(d.key)}"></span>${d.label}`)
    .on("click", (_, d) => { isolated = isolated === d.key ? null : d.key; update(); });

  const svg = root.append("svg").attr("viewBox", [0, 0, W, H]);
  const gapG = svg.append("g");
  const layersG = svg.append("g");
  const xAxisG = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.bottom})`);
  const xTitle = svg.append("text").attr("class", "axis-title").attr("x", W / 2).attr("y", H - 2)
    .attr("text-anchor", "middle");

  // Supporting chart: 100% stacked bar of cause mix per airline (click = filter airline)
  root.append("div").attr("class", "subhead").text("Cause mix by airline (click a bar to filter)");
  const bars = root.append("svg");

  function series() {
    // With an hour brush, re-aggregate from the hour cube; otherwise use weeks of the year
    if (state.slot) {
      const rows = heat.filter((r) => matchAirport(r) && matchAirline(r) && matchSlot(r.dow, r.hour));
      const roll = d3.rollup(rows, (v) => Object.fromEntries(KEYS.map((k) => [k, d3.sum(v, (d) => d[k])])), (d) => d.hour);
      let pts = d3.range(state.slot.hourMin, state.slot.hourMax + 1)
        .map((h) => ({ x: h, ...(roll.get(h) ?? Object.fromEntries(KEYS.map((k) => [k, 0]))) }));
      if (pts.length === 1) pts = [{ ...pts[0], x: pts[0].x - 0.5 }, { ...pts[0], x: pts[0].x + 0.5 }];
      return { pts, byHour: true };
    }
    const rows = weekly.filter((r) => matchAirport(r) && matchAirline(r));
    const roll = d3.rollup(rows, (v) => Object.fromEntries(KEYS.map((k) => [k, d3.sum(v, (d) => d[k])])), (d) => d.week);
    const pts = d3.range(1, 53).map((w) => ({ x: w, ...(roll.get(w) ?? Object.fromEntries(KEYS.map((k) => [k, 0]))) }));
    return { pts, byHour: false };
  }

  function update() {
    const { pts, byHour } = series();
    const keys = isolated ? [isolated] : KEYS;
    // Percent mode: each cause as a share of ALL delay minutes at that x
    const data = pts.map((p) => {
      const total = d3.sum(KEYS, (k) => p[k]) || 1;
      return { x: p.x, total, missing: !byHour && OCT_WEEKS.has(p.x), ...Object.fromEntries(KEYS.map((k) => [k, mode === "pct" ? p[k] / total : p[k]])) };
    });
    const stack = d3.stack().keys(keys).order(d3.stackOrderInsideOut)
      .offset(mode === "abs" && !isolated ? d3.stackOffsetWiggle : d3.stackOffsetNone);
    const layers = stack(data);

    const x = d3.scaleLinear().domain(d3.extent(data, (d) => d.x)).range([m.left, W - m.right]);
    const y = d3.scaleLinear()
      .domain([d3.min(layers, (l) => d3.min(l, (d) => d[0])), d3.max(layers, (l) => d3.max(l, (d) => d[1])) || 1])
      .range([H - m.bottom, m.top]);
    gapG.selectAll("*").remove();
    if (!byHour) {
      gapG.append("rect").attr("x", x(39.5)).attr("y", m.top).attr("width", x(44.5)-x(39.5)).attr("height", H-m.bottom-m.top).attr("fill", "#ddd").attr("opacity", 0.5);
      gapG.append("text").attr("x", x(42)).attr("y", m.top+13).attr("text-anchor", "middle").attr("font-size", 9).text("Oct missing");
    }
    const area = d3.area().defined(d => !d.data.missing).curve(d3.curveBasis).x((d) => x(d.data.x)).y0((d) => y(d[0])).y1((d) => y(d[1]));

    layersG.selectAll("path").data(layers, (d) => d.key).join("path")
      .attr("class", "layer").attr("fill", (d) => causeColor(d.key))
      .on("mouseover", function (_, d) { layersG.selectAll("path").attr("opacity", (l) => (l.key === d.key ? 1 : 0.25)); })
      .on("mousemove", (event, d) => {
        const xv = x.invert(d3.pointer(event)[0]);
        const p = data.reduce((a, b) => (Math.abs(b.x - xv) < Math.abs(a.x - xv) ? b : a));
        if (p.missing) return hideTip();
        const when = byHour ? hourLabel(Math.round(p.x)) : `Week ${p.x}`;
        const minutes = mode === "pct" ? p[d.key] * p.total : p[d.key];
        showTip(event, `<b>${LABEL[d.key]}</b> · ${when}<br>${short(minutes)} delay minutes<br>${pct(minutes / p.total)} of all delay minutes`);
      })
      .on("mouseleave", () => { layersG.selectAll("path").attr("opacity", 1); hideTip(); })
      .transition().duration(500).attr("d", area);

    xAxisG.call(byHour
      ? d3.axisBottom(x).ticks(Math.min(12, data.length)).tickFormat((d) => (Number.isInteger(d) ? hourLabel(d) : ""))
      : d3.axisBottom(x).tickValues(MONTH_WEEKS).tickFormat((_, i) => MONTH_NAMES[i]));
    xTitle.text(byHour ? "Departure hour (selected time block)" : "Week of 2015 (weeks overlapping October omitted)");

    toggle.selectAll("button").classed("active", (d) => d[0] === mode);
    legend.selectAll("button").classed("dim", (d) => isolated && isolated !== d.key);
    d3.select("#stream-sub").text(
      (state.airport ? `Delays at ${state.airport}` : "All airports") +
      (state.airline ? ` · ${state.airline}` : "") + (state.slot ? " · selected hours only" : ""));
    updateBars();
  }

  function updateBars() {
    // Ignore the airline filter here so airlines can be compared
    const rows = heat.filter((r) => matchAirport(r) && matchSlot(r.dow, r.hour));
    const roll = d3.rollups(rows, (v) => Object.fromEntries(KEYS.map((k) => [k, d3.sum(v, (d) => d[k])])), (d) => d.airline)
      .map(([airline, s]) => ({ airline, total: d3.sum(KEYS, (k) => s[k]), ...s }))
      .filter((d) => d.total > 0).sort((a, b) => b.late_aircraft / b.total - a.late_aircraft / a.total);

    const rowH = 18, bw = 470, left = 40;
    bars.attr("viewBox", [0, 0, W, roll.length * rowH + 6]);
    const x = d3.scaleLinear().domain([0, 1]).range([0, bw]);
    const g = bars.selectAll("g.row").data(roll, (d) => d.airline).join((e) => {
      const r = e.append("g").attr("class", "row");
      r.append("text").attr("class", "tick-label").attr("x", left - 6).attr("y", 13).attr("text-anchor", "end");
      return r;
    }).attr("transform", (_, i) => `translate(0,${i * rowH})`)
      .attr("opacity", (d) => (!state.airline || state.airline === d.airline ? 1 : 0.3))
      .style("cursor", "pointer")
      .on("click", (_, d) => setState({ airline: state.airline === d.airline ? null : d.airline }));
    g.select("text").text((d) => d.airline);
    g.selectAll("rect").data((d) => {
      let acc = 0;
      return KEYS.map((k) => { const v = d[k] / d.total; const s = { key: k, x0: acc, v, d }; acc += v; return s; });
    }).join("rect")
      .attr("y", 2).attr("height", rowH - 4).attr("fill", (s) => causeColor(s.key))
      .attr("x", (s) => left + x(s.x0)).attr("width", (s) => x(s.v))
      .on("mousemove", (event, s) => showTip(event,
        `<b>${airlineNames[s.d.airline] ?? s.d.airline}</b><br>${LABEL[s.key]}: ${pct(s.v)} of delay minutes`))
      .on("mouseleave", hideTip);
  }

  onChange(update);
  update();
}
