// Stretch goal - "Compare two airlines side by side".
// Left: delay rate by departure hour, one line per airline. Right: cause mix for each airline.
// Follows the shared airport filter and brushed weekdays (View C).
import { state, onChange, matchAirport } from "./state.js";
import { CAUSES, causeColor, hourLabel, pct, num, showTip, hideTip } from "./utils.js";

const KEYS = CAUSES.map((c) => c.key);
const LINE_COLORS = ["#2f5fb3", "#d1495b"];

export function createCompare(selector, heat, airlineNames) {
  const root = d3.select(selector);

  // Default picks = the two airlines with the most flights
  const byVolume = d3.rollups(heat, (v) => d3.sum(v, (d) => d.flights), (d) => d.airline)
    .sort((a, b) => b[1] - a[1]).map((d) => d[0]);
  const picks = [byVolume[0], byVolume[1] ?? byVolume[0]];

  const ctl = root.append("div").attr("class", "compare-controls");
  [0, 1].forEach((i) => {
    const sel = ctl.append("label").html(`<span class="swatch" style="background:${LINE_COLORS[i]}"></span>`)
      .append("select");
    sel.selectAll("option").data(byVolume).join("option")
      .attr("value", (d) => d).text((d) => airlineNames[d] ?? d);
    sel.property("value", picks[i]).on("change", function () { picks[i] = this.value; update(); });
    if (i === 0) ctl.append("span").attr("class", "vs").text("vs");
  });

  const wrap = root.append("div").attr("class", "compare-grid");
  const W = 880, H = 260, m = { top: 12, right: 16, bottom: 34, left: 44 };
  const lineSvg = wrap.append("svg").attr("viewBox", [0, 0, W, H]);
  const x = d3.scaleLinear().domain([0, 23]).range([m.left, W - m.right]);
  const y = d3.scaleLinear().range([H - m.bottom, m.top]);
  const xAxis = lineSvg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.bottom})`);
  const yAxis = lineSvg.append("g").attr("class", "axis").attr("transform", `translate(${m.left},0)`);
  lineSvg.append("text").attr("class", "axis-title").attr("x", (W + m.left) / 2).attr("y", H - 2)
    .attr("text-anchor", "middle").text("Scheduled departure hour");
  const linesG = lineSvg.append("g");

  const barSvg = wrap.append("svg").attr("viewBox", [0, 0, 560, 150]);
  root.append("div").attr("class", "legend").selectAll("span.legend-item").data(CAUSES).join("span").attr("class", "legend-item").html(d => `<span class="swatch" style="background:${causeColor(d.key)}"></span>${d.label}`);

  function stats(code) {
    const rows = heat.filter((r) => r.airline === code && matchAirport(r) &&
      (!state.slot || (r.dow >= state.slot.dowMin && r.dow <= state.slot.dowMax)));
    const byHour = d3.rollup(rows, (v) => ({ c: d3.sum(v, (d) => d.completed), d: d3.sum(v, (d) => d.delayed) }), (d) => d.hour);
    const hours = d3.range(24).map((h) => {
      const s = byHour.get(h);
      return { hour: h, flights: s?.c ?? 0, rate: s && s.c >= 20 ? s.d / s.c : null };
    });
    const causes = Object.fromEntries(KEYS.map((k) => [k, d3.sum(rows, (d) => d[k])]));
    const total = d3.sum(KEYS, (k) => causes[k]) || 1;
    const overall = d3.sum(rows, (d) => d.delayed) / (d3.sum(rows, (d) => d.completed) || 1);
    return { code, hours, causes, total, overall, flights: d3.sum(rows, (d) => d.flights) };
  }

  function update() {
    const data = picks.map(stats);
    const maxRate = d3.max(data, (s) => d3.max(s.hours, (h) => h.rate)) || 0.5;
    y.domain([0, maxRate * 1.1]).nice();
    xAxis.call(d3.axisBottom(x).tickValues(d3.range(0, 24, 3)).tickFormat(hourLabel));
    yAxis.call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".0%")));

    const line = d3.line().defined((d) => d.rate != null).curve(d3.curveMonotoneX)
      .x((d) => x(d.hour)).y((d) => y(d.rate));
    linesG.selectAll("g.series").data(data).join((e) => {
      const g = e.append("g").attr("class", "series");
      g.append("path").attr("fill", "none").attr("stroke-width", 2.5);
      return g;
    }).each(function (s, i) {
      const g = d3.select(this);
      g.select("path").attr("stroke", LINE_COLORS[i]).transition().duration(500).attr("d", line(s.hours));
      g.selectAll("circle").data(s.hours.filter((h) => h.rate != null)).join("circle")
        .attr("r", 3.5).attr("fill", LINE_COLORS[i]).attr("cx", (h) => x(h.hour)).attr("cy", (h) => y(h.rate))
        .on("mousemove", (event, h) => showTip(event,
          `<b>${airlineNames[s.code] ?? s.code}</b> · ${hourLabel(h.hour)}<br>Delay rate: <b>${pct(h.rate)}</b><br>${num(h.flights)} completed flights`))
        .on("mouseleave", hideTip);
    });

    // Cause mix: one 100% bar per airline
    const bw = 400, left = 130;
    const rows = barSvg.selectAll("g.row").data(data).join((e) => {
      const g = e.append("g").attr("class", "row");
      g.append("text").attr("class", "name").attr("x", left - 8).attr("y", 26).attr("text-anchor", "end");
      g.append("text").attr("class", "tick-label rate").attr("x", left - 8).attr("y", 42).attr("text-anchor", "end");
      return g;
    }).attr("transform", (_, i) => `translate(0,${16 + i * 64})`);
    rows.select("text.name").attr("fill", (_, i) => LINE_COLORS[i]).text((s) => s.code);
    rows.select("text.rate").text((s) => `${pct(s.overall)} delayed`);
    rows.selectAll("rect").data((s) => {
      let acc = 0;
      return KEYS.map((k) => { const v = s.causes[k] / s.total; const r = { k, v, x0: acc, s }; acc += v; return r; });
    }).join("rect")
      .attr("y", 10).attr("height", 34).attr("fill", (r) => causeColor(r.k))
      .attr("x", (r) => left + r.x0 * bw).attr("width", (r) => r.v * bw)
      .on("mousemove", (event, r) => showTip(event,
        `<b>${airlineNames[r.s.code] ?? r.s.code}</b><br>${CAUSES.find((c) => c.key === r.k).label}: ${pct(r.v)} of delay minutes`))
      .on("mouseleave", hideTip);

    d3.select("#compare-sub").text(
      (state.airport ? `Departures from ${state.airport}` : "All airports") +
      (state.slot ? " · brushed weekdays only" : "") + " · hover for details");
  }

  onChange(update);
  update();
}
