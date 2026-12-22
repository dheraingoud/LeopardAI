// Tests the real lib/ai/widget-schema.ts: the model quotes a nested chart
// spec as JSON text often enough that the schema has to take both forms, and
// a chart form it cannot name must still parse.

import { widgetSchema } from "../lib/ai/widget-schema.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  const chart = {
    _type: "chart",
    chartType: "sankey",
    title: "Flow",
    spec: {
      type: "sankey",
      v: "dg/1",
      graph: { nodes: [{ id: "a", label: "A" }], links: [] },
    },
  };
  const parsed = widgetSchema.safeParse(chart);
  t.ok(parsed.success, "a chart with an object spec parses");
  t.equal(
    parsed.success ? parsed.data.spec.graph.nodes.length : -1,
    1,
    "an object spec keeps its payload",
  );

  const stringified = widgetSchema.safeParse({
    ...chart,
    spec: JSON.stringify(chart.spec),
  });
  t.ok(stringified.success, "a chart with a stringified spec parses");
  t.equal(
    stringified.success ? stringified.data.spec.graph.nodes.length : -1,
    1,
    "a stringified spec is parsed into its payload",
  );

  const junk = widgetSchema.safeParse({ ...chart, spec: "not json" });
  t.equal(junk.success, false, "a spec that is neither object nor JSON is rejected");

  const simple = widgetSchema.safeParse({
    _type: "chart",
    chartType: "bar",
    title: "Bars",
    data: [{ label: "Jan", value: 10 }],
  });
  t.ok(simple.success, "a chart with simple fields parses");

  const unknownForm = widgetSchema.safeParse({
    _type: "chart",
    chartType: "not-a-chart",
    title: "Nope",
  });
  t.equal(unknownForm.success, false, "an unknown chart form is rejected");

  const wrapped = widgetSchema.safeParse({
    _type: "chart",
    chartType: "bar",
    title: "Q3 Sales",
    data: {
      item: [
        { label: "North", value: "42" },
        { label: "South", value: "17" },
      ],
    },
  });
  t.ok(wrapped.success, "an array wrapped in a single-key map parses");
  t.equal(
    wrapped.success ? wrapped.data.data.length : -1,
    2,
    "the wrapped array keeps every item",
  );
  t.equal(
    wrapped.success ? wrapped.data.data[0].value : -1,
    42,
    "a stringified number becomes a number",
  );

  const singleWrapped = widgetSchema.safeParse({
    _type: "chart",
    chartType: "bar",
    title: "One",
    data: { item: { label: "North", value: 42 } },
  });
  t.ok(singleWrapped.success, "a lone wrapped item parses as a one-item array");
  t.equal(
    singleWrapped.success ? singleWrapped.data.data.length : -1,
    1,
    "the lone wrapped item becomes the only item",
  );

  const wrappedGroups = widgetSchema.safeParse({
    _type: "chart",
    chartType: "grouped-bar",
    title: "Q3",
    groups: { item: { name: "Sales", values: { item: ["42", "17"] } } },
  });
  t.ok(wrappedGroups.success, "a wrapped group with wrapped values parses");
  t.equal(
    wrappedGroups.success ? wrappedGroups.data.groups[0].values[0] : -1,
    42,
    "wrapped group values become numbers",
  );

  const notJson = widgetSchema.safeParse({
    _type: "chart",
    chartType: "bar",
    title: "Bad",
    data: "not json",
  });
  t.equal(notJson.success, false, "an array that is neither JSON nor a map is rejected");

  return { passed: t.passed, failed: t.failed };
}
