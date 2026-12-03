// View B - "Which routes?" flow map: curved arcs between airports, width = flights, color = delay rate.
import { state, setState, onChange, matchAirline } from "./state.js";
import { pct, num, delayColor, colorLegend, showTip, hideTip } from "./utils.js";

const AVAILABLE = [0,1,2,3,4,5,6,7,8,9,11,12];
const MONTHS = ["All available months", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function createRoutes(selector, meta, routesMonth, routesHour, us) {
  const W = 900, H = 540;
  const root = d3.select(selector);

  // Month slider + play button (animates the network through the year)
  const ctl = root.append("div").attr("class", "route-controls");
  const play = ctl.append("button").attr("class", "play").text("▶ Play");
  const slider = ctl.append("input").attr("type", "range").attr("min", 0).attr("max", AVAILABLE.length - 1).attr("value", 0);
  const monthLabel = ctl.append("span").attr("class", "month-label");
  const note = ctl.append("span").attr("class", "hint");
  slider.on("input", function () { stop(); setState({ month: AVAILABLE[+this.value] }); });
  let timer = null;
  const stop = () => { if (timer) { timer.stop(); timer = null; play.text("▶ Play"); } };
  play.on("click", () => {
    if (timer) return stop();
    play.text("❚❚ Pause");
    let m = state.month >= 12 ? 0 : AVAILABLE.indexOf(state.month);
    setState({ month: AVAILABLE[++m] });
    timer = d3.interval(() => (m >= AVAILABLE.length - 1 ? stop() : setState({ month: AVAILABLE[++m] })), 1000);
  });

  const svg = root.append("svg").attr("viewBox", [0, 0, W, H]);
  const projection = d3.geoAlbersUsa().fitExtent([[10, 10], [W - 10, H - 50]],
    topojson.feature(us, us.objects.nation));
  const path = d3.geoPath(projection);
  svg.append("g").selectAll("path").data(topojson.feature(us, us.objects.states).features)
    .join("path").attr("class", "state").attr("d", path);

  const airports = meta.airports.map((a) => ({ ...a, p: projection([a.lon, a.lat]) })).filter((a) => a.p);
  const pos = new Map(airports.map((a) => [a.code, a.p]));
  const routesG = svg.append("g").attr("fill", "none");
  const airportsG = svg.append("g");
  const labelsG = svg.append("g").attr("pointer-events", "none");
  const legendG = svg.append("g").attr("transform", `translate(${W - 200},${H - 30})`);
  let hovered = null;

  const r = d3.scaleSqrt().domain([0, d3.max(airports, (a) => a.flights)]).range([2.5, 13]);
  const arc = (a, b) => {
    const [x0, y0] = pos.get(a), [x1, y1] = pos.get(b);
    const dx = x1 - x0, dy = y1 - y0, k = 0.18; // bend sideways by 18% of the distance
    return `M${x0},${y0}Q${(x0 + x1) / 2 - dy * k},${(y0 + y1) / 2 + dx * k} ${x1},${y1}`;
  };

  function routeData() {
    const src = state.slot
      ? routesHour.filter((d) => matchAirline(d) && d.hour >= state.slot.hourMin && d.hour <= state.slot.hourMax)
      : routesMonth.filter((d) => matchAirline(d) && (state.month === 0 || d.month === state.month));
    // Merge both directions (ORD->LGA and LGA->ORD) into one arc
    return d3.rollups(src,
      (v) => ({ flights: d3.sum(v, (d) => d.flights), completed: d3.sum(v, (d) => d.completed), delayed: d3.sum(v, (d) => d.delayed) }),
      (d) => [d.origin, d.dest].sort().join("-"))
      .map(([key, s]) => { const [a, b] = key.split("-"); return { key, a, b, ...s, rate: s.completed ? s.delayed / s.completed : 0 }; })
      .filter((d) => pos.has(d.a) && pos.has(d.b) && d.completed > 0)
      .sort((x, y) => x.flights - y.flights); // biggest drawn last (on top)
  }

  function update() {
    const routes = routeData();
    const focus = hovered ?? state.airport;
    const touches = (d) => d.a === focus || d.b === focus;
    const color = delayColor(routes.map((d) => d.rate));
    const width = d3.scaleSqrt().domain([0, d3.max(routes, (d) => d.flights) || 1]).range([0.3, 7]);

    routesG.selectAll("path").data(routes, (d) => d.key).join("path")
      .attr("class", "route").attr("d", (d) => arc(d.a, d.b))
      .on("mousemove", (event, d) => showTip(event, `<b>${d.a} ↔ ${d.b}</b><br>Flights: ${num(d.flights)}<br>Delay rate: <b>${pct(d.rate)}</b>`))
      .on("mouseleave", hideTip)
      .transition().duration(hovered ? 0 : 600)
      .attr("stroke", (d) => color(d.rate)).attr("stroke-width", (d) => width(d.flights))
      .attr("stroke-opacity", (d) => (!focus ? 0.55 : touches(d) ? 0.95 : 0.05));

    airportsG.selectAll("circle").data(airports, (d) => d.code).join("circle")
      .attr("class", "airport").attr("cx", (d) => d.p[0]).attr("cy", (d) => d.p[1]).attr("r", (d) => r(d.flights))
      .classed("selected", (d) => d.code === state.airport)
      .on("mouseenter", (event, d) => { hovered = d.code; update(); })
      .on("mousemove", (event, d) => showTip(event, `<b>${d.code}</b> · ${d.name}<br>${d.city}, ${d.state}<br>${num(d.flights)} departures in 2015<br><span class="hint">Click to select airport</span>`))
      .on("mouseleave", () => { hovered = null; hideTip(); update(); })
      .on("click", (_, d) => setState({ airport: state.airport === d.code ? null : d.code }));

    const top = airports.slice().sort((a, b) => b.flights - a.flights).slice(0, 15);
    labelsG.selectAll("text").data(top, (d) => d.code).join("text").attr("class", "airport-label")
      .attr("x", (d) => d.p[0] + r(d.flights) + 3).attr("y", (d) => d.p[1] + 4).text((d) => d.code);

    colorLegend(legendG, color, { width: 180, title: "Route delay rate" });
    if (state.slot || state.month === 0) stop();
    slider.property("value", AVAILABLE.indexOf(state.month)).attr("disabled", state.slot ? true : null);
    play.attr("disabled", state.slot ? true : null);
    monthLabel.text(state.slot ? "" : MONTHS[state.month]);
    note.text(state.slot ? "Brushed hours only (all available months; weekday not applied)" : "October excluded");
    d3.select("#routes-sub").text(`Top ${routes.length} routes` + (state.airline ? ` · ${state.airline}` : ""));
  }

  onChange(update);
  update();
}
