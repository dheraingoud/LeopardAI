// Generative UI widget schema — the model emits a JSON tree, the frontend
// renders it as interactive React components. Each widget has a `_type` that
// selects the component and props inline.
import { z } from "zod";
import { CHART_FORMS } from "@/components/chat/leopard/charts/registry";

const widgetBase = z.object({
  _type: z.string().describe("Widget type: chart, table, stat, progress, form, gallery, code, diagram, map, html, diff, terminal, link, draft, plan, choices, stats, media, timeline"),
  id: z.string().optional().describe("Name the widget to change it later with updateUI"),
});

// Models mangle nested arrays in tool-call args three ways: as a JSON string,
// as a single-key map wrapping the items ({"item": [...]}), or with the
// numbers written as strings. Accept all of them.
const parseJsonish = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};

const unwrapArray = (v: unknown): unknown => {
  const parsed = parseJsonish(v);
  if (Array.isArray(parsed)) return parsed;
  if (typeof parsed !== "object" || parsed === null) return parsed;
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length !== 1) return parsed;
  const [key, inner] = entries[0];
  if (Array.isArray(inner)) return inner;
  if (key === "item" && typeof inner === "object" && inner !== null) return [inner];
  return parsed;
};

const jsonNumber = z.preprocess(
  (v) =>
    typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : v,
  z.number(),
);

const jsonStringArray = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess(unwrapArray, z.array(item));

const jsonStringObject = z.preprocess(
  parseJsonish,
  z.looseObject({ type: z.string().optional() }),
);

const chartPoint = z.object({
  label: z.string().optional(),
  value: jsonNumber,
});

const chartSeries = z.object({
  name: z.string(),
  data: jsonStringArray(jsonNumber),
});

const chartGroup = z.object({
  name: z.string(),
  values: jsonStringArray(jsonNumber),
});

const chartMatrix = z.object({
  rows: jsonStringArray(z.string()),
  cols: jsonStringArray(z.string()),
  values: jsonStringArray(jsonStringArray(jsonNumber)),
});

const chartScatterPoint = z.object({
  x: jsonNumber,
  y: jsonNumber,
  label: z.string().optional(),
  series: z.string().optional(),
});

const chartWidget = widgetBase.extend({
  _type: z.literal("chart"),
  chartType: z
    .enum(CHART_FORMS)
    .describe(
      "Chart type. Simple forms read `data` (labelled values) — bar, column, line, area, pie, donut, lollipop, dot-plot, leaderboard, radial-bar, polar-area, waffle, funnel, diverging-bar, split-bar, sparkline, sparkbar, win-loss, horizon, beeswarm. `series` (+ `groups`) for grouped-bar, stacked-bar, stacked-area, streamgraph, bump. `groups` also carries ridgeline and strip-plot rows. `matrix` for heatmap. `scatter` for scatter, connected-scatter, hexbin, contour, quadrant. `bins` for histogram. `value` for gauge and progress-ring. Forms needing other shapes (sankey, network, treemap, tree, gantt, waterfall, radar, venn, bullet, choropleth, …) must carry a `spec` payload.",
    ),
  title: z.string().describe("Chart title"),
  data: jsonStringArray(chartPoint)
    .optional()
    .describe("Data points for the single-series forms"),
  series: jsonStringArray(chartSeries)
    .optional()
    .describe("Named series for grouped-bar/stacked-bar/stacked-area"),
  groups: jsonStringArray(chartGroup)
    .optional()
    .describe("Category groups for grouped-bar/stacked-bar/stacked-area"),
  matrix: chartMatrix.optional().describe("Row/column grid for heatmap"),
  scatter: jsonStringArray(chartScatterPoint)
    .optional()
    .describe("x/y points for scatter"),
  bins: jsonStringArray(jsonNumber)
    .optional()
    .describe("Bin counts for histogram"),
  value: jsonNumber.optional().describe("Single value for gauge and progress-ring"),
  xLabel: z.string().optional().describe("x-axis label for the point-driven forms"),
  yLabel: z.string().optional().describe("y-axis label for the point-driven forms"),
  spec: jsonStringObject
    .optional()
    .describe(
      "Raw diagrammatic chart spec for forms the simple fields cannot express: { type, v: \"dg/1\", ...form-specific props }. When present it replaces the simple fields.",
    ),
});

const tableWidget = widgetBase.extend({
  _type: z.literal("table"),
  title: z.string().optional().describe("Table title"),
  columns: jsonStringArray(z.string()).describe("Column headers"),
  rows: jsonStringArray(z.array(z.union([z.string(), z.number()]))).describe("Row data"),
});

const statWidget = widgetBase.extend({
  _type: z.literal("stat"),
  label: z.string().describe("Stat label"),
  value: z.union([z.string(), z.number()]).describe("Stat value"),
  change: z.string().optional().describe("Change indicator (e.g. '+12%')"),
  trend: z.enum(["up", "down", "neutral"]).optional(),
});

const progressWidget = widgetBase.extend({
  _type: z.literal("progress"),
  label: z.string().describe("Progress label"),
  value: jsonNumber.pipe(z.number().min(0).max(100)).describe("Progress percentage 0-100"),
  status: z.enum(["active", "complete", "error"]).optional(),
});

const formWidget = widgetBase.extend({
  _type: z.literal("form"),
  title: z.string().describe("Form title"),
  fields: jsonStringArray(z.object({
    name: z.string(),
    label: z.string(),
    type: z.enum(["text", "number", "email", "select", "textarea"]),
    placeholder: z.string().optional(),
    options: z.array(z.string()).optional().describe("For select fields"),
  })),
  submitLabel: z.string().optional().describe("Submit button text"),
});

const galleryWidget = widgetBase.extend({
  _type: z.literal("gallery"),
  images: jsonStringArray(z.object({
    src: z.string().url(),
    alt: z.string(),
    caption: z.string().optional(),
  })).describe("Images to display"),
});

const codeWidget = widgetBase.extend({
  _type: z.literal("code"),
  language: z.string().describe("Programming language"),
  code: z.string().describe("Code content"),
  title: z.string().optional(),
});

const diagramWidget = widgetBase.extend({
  _type: z.literal("diagram"),
  code: z.string().describe("Mermaid diagram source"),
  title: z.string().optional().describe("Diagram title"),
});

const mapWidget = widgetBase.extend({
  _type: z.literal("map"),
  title: z.string().optional(),
  places: jsonStringArray(z.object({
    id: z.string().optional().describe("Stable pin id; auto-generated when omitted"),
    label: z.string(),
    lat: jsonNumber,
    lng: jsonNumber,
    description: z.string().optional(),
  })).describe("Pins to show on the map"),
});

const htmlWidget = widgetBase.extend({
  _type: z.literal("html"),
  html: z.string().max(100_000).describe("Self-contained HTML, CSS and inline script; no network, no external files"),
  title: z.string().optional(),
  height: jsonNumber.optional().describe("Starting height in pixels; the widget then sizes itself"),
});

const diffWidget = widgetBase.extend({
  _type: z.literal("diff"),
  diff: z.string().max(200_000).describe("Unified diff text with ---/+++ headers and +/- lines"),
  title: z.string().optional().describe("Label shown instead of the file name"),
});

const terminalWidget = widgetBase.extend({
  _type: z.literal("terminal"),
  command: z.string().describe("The command that was run"),
  output: z.string().max(200_000).describe("Its output, newline separated"),
  exitCode: jsonNumber.optional().describe("Exit code; 0 when it succeeded"),
});

export function isWebUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

const linkWidget = widgetBase.extend({
  _type: z.literal("link"),
  url: z.string().refine(isWebUrl, "Must be an http or https link").describe("The page's address"),
  title: z.string().describe("The page's title"),
  description: z.string().optional().describe("One or two sentences on what the page holds"),
  siteName: z.string().optional(),
  image: z.string().optional().describe("A preview image URL you already know; never guess one"),
});

const draftWidget = widgetBase.extend({
  _type: z.literal("draft"),
  channel: z.enum(["email", "message"]).optional(),
  to: z.string().optional(),
  subject: z.string().optional(),
  body: z.string().max(20_000).describe("The full text of the draft"),
});

const planWidget = widgetBase.extend({
  _type: z.literal("plan"),
  title: z.string().optional(),
  steps: jsonStringArray(
    z.object({
      text: z.string(),
      status: z.enum(["pending", "active", "done"]),
    }),
  ).describe("The steps in order, each pending, active or done"),
});

const choicesWidget = widgetBase.extend({
  _type: z.literal("choices"),
  title: z.string().optional(),
  options: z
    .preprocess(
      unwrapArray,
      z
        .array(
          z.object({
            name: z.string(),
            description: z.string().optional(),
            detail: z.string().optional(),
            recommended: z.boolean().optional(),
          }),
        )
        .min(2)
        .max(6),
    )
    .describe("2-6 options the user picks one of"),
});

const statsWidget = widgetBase.extend({
  _type: z.literal("stats"),
  items: jsonStringArray(
    z.object({
      label: z.string(),
      value: z.union([z.string(), z.number()]),
      change: z.string().optional(),
      trend: z.enum(["up", "down", "neutral"]).optional(),
    }),
  ).describe("The numbers to show side by side"),
});

const mediaWidget = widgetBase.extend({
  _type: z.literal("media"),
  kind: z.enum(["audio", "video"]),
  url: z.string().refine(isWebUrl, "Media links must be http or https"),
  title: z.string().optional(),
  poster: z.string().optional().describe("Video poster image URL"),
});

const timelineWidget = widgetBase.extend({
  _type: z.literal("timeline"),
  events: jsonStringArray(
    z.object({
      time: z.string(),
      title: z.string(),
      detail: z.string().optional(),
      when: z.enum(["past", "now", "future"]).default("past"),
    }),
  ).describe("Events in order, each past, now or future"),
});

export const widgetSchema = z.discriminatedUnion("_type", [
  chartWidget,
  tableWidget,
  statWidget,
  progressWidget,
  formWidget,
  galleryWidget,
  codeWidget,
  diagramWidget,
  mapWidget,
  htmlWidget,
  diffWidget,
  terminalWidget,
  linkWidget,
  draftWidget,
  planWidget,
  choicesWidget,
  statsWidget,
  mediaWidget,
  timelineWidget,
]);

export type WidgetSpec = z.infer<typeof widgetSchema>;
export type ChartWidget = z.infer<typeof chartWidget>;
export type TableWidget = z.infer<typeof tableWidget>;
export type StatWidget = z.infer<typeof statWidget>;
export type ProgressWidget = z.infer<typeof progressWidget>;
export type FormWidget = z.infer<typeof formWidget>;
export type GalleryWidget = z.infer<typeof galleryWidget>;
export type CodeWidget = z.infer<typeof codeWidget>;
export type DiagramWidget = z.infer<typeof diagramWidget>;
export type MapWidget = z.infer<typeof mapWidget>;

export type FormField = z.infer<typeof formWidget>["fields"][number];

const FORM_FIELD_TYPES = new Set([
  "text",
  "number",
  "email",
  "select",
  "textarea",
]);

// The client renders the raw tool args, so a form's `fields` can arrive as a
// JSON string (models stringify nested arrays) or with malformed entries.
export function normalizeFormFields(input: unknown): FormField[] {
  let list: unknown = input;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry): FormField[] => {
    if (!entry || typeof entry !== "object") return [];
    const field = entry as Record<string, unknown>;
    const name = typeof field.name === "string" ? field.name : "";
    const label = typeof field.label === "string" ? field.label : name;
    const type = FORM_FIELD_TYPES.has(String(field.type))
      ? (field.type as FormField["type"])
      : "text";
    if (!name) return [];
    const options = Array.isArray(field.options)
      ? field.options.filter((option): option is string => typeof option === "string")
      : undefined;
    return [
      {
        name,
        label,
        type,
        placeholder:
          typeof field.placeholder === "string" ? field.placeholder : undefined,
        options,
      },
    ];
  });
}
