// Renders every Leopard-mapped chart form through the forked diagrammatic
// package and asserts none of them throws. A malformed mapping must fail here
// rather than blank a message in the transcript.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Chart } from "../leopard-ui/diagrammatic/src/spec/index.ts";
import { toUpstreamSpec } from "../components/chat/leopard/charts/upstream-spec.ts";
import { createAssert } from "./harness.mjs";

const points = [
  { label: "Jan", value: 10 },
  { label: "Feb", value: 20 },
  { label: "Mar", value: 15 },
];

const groups = [
  { name: "Q1", values: [1, 2, 3] },
  { name: "Q2", values: [3, 2, 1] },
];

const series = [
  { name: "A", data: [1, 2, 3] },
  { name: "B", data: [3, 2, 1] },
];

const scatter = [
  { x: 1, y: 2, label: "p1" },
  { x: 3, y: 1, label: "p2", series: "s" },
];

const cases = [
  { form: "line", points },
  { form: "area", points },
  { form: "stacked-area", series },
  { form: "streamgraph", series },
  { form: "bump", series },
  { form: "horizon", points },
  { form: "bar", points },
  { form: "column", points },
  { form: "grouped-bar", groups, series },
  { form: "stacked-bar", groups, series },
  { form: "lollipop", points },
  { form: "dot-plot", points },
  { form: "leaderboard", points },
  { form: "pictogram", points },
  { form: "radial-bar", points },
  { form: "polar-area", points },
  { form: "pie", points },
  { form: "waffle", points },
  { form: "funnel", points },
  { form: "histogram", bins: [1, 4, 2, 8, 3] },
  { form: "ridgeline", groups },
  { form: "beeswarm", points },
  { form: "strip-plot", groups },
  { form: "scatter", scatter },
  { form: "connected-scatter", scatter },
  { form: "hexbin", scatter },
  { form: "contour", scatter },
  { form: "heatmap", matrix: { rows: ["r1", "r2"], cols: ["c1", "c2"], values: [[1, 5], [3, 2]] } },
  { form: "quadrant", scatter },
  { form: "diverging-bar", points },
  { form: "sparkline", points, block: true },
  { form: "sparkbar", points },
  { form: "win-loss", points },
  { form: "progress-ring", value: 65 },
  { form: "gauge", value: 42 },
  { form: "split-bar", points },
  { form: "donut", points },
];

const rawCases = [
  {
    form: "sankey",
    spec: {
      type: "sankey",
      v: "dg/1",
      graph: {
        nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
        links: [{ source: "a", target: "b", value: 5 }],
      },
    },
  },
  {
    form: "waterfall",
    spec: {
      type: "waterfall",
      v: "dg/1",
      steps: [{ label: "Start", value: 10 }, { label: "Up", value: 5 }],
    },
  },
  {
    form: "treemap",
    spec: {
      type: "treemap",
      v: "dg/1",
      root: {
        label: "root",
        children: [{ label: "x", value: 5 }, { label: "y", value: 3 }],
      },
    },
  },
  {
    form: "treemap-unlabelled",
    spec: {
      type: "treemap",
      v: "dg/1",
      root: { label: "root", children: [{ value: 5 }] },
    },
  },
  {
    form: "sunburst-unlabelled",
    spec: {
      type: "sunburst",
      v: "dg/1",
      root: { label: "root", children: [{ value: 5 }] },
    },
  },
  {
    form: "circle-packing-unlabelled",
    spec: {
      type: "circle-packing",
      v: "dg/1",
      root: { label: "root", children: [{ value: 5 }] },
    },
  },
  {
    form: "sankey-indexed",
    spec: {
      type: "sankey",
      v: "dg/1",
      graph: {
        nodes: [
          { label: "Google" },
          { label: "Twitter" },
          { label: "Direct" },
          { label: "Home" },
          { label: "Product" },
        ],
        links: [
          { source: 0, target: 3, value: 30 },
          { source: 0, target: 4, value: 20 },
          { source: 1, target: 3, value: 20 },
          { source: 1, target: 4, value: 10 },
          { source: 2, target: 3, value: 10 },
          { source: 2, target: 4, value: 10 },
        ],
      },
    },
  },
];

export async function run() {
  const t = createAssert();

  for (const spec of [...cases, ...rawCases]) {
    let markup = "";
    let failure = null;
    try {
      markup = renderToStaticMarkup(
        createElement(Chart, { spec: toUpstreamSpec(spec) }),
      );
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    t.equal(failure, null, `${spec.form} renders without throwing`);
    t.ok(
      markup.includes("<svg"),
      `${spec.form} renders an svg`,
    );
  }

  {
    const indexed = rawCases.find((entry) => entry.form === "sankey-indexed");
    const markup = renderToStaticMarkup(
      createElement(Chart, { spec: toUpstreamSpec(indexed) }),
    );
    const ribbons = markup.match(/data-i="/g) ?? [];
    t.equal(ribbons.length, 6, "a sankey whose links address nodes by index draws every ribbon");
  }

  return { passed: t.passed, failed: t.failed };
}
