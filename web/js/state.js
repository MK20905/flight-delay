// Shared dashboard state. Every view reads from here and calls setState() on interaction;
// all views re-render on every change, which is what keeps them linked.
export const state = {
  airport: null,  // e.g. "ORD"  (set by clicking View A or View B)
  airline: null,  // e.g. "AA"   (global dropdown, or a bar in View D)
  slot: null,     // {dowMin, dowMax, hourMin, hourMax} (brush in View C)
  month: 0,       // 0 = whole year, 1..12 (slider in View B)
};

const dispatch = d3.dispatch("change");
let n = 0;

export function onChange(fn) {
  dispatch.on(`change.v${n++}`, fn);
}

export function setState(patch) {
  Object.assign(state, patch);
  dispatch.call("change", null, state);
}

export function resetState() {
  setState({ airport: null, airline: null, slot: null, month: 0 });
}

// Row filters shared by the views
export const matchAirport = (r) => !state.airport || r.origin === state.airport;
export const matchAirline = (r) => !state.airline || r.airline === state.airline;
export const matchSlot = (dow, hour) =>
  !state.slot ||
  (dow >= state.slot.dowMin && dow <= state.slot.dowMax &&
   hour >= state.slot.hourMin && hour <= state.slot.hourMax);
