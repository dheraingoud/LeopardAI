// SSR behaviour of the forked heat-graph Root: a clock-derived end would make
// the server HTML depend on when it rendered, so the grid must come from the
// data instead and only follow the clock after mount.

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { Root } from "../leopard-ui/heat-graph/src/components/Root.tsx";
import { useHeatGraphContext } from "../leopard-ui/heat-graph/src/context.ts";
import { emptyGrid } from "../leopard-ui/heat-graph/src/utils/grid.ts";
import { createAssert } from "./harness.mjs";

function LastDay() {
  const { cells } = useHeatGraphContext();
  return createElement(
    "span",
    { "data-testid": "last-day" },
    cells.at(-1)?.date.toDateString() ?? "",
  );
}

function CellCount() {
  const { cells } = useHeatGraphContext();
  return createElement(
    "span",
    { "data-testid": "cell-count" },
    String(cells.length),
  );
}

export async function run() {
  const t = createAssert();

  {
    const grid = emptyGrid("sunday");
    t.equal(grid.cells.length, 0, "emptyGrid has no cells");
    t.equal(grid.totalWeeks, 0, "emptyGrid has no weeks");
    t.equal(grid.monthLabels.length, 0, "emptyGrid has no month labels");
    t.equal(grid.dayLabels.length, 7, "emptyGrid keeps every weekday row");
    t.equal(grid.levels, 1, "emptyGrid has a single level");
    t.equal(emptyGrid("monday").dayLabels[0].dayOfWeek, 1, "emptyGrid honours weekStart");
  }

  {
    const html = renderToString(
      createElement(Root, {
        data: [{ date: "2025-01-15", count: 5 }],
        children: createElement(LastDay),
      }),
    );
    t.ok(html.includes("Wed Jan 15 2025"), "an omitted end is derived from the data");
    t.ok(!html.includes("2026"), "the server output does not leak the render year");
    t.ok(!html.includes("2027"), "the server output does not leak a later year");
  }

  {
    const html = renderToString(
      createElement(Root, {
        data: [],
        end: "2025-01-15",
        children: createElement(LastDay),
      }),
    );
    t.ok(html.includes("Wed Jan 15 2025"), "an explicit end survives in the server output");
  }

  {
    const html = renderToString(
      createElement(Root, {
        data: [],
        children: createElement(LastDay),
      }),
    );
    t.ok(!html.includes("2026"), "no data renders no clock-derived end");
    t.ok(!html.includes("2027"), "no data renders no later clock-derived end");
  }

  {
    const html = renderToString(
      createElement(Root, {
        start: "2025-01-01",
        data: [{ date: "2035-12-31", count: 1 }],
        children: createElement(CellCount),
      }),
    );
    t.ok(html.includes(">368<"), "a data-derived end is capped to 365 days from the start");
  }

  {
    const html = renderToString(
      createElement(Root, {
        start: "2025-01-01",
        data: [{ date: "invalid", count: 1 }],
        children: createElement(CellCount),
      }),
    );
    t.ok(html.includes(">0<"), "unparsable data dates render an empty grid");
  }

  return { passed: t.passed, failed: t.failed };
}
