// Tests the real leopard chart registry and the bridge that turns a model
// chart spec into the forked diagrammatic package's own spec.

import {
  CHART_FORM_NAMES,
  CHART_FORMS,
  chartHasData,
  groupsToBinRows,
  groupsToNames,
  groupsToValueRows,
  pointsToItems,
  pointsToLabels,
  pointsToValues,
  seriesToRows,
} from "../components/chat/leopard/charts/registry.ts";
import {
  toUpstreamSpec,
} from "../components/chat/leopard/charts/upstream-spec.ts";
import { CHART_TYPES } from "../leopard-ui/diagrammatic/src/spec/index.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  const points = [
    { label: "Jan", value: 10 },
    { label: "Feb", value: 20 },
    { label: "Mar", value: 15 },
  ];

  {
    const items = pointsToItems(points);
    t.equal(items.length, 3, "points become chart items");
    t.equal(items[0].label, "Jan", "item keeps its label");
    t.equal(items[0].value, 10, "item keeps its value");
    t.equal(pointsToValues(points).join(","), "10,20,15", "points become a value series");
    t.equal(pointsToLabels(points).join(","), "Jan,Feb,Mar", "points become a label series");
  }

  {
    const items = pointsToItems([{ value: 7 }]);
    t.equal(items[0].label, "1", "a missing label falls back to the 1-based index");
  }

  {
    const items = pointsToItems([{ label: "x", value: Number.NaN }]);
    t.equal(items[0].value, 0, "a non-finite value collapses to 0 instead of poisoning the axis");
  }

  {
    const rows = seriesToRows([{ name: "Sales", data: [1, 2] }]);
    t.equal(rows[0].name, "Sales", "a series keeps its name");
    t.equal(rows[0].data.join(","), "1,2", "a series keeps its values");
    t.equal(
      groupsToNames([{ name: "Q1", values: [1] }]).join(","),
      "Q1",
      "a group contributes its category name",
    );
    t.equal(
      groupsToValueRows([{ name: "Q1", values: [1, 2] }])[0].values.join(","),
      "1,2",
      "groups become strip-plot rows",
    );
    t.equal(
      groupsToBinRows([{ name: "Q1", values: [1, 2] }])[0].bins.join(","),
      "1,2",
      "groups become ridgeline rows",
    );
  }

  {
    t.equal(
      CHART_FORM_NAMES.length,
      CHART_TYPES.length,
      "the forked form list tracks upstream's chart types one for one",
    );
    const missing = CHART_TYPES.filter((name) => !CHART_FORM_NAMES.includes(name));
    t.equal(missing.length, 0, "every upstream chart type has a Leopard form name");
    const extra = CHART_FORM_NAMES.filter((name) => !CHART_TYPES.includes(name));
    t.equal(extra.length, 0, "Leopard adds no form name upstream does not have");
    t.equal(CHART_FORMS.length, CHART_TYPES.length + 1, "donut is the one Leopard alias");
    t.equal(CHART_FORMS[CHART_FORMS.length - 1], "donut", "the alias is the donut");
  }

  {
    const spec = toUpstreamSpec({ form: "bar", title: "T", points });
    t.equal(spec.type, "bar", "bar stays bar");
    t.equal(spec.title, "T", "the title rides along");
    t.equal(spec.items.length, 3, "bar maps points to items");
    t.equal(spec.items[0].label, "Jan", "bar keeps the point label");
  }

  {
    const spec = toUpstreamSpec({ form: "line", points });
    t.equal(spec.type, "line", "line stays line");
    t.equal(spec.data.join(","), "10,20,15", "line maps points to values");
    t.equal(spec.labels.join(","), "Jan,Feb,Mar", "line maps points to labels");
  }

  {
    const spec = toUpstreamSpec({ form: "donut", points });
    t.equal(spec.type, "pie", "donut is the upstream pie");
    t.equal(spec.inner, 0.55, "donut is the pie with a hollow centre");
    const plain = toUpstreamSpec({ form: "pie", points });
    t.equal(plain.inner, undefined, "pie is a full disc");
  }

  {
    const spec = toUpstreamSpec({
      form: "grouped-bar",
      groups: [{ name: "Q1", values: [1] }, { name: "Q2", values: [2] }],
      series: [
        { name: "A", data: [1, 2] },
        { name: "B", data: [3, 4] },
      ],
    });
    t.equal(spec.groups.join(","), "Q1,Q2", "grouped-bar maps group categories");
    t.equal(spec.series.length, 2, "grouped-bar maps series");
    t.equal(spec.series[0].name, "A", "grouped-bar keeps the series name");
    t.equal(spec.legend, true, "grouped-bar legends a multi-series chart");
  }

  {
    const spec = toUpstreamSpec({
      form: "stacked-area",
      series: [{ name: "A", data: [1, 2] }],
    });
    t.equal(spec.series.length, 1, "stacked-area maps series");
    t.equal(spec.groups, undefined, "stacked-area needs no categories");
  }

  {
    const matrix = { rows: ["r1"], cols: ["c1"], values: [[5]] };
    const spec = toUpstreamSpec({ form: "heatmap", matrix });
    t.equal(spec.matrix, matrix, "heatmap carries the matrix through");
  }

  {
    const spec = toUpstreamSpec({
      form: "scatter",
      scatter: [{ x: 1, y: 2, label: "p", series: "s" }],
    });
    t.equal(spec.points.length, 1, "scatter maps its points");
    t.equal(spec.points[0].x, 1, "scatter keeps the x coordinate");
    t.equal(spec.points[0].series, "s", "scatter keeps the series category");
  }

  {
    const spec = toUpstreamSpec({ form: "histogram", bins: [1, 2, 3] });
    t.equal(spec.bins.join(","), "1,2,3", "histogram maps its bins");
  }

  {
    const spec = toUpstreamSpec({ form: "sparkline", points, block: true });
    t.equal(spec.data.length, 3, "sparkline maps points to values");
    t.equal(spec.block, true, "sparkline breaks out of the text box");
  }

  {
    const spec = toUpstreamSpec({ form: "gauge", value: 42 });
    t.equal(spec.value, 42, "gauge carries a single value");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: { nodes: [{ id: "a" }, { id: "b" }], links: [{ source: "a", target: "b" }] },
      },
    });
    t.equal(spec.type, "sankey", "a raw spec passes through to its own upstream type");
    t.equal(spec.graph.nodes.length, 2, "the raw spec keeps its own payload");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: {
          nodes: [{ label: "From" }, { label: "To" }],
          links: [{ source: "From", target: "To", value: 5 }],
        },
      },
    });
    t.equal(spec.graph.nodes[0].id, "From", "a node with no id takes its label as the id");
    t.equal(spec.graph.links[0].source, "From", "a link follows the label to the node id");
    t.equal(spec.graph.links[0].value, 5, "a link keeps its value");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: {
          nodes: [{ id: "a" }, { id: "b" }],
          links: [
            { source: "a", target: "b", value: 3 },
            { source: "a", target: "missing", value: 9 },
          ],
        },
      },
    });
    t.equal(spec.graph.links.length, 1, "a link to a node that is not there is dropped");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: {
          nodes: [{ label: "From" }, { label: "To" }],
          links: [{ source: "From", target: "To", value: "5" }],
        },
      },
    });
    t.equal(spec.graph.links[0].value, 5, "a link value that is a string becomes a number");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: {
          nodes: [{ label: "From" }, { label: "To" }],
          links: [{ source: 0, target: 1, value: 5 }],
        },
      },
    });
    t.equal(spec.graph.links.length, 1, "a link addressed by node index survives");
    t.equal(spec.graph.links[0].source, "From", "a numeric source points at the first node");
    t.equal(spec.graph.links[0].target, "To", "a numeric target points at the second node");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: {
          nodes: [{ label: "From" }, { label: "To" }],
          links: [{ source: "0", target: "1", value: 5 }],
        },
      },
    });
    t.equal(spec.graph.links.length, 1, "a link addressed by an index in a string survives");
    t.equal(spec.graph.links[0].target, "To", "an index in a string points at the node");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: {
          nodes: [{ id: 0, label: "From" }, { id: 1, label: "To" }],
          links: [{ source: 0, target: 1, value: 5 }],
        },
      },
    });
    t.equal(spec.graph.nodes[0].id, "0", "a numeric node id becomes a string");
    t.equal(spec.graph.links[0].source, "0", "a numeric node id matches its link endpoint");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: {
        type: "sankey",
        v: "dg/1",
        graph: {
          nodes: [{ id: "a", label: "From" }, { id: "b", label: "To" }],
          links: [{ source: "From", target: "To", value: 5 }],
        },
      },
    });
    t.equal(spec.graph.links.length, 1, "a link addressed by label matches a node with an id");
    t.equal(spec.graph.links[0].source, "a", "the label resolves to the node id");
  }

  {
    const spec = toUpstreamSpec({
      form: "sankey",
      spec: JSON.stringify({
        type: "sankey",
        v: "dg/1",
        graph: { nodes: [{ id: "a" }], links: [] },
      }),
    });
    t.equal(spec.type, "sankey", "a stringified raw spec is parsed");
    t.equal(spec.graph.nodes.length, 1, "a stringified raw spec keeps its payload");
  }

  {
    const spec = toUpstreamSpec({ form: "horizon", spec: { type: "horizon" } });
    t.equal(spec.v, "dg/1", "a raw spec without a version gets one");
  }

  {
  }

  {
    t.equal(chartHasData({ form: "bar" }), false, "an empty chart reports no data");
    t.equal(
      chartHasData({ form: "bar", points: [{ value: 1 }] }),
      true,
      "a chart with points reports data",
    );
    t.equal(
      chartHasData({ form: "heatmap", matrix: { rows: [], cols: [], values: [] } }),
      true,
      "a heatmap reports data on its matrix alone",
    );
    t.equal(
      chartHasData({ form: "scatter", scatter: [{ x: 1, y: 2 }] }),
      true,
      "a scatter reports data on its points alone",
    );
    t.equal(
      chartHasData({ form: "histogram", bins: [1] }),
      true,
      "a histogram reports data on its bins alone",
    );
    t.equal(
      chartHasData({ form: "gauge", value: 3 }),
      true,
      "a gauge reports data on its value alone",
    );
    t.equal(
      chartHasData({ form: "sankey", spec: { type: "sankey" } }),
      true,
      "a raw spec reports data on its own",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
