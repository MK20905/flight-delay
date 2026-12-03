// View C - "When?" weekday x hour heatmap with marginal volume bars and a snapping brush.
import { state, setState, onChange, matchAirport, matchAirline } from "./state.js";
import { DOW, hourLabel, pct, num, delayColor, colorLegend, showTip, hideTip } from "./utils.js";

export function createHeatmap(selector, heat) {
  const cell = 24, W = 24 * cell, H = 7 * cell;
  const m = { top: 46, right: 80, bottom: 90, left: 40 };
  const svg = d3.select(selector).append("svg")
    .attr("viewBox", [0, 0, W + m.left + m.right, H + m.top + m.bottom]);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

  const x = d3.scaleBand().domain(d3.range(24)).range([0, W]);
  const y = d3.scaleBand().domain(d3.range(1, 8)).range([0, H]);

  g.append("g").attr("class", "axis").attr("transform", `translate(0,${H + 4})`)
    .call(d3.axisBottom(x).tickValues(d3.range(0, 24, 3)).tickFormat(hourLabel).tickSize(0))
    .call((a) => a.select(".domain").remove());
  g.append("g").attr("class", "axis").attr("transform", "translate(-4,0)")
    .call(d3.axisLeft(y).tickFormat((d) => DOW[d - 1]).tickSize(0))
    .call((a) => a.select(".domain").remove());
  g.append("text").attr("class", "axis-title").attr("x", W / 2).attr("y", H + 30)
    .attr("text-anchor", "middle").text("Scheduled departure hour (local time)");

  const cellsG = g.append("g");
  const topBars = g.append("g").attr("transform", "translate(0,-6)");
  const sideBars = g.append("g").attr("transform", `translate(${W + 6},0)`);
  g.append("text").attr("class", "margin-note").attr("x", 0).attr("y", -36).text("Flights per hour");
  g.append("text").attr("class", "margin-note").attr("x", W + 6).attr("y", H + 16).text("Flights/day");
  const legendG = g.append("g").attr("transform", `translate(0,${H + 52})`);

  // Brush on top; a hover handler on the brush layer finds the cell under the mouse
  const brush = d3.brush().extent([[0, 0], [W, H]]).on("end", brushed);
  const brushG = g.append("g").attr("class", "brush").call(brush);
  let cells = [];

  brushG.on("mousemove.tip", (event) => {
    const [px, py] = d3.pointer(event, g.node());
    const hour = Math.floor(px / cell), dow = Math.floor(py / cell) + 1;
    const c = cells.find((d) => d.hour === hour && d.dow === dow);
    if (!c) return hideTip();
    showTip(event, `<b>${DOW[dow - 1]}, ${hourLabel(hour)}-${hourLabel((hour + 1) % 24)}</b><br>
      Delay rate: <b>${c.rate == null ? "n/a" : pct(c.rate)}</b><br>
      Flights: ${num(c.flights)}<br><span class="hint">Drag to select a block of hours</span>`);
  }).on("mouseleave.tip", hideTip);

  function brushed(event) {
    if (!event.sourceEvent) return; // ignore programmatic moves
    if (!event.selection) return setState({ slot: null });
    const [[x0, y0], [x1, y1]] = event.selection;
    const slot = {
      hourMin: Math.max(0, Math.floor(x0 / cell)),
      hourMax: Math.min(23, Math.ceil(x1 / cell) - 1),
      dowMin: Math.max(1, Math.floor(y0 / cell) + 1),
      dowMax: Math.min(7, Math.ceil(y1 / cell)),
    };
    snapBrush(slot);
    setState({ slot });
  }

  function snapBrush(s) {
    brushG.call(brush.move, s ? [[s.hourMin * cell, (s.dowMin - 1) * cell],
                                  [(s.hourMax + 1) * cell, s.dowMax * cell]] : null);
  }

  function update() {
    const rows = heat.filter((r) => matchAirport(r) && matchAirline(r));
    const roll = d3.rollup(rows,
      (v) => ({ flights: d3.sum(v, (d) => d.flights), completed: d3.sum(v, (d) => d.completed),
                delayed: d3.sum(v, (d) => d.delayed) }),
      (d) => d.dow, (d) => d.hour);

    cells = [];
    for (let dow = 1; dow <= 7; dow++)
      for (let hour = 0; hour < 24; hour++) {
        const s = roll.get(dow)?.get(hour) ?? { flights: 0, completed: 0, delayed: 0 };
        cells.push({ dow, hour, ...s, rate: s.completed >= 5 ? s.delayed / s.completed : null });
      }
    const color = delayColor(cells.map((c) => c.rate));
    const inSlot = (c) => !state.slot || (c.dow >= state.slot.dowMin && c.dow <= state.slot.dowMax &&
                                          c.hour >= state.slot.hourMin && c.hour <= state.slot.hourMax);

    cellsG.selectAll("rect").data(cells, (d) => d.dow + "-" + d.hour).join("rect")
      .attr("x", (d) => x(d.hour) + 1).attr("y", (d) => y(d.dow) + 1)
      .attr("width", cell - 2).attr("height", cell - 2).attr("rx", 3)
      .transition().duration(400)
      .attr("fill", (d) => (d.rate == null ? "var(--empty)" : color(d.rate)))
      .attr("opacity", (d) => (inSlot(d) ? 1 : 0.25));

    // Marginal bars: flight volume per hour (top) and per weekday (right)
    const perHour = d3.range(24).map((h) => d3.sum(cells.filter((c) => c.hour === h), (c) => c.flights));
    const perDow = d3.range(1, 8).map((d) => d3.sum(cells.filter((c) => c.dow === d), (c) => c.flights));
    const hTop = d3.scaleLinear().domain([0, d3.max(perHour) || 1]).range([0, 26]);
    const hSide = d3.scaleLinear().domain([0, d3.max(perDow) || 1]).range([0, 48]);
    topBars.selectAll("rect").data(perHour).join("rect").attr("class", "volume-bar")
      .attr("x", (_, i) => x(i) + 2).attr("width", cell - 4)
      .transition().duration(400).attr("y", (d) => -hTop(d)).attr("height", (d) => hTop(d));
    sideBars.selectAll("rect").data(perDow).join("rect").attr("class", "volume-bar")
      .attr("y", (_, i) => y(i + 1) + 2).attr("height", cell - 4)
      .transition().duration(400).attr("width", (d) => hSide(d));

    colorLegend(legendG, color);
    if (!state.slot) snapBrush(null); // cleared by Reset

    d3.select("#heat-sub").text(
      (state.airport ? `Departures from ${state.airport}` : "All departures") +
      (state.airline ? ` · ${state.airline}` : "") +
      (rows.length ? "" : " · no detailed data (airport outside the top 50)"));
  }

  onChange(update);
  update();
}
