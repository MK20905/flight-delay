// View A - embeds the published Tableau map and links it to the D3 views
// using the Tableau Embedding API v3 (loaded in index.html).
import { state, setState } from "./state.js";


export const TABLEAU = {
  url: "https://public.tableau.com/views/WhyIsMyFlightLate/AirportDelayRates2015",
  airportField: "airport code",
  airlineField: "Airline",
};


export function createTableau(selector, airlineNames) {
  const box = document.querySelector(selector);
  if (!TABLEAU.url) {
    box.innerHTML = `<div class="placeholder"><div>
      <b>Tableau map goes here.</b><br>Publish the map to Tableau Public (see README),
      then paste its URL into <code>web/js/tableau.js</code>.</div></div>`;
    return { setAirline() {} };
  }

  const viz = document.createElement("tableau-viz");
  viz.setAttribute("src", TABLEAU.url);
  viz.setAttribute("toolbar", "hidden");
  viz.setAttribute("hide-tabs", "");
  viz.setAttribute("width", "100%");
  viz.setAttribute("height", "520");
  box.appendChild(viz);

  // Clicking an airport mark in Tableau -> set the shared airport filter
  viz.addEventListener("markselectionchanged", async (event) => {
    const marks = await event.detail.getMarksAsync();
    const table = marks.data[0];
    if (!table || table.data.length === 0) return setState({ airport: null });
    const col = table.columns.findIndex((c) => c.fieldName.toLowerCase().includes(TABLEAU.airportField));
    if (col >= 0) setState({ airport: table.data[0][col].value });
  });

  // Airline chosen in the page -> filter the Tableau map too
  async function setAirline(code) {
    try {
      const sheet = viz.workbook.activeSheet;
      const ws = sheet.sheetType === "dashboard" ? sheet.worksheets[0] : sheet;
      if (code) await ws.applyFilterAsync(TABLEAU.airlineField, [airlineNames[code]], "replace");
      else await ws.clearFilterAsync(TABLEAU.airlineField);
    } catch (err) {
      console.warn("Tableau filter not applied yet:", err);
    }
  }
  return { setAirline };
}
