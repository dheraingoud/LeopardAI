// Tests the real lib/ai/tool-input-repair.ts against the REAL tool schemas:
// a malformed tool call must be repairable into an input the tool's own zod
// schema accepts, so the call succeeds instead of painting an error card.

import { repair as repairAskUserInput } from "../lib/tools/ask-user/repair.ts";
import { repair as repairCreateDocumentInput } from "../lib/tools/create-document/repair.ts";
import { repair as repairRenderWidgetInput } from "../lib/tools/render-widget/repair.ts";
import { repair as repairWebSearchInput } from "../lib/tools/web-search/repair.ts";
import { webSearch } from "../lib/tools/web-search/tool.ts";
import { askUser } from "../lib/tools/ask-user/tool.ts";
import { createDocument } from "../lib/tools/create-document/tool.ts";
import { renderWidget } from "../lib/tools/render-widget/tool.ts";
import { createAssert } from "./harness.mjs";

const dummyDataStream = { write: () => {} };

export async function run() {
  const t = createAssert();

  const searchSchema = webSearch().inputSchema;
  const askSchema = askUser().inputSchema;
  const docSchema = createDocument({
    dataStream: dummyDataStream,
    modelId: "test",
    userId: "test",
  }).inputSchema;
  const widgetSchema = renderWidget().inputSchema;

  {
    const broken = {
      query: "leopard ai",
      allowed_domains: ["example.com"],
      blocked_domains: ["spam.com"],
    };
    t.equal(searchSchema.safeParse(broken).success, false, "both domain lists are invalid");
    const repaired = repairWebSearchInput(broken);
    t.ok(repaired !== null, "webSearch with both domain lists is repairable");
    t.equal(searchSchema.safeParse(repaired).success, true, "repaired webSearch validates");
    t.equal(repaired.blocked_domains, undefined, "blocked_domains dropped");
    t.equal(repairWebSearchInput({ query: "ok" }), null, "a valid webSearch needs no repair");
  }

  {
    const repaired = repairWebSearchInput({
      query: "cats",
      allowed_domains: "example.com",
    });
    t.ok(repaired !== null, "a string allowed_domains is repaired");
    t.equal(searchSchema.safeParse(repaired).success, true, "repaired webSearch with string domains validates");
    t.equal(JSON.stringify(repaired.allowed_domains), JSON.stringify(["example.com"]), "string domain became a list");
  }

  {
    const repaired = repairAskUserInput({
      question: "Which one?",
      options: ["a", "b", "c", "d", "e"],
    });
    t.ok(repaired !== null, "too many askUser options are repaired");
    t.equal(askSchema.safeParse(repaired).success, true, "repaired askUser validates");
    t.equal(repaired.options.length, 4, "options clamped to four");
    t.equal(repairAskUserInput({ question: "q", options: ["only"] }), null, "one option is not repairable");
    t.equal(askSchema.safeParse({ question: "q", options: ["a", "b"] }).success, true, "valid askUser needs no repair");
  }

  {
    const repaired = repairCreateDocumentInput({
      title: "notes.md",
      kind: "document",
    });
    t.ok(repaired !== null, "an unknown createDocument kind is repaired");
    t.equal(docSchema.safeParse(repaired).success, true, "repaired createDocument validates");
    t.equal(repaired.kind, "text", "unknown kind mapped to text");
    const sheet = repairCreateDocumentInput({ title: "data.csv", kind: "csv" });
    t.equal(sheet.kind, "sheet", "csv kind mapped to sheet");
    t.equal(docSchema.safeParse(sheet).success, true, "repaired csv document validates");
  }

  {
    const broken = { _type: "chart", chartType: "not-a-chart", title: "T" };
    t.equal(widgetSchema.safeParse(broken).success, false, "an unknown chartType is invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "an unknown chartType is repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired chart validates");
    t.equal(repaired.chartType, "bar", "unknown chartType mapped to bar");
  }

  {
    const repaired = repairRenderWidgetInput({
      _type: "table",
      columns: '["a","b"]',
      rows: "[[1,2],[3,4]]",
    });
    t.ok(repaired !== null, "stringified table arrays are repaired");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired table validates");
    t.equal(repaired.columns.length, 2, "columns parsed");
    t.equal(repaired.rows.length, 2, "rows parsed");
  }

  {
    const repaired = repairRenderWidgetInput({ _type: "stat", label: "Users", value: 12 });
    t.equal(repaired, null, "a valid stat needs no repair");
    const partial = repairRenderWidgetInput({ _type: "stat" });
    t.ok(partial !== null, "a stat missing required fields is repaired");
    t.equal(widgetSchema.safeParse(partial).success, true, "repaired stat validates");
  }

  {
    const repaired = repairRenderWidgetInput({ _type: "progress", value: 150 });
    t.ok(repaired !== null, "an out-of-range progress value is repaired");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired progress validates");
    t.equal(repaired.value, 100, "progress clamped to 100");
  }

  {
    const repaired = repairRenderWidgetInput({ _type: "mystery" });
    t.equal(repaired, null, "an unknown widget type is not repairable");
  }

  {
    // Live 2026-10-28: the model emitted {title, columns, rows} with NO
    // _type — the discriminated union found no branch and the call died with
    // "Invalid discriminator value" before any field was read.
    const broken = {
      title: "First sentence and word count per page",
      columns: '["Page", "First sentence", "Word count"]',
      rows: '[["https://example.com", "This domain is for use in documentation examples.", 11]]',
    };
    t.equal(widgetSchema.safeParse(broken).success, false, "a widget without _type is invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "a widget without _type is repairable");
    t.equal(repaired._type, "table", "the missing _type is read off the payload shape");
    t.equal(widgetSchema.safeParse(repaired).success, true, "the repaired widget validates");
    t.equal(repaired.columns.length, 3, "the stringified columns were parsed");
    t.equal(repaired.rows.length, 1, "the stringified rows were parsed");
  }

  {
    const repaired = repairRenderWidgetInput({
      title: "Growth",
      chartType: "bar",
      data: [{ label: "Jan", value: 3 }],
    });
    t.ok(repaired !== null, "a chart without _type is repairable");
    t.equal(repaired._type, "chart", "a chart payload is read as a chart");
    t.equal(widgetSchema.safeParse(repaired).success, true, "the repaired chart validates");
  }

  {
    const repaired = repairRenderWidgetInput({
      type: "stat",
      label: "Users",
      value: 12,
    });
    t.ok(repaired !== null, "a widget using `type` instead of `_type` is repairable");
    t.equal(repaired._type, "stat", "the `type` alias becomes the discriminator");
    t.equal(widgetSchema.safeParse(repaired).success, true, "the aliased widget validates");
  }

  {
    const repaired = repairRenderWidgetInput({ title: "Nothing identifiable" });
    t.equal(repaired, null, "a payload with no widget shape is not repairable");
  }

  {
    const broken = { _type: "gallery", images: [{ src: "https://example.com/a.png" }] };
    t.equal(widgetSchema.safeParse(broken).success, false, "a gallery image without alt is invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "a gallery image without alt is repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired gallery validates");
    t.equal(repaired.images[0].alt, "https://example.com/a.png", "alt falls back to the src");
  }

  {
    const broken = { _type: "gallery", images: [{ src: "not-a-url", alt: "x" }] };
    const repaired = repairRenderWidgetInput(broken);
    t.equal(repaired.images.length, 0, "an image without a usable url is dropped");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired gallery with no images validates");
  }

  {
    const broken = {
      _type: "form",
      title: "Contact",
      fields: [{ name: "email", type: "weird" }],
    };
    t.equal(widgetSchema.safeParse(broken).success, false, "a form field without a label is invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "a form field without a label is repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired form validates");
    t.equal(repaired.fields[0].label, "email", "form label falls back to the name");
    t.equal(repaired.fields[0].type, "text", "an unknown form field type falls back to text");
  }

  {
    const broken = {
      _type: "map",
      places: [{ label: "HQ", lat: "north", lng: "east" }],
    };
    t.equal(widgetSchema.safeParse(broken).success, false, "unreadable map coordinates are invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "unreadable map coordinates are repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired map validates");
    t.equal(repaired.places.length, 0, "the unreadable pin was dropped");
  }

  {
    const broken = {
      _type: "chart",
      chartType: "bar",
      title: "Revenue",
      data: [{ label: "Jan", value: "10" }, { label: "Feb", value: "oops" }],
    };
    t.equal(widgetSchema.safeParse(broken).success, false, "a non-numeric chart value is invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "a non-numeric chart value is repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired chart validates");
    t.equal(repaired.data.length, 1, "the unreadable point was dropped");
    t.equal(repaired.data[0].value, 10, "the numeric-string point was converted");
  }

  {
    const broken = {
      _type: "chart",
      chartType: "stacked-bar",
      title: "Split",
      series: [{ name: "A", data: ["x", "y"] }],
      groups: [{ name: "G", values: ["z"] }],
    };
    t.equal(widgetSchema.safeParse(broken).success, false, "unreadable series values are invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "unreadable series values are repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired series chart validates");
    t.equal(repaired.series.length, 0, "the unreadable series was dropped");
    t.equal(repaired.groups.length, 0, "the unreadable group was dropped");
  }

  {
    const broken = {
      _type: "chart",
      chartType: "heatmap",
      title: "Grid",
      matrix: { rows: ["a"], cols: ["b"], values: [["x"]] },
    };
    t.equal(widgetSchema.safeParse(broken).success, false, "unreadable matrix values are invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "unreadable matrix values are repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired matrix chart validates");
    t.equal(repaired.matrix.values[0][0], 0, "the unreadable cell became zero");
  }

  {
    const broken = {
      _type: "chart",
      chartType: "scatter",
      title: "Points",
      scatter: [{ x: "1", y: "2" }, { x: "x", y: "y" }],
    };
    t.equal(widgetSchema.safeParse(broken).success, false, "string scatter coordinates are invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "string scatter coordinates are repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired scatter chart validates");
    t.equal(repaired.scatter.length, 1, "the unreadable point was dropped");
  }

  {
    const broken = { _type: "chart", chartType: "histogram", title: "Bins", bins: ["x", "y"] };
    t.equal(widgetSchema.safeParse(broken).success, false, "unreadable histogram bins are invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "unreadable histogram bins are repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired histogram validates");
    t.equal(repaired.bins.length, 0, "the unreadable bins were dropped");
  }

  {
    const broken = { _type: "stat", label: "Users", value: 12, trend: "sideways" };
    t.equal(widgetSchema.safeParse(broken).success, false, "an unknown stat trend is invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "an unknown stat trend is repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired stat validates");
    t.equal(repaired.trend, undefined, "the unknown trend was dropped");
  }

  {
    const broken = { _type: "progress", label: "Done", value: 50, status: "paused" };
    t.equal(widgetSchema.safeParse(broken).success, false, "an unknown progress status is invalid");
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "an unknown progress status is repairable");
    t.equal(widgetSchema.safeParse(repaired).success, true, "repaired progress validates");
    t.equal(repaired.status, undefined, "the unknown status was dropped");
  }

  {
    const broken = { _type: "gallery", images: [{ src: "https://example.com/a.png" }] };
    const repaired = repairRenderWidgetInput(broken);
    t.ok(repaired !== null, "the gallery repair produced a result");
    t.equal(repaired.images[0].alt, "https://example.com/a.png", "alt falls back to the src");
  }

  return { passed: t.passed, failed: t.failed };
}
