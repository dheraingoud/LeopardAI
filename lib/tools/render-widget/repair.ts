// Fixes renderWidget arguments: a missing widget type guessed from its fields, and fields in the wrong shape.

import { CHART_FORMS } from "@/components/chat/leopard/charts/registry";
import { widgetSchema } from "@/lib/ai/widget-schema";
import { parseMaybeJson, asRecord, differs, asNumber, asText, asUrl, asRecordList } from "../coerce";

const WIDGET_TYPES = new Set([
  "chart",
  "table",
  "stat",
  "progress",
  "form",
  "gallery",
  "code",
  "diagram",
  "map",
  "html",
  "diff",
  "terminal",
  "link",
  "draft",
  "plan",
  "choices",
  "stats",
  "media",
  "timeline",
]);

const CHART_FORM_SET = new Set<string>(CHART_FORMS);

const FORM_FIELD_TYPES = new Set([
  "text",
  "number",
  "email",
  "select",
  "textarea",
]);

const STAT_TRENDS = new Set(["up", "down", "neutral"]);

const PROGRESS_STATUSES = new Set(["active", "complete", "error"]);

const TIMELINE_WHEN = new Set(["past", "now", "future"]);

const normalizeTableRow = (row: unknown): (string | number)[] => {
  if (Array.isArray(row)) {
    return row.map((cell) =>
      typeof cell === "string" || typeof cell === "number"
        ? cell
        : cell === null || cell === undefined
          ? ""
          : typeof cell === "boolean"
            ? String(cell)
            : JSON.stringify(cell),
    );
  }
  if (row && typeof row === "object") {
    return Object.values(row as Record<string, unknown>).map((cell) =>
      typeof cell === "string" || typeof cell === "number"
        ? cell
        : cell === null || cell === undefined
          ? ""
          : String(cell),
    );
  }
  return row === null || row === undefined ? [] : [String(row)];
};

const guessWidgetTypeFromShape = (rec: Record<string, unknown>): string => {
  if (rec.places !== undefined) return "map";
  if (rec.html !== undefined) return "html";
  if (rec.diff !== undefined) return "diff";
  if (rec.command !== undefined) return "terminal";
  if (rec.kind === "audio" || rec.kind === "video") return "media";
  if (rec.events !== undefined) return "timeline";
  if (rec.url !== undefined && rec.title !== undefined) return "link";
  if (rec.body !== undefined) return "draft";
  if (rec.steps !== undefined) return "plan";
  if (rec.options !== undefined) return "choices";
  if (rec.items !== undefined) return "stats";
  if (rec.images !== undefined) return "gallery";
  if (rec.fields !== undefined) return "form";
  if (rec.columns !== undefined || rec.rows !== undefined) return "table";
  if (
    rec.chartType !== undefined ||
    rec.data !== undefined ||
    rec.series !== undefined ||
    rec.groups !== undefined ||
    rec.matrix !== undefined ||
    rec.scatter !== undefined ||
    rec.bins !== undefined
  ) {
    return "chart";
  }
  if (rec.code !== undefined) {
    return typeof rec.language === "string" ? "code" : "diagram";
  }
  if (rec.label !== undefined && rec.value !== undefined) {
    return rec.status !== undefined ? "progress" : "stat";
  }
  return "";
};

export const repair = (
  input: unknown,
): Record<string, unknown> | null => {
  const rec = asRecord(input);
  if (!rec) return null;
  const next = { ...rec };
  const type =
    typeof next._type === "string" && next._type.trim() !== ""
      ? next._type
      : typeof next.type === "string" && next.type.trim() !== ""
        ? next.type
        : "";
  if (next._type !== type) {
    const raw = type.toLowerCase();
    const guess = WIDGET_TYPES.has(raw)
      ? raw
      : raw.includes("chart") || raw.includes("graph") || raw.includes("plot")
        ? "chart"
        : raw.includes("table")
          ? "table"
          : raw.includes("stat") || raw.includes("metric") || raw.includes("kpi")
            ? next.items !== undefined ? "stats" : "stat"
            : raw.includes("progress")
              ? "progress"
              : raw.includes("form")
                ? "form"
                : raw.includes("gallery") || raw.includes("image")
                  ? "gallery"
                  : raw.includes("code") || raw.includes("snippet")
                    ? "code"
                    : raw.includes("diagram") || raw.includes("mermaid")
                      ? "diagram"
                      : raw.includes("map")
                        ? "map"
                        : raw.includes("html")
                          ? "html"
                          : raw.includes("diff") || raw.includes("patch")
                            ? "diff"
                            : raw.includes("terminal") || raw.includes("console") || raw.includes("shell")
                              ? "terminal"
                              : raw.includes("link") || raw.includes("url")
                                ? "link"
                                : raw.includes("draft") || raw.includes("email")
                                  ? "draft"
                                  : raw.includes("plan") || raw.includes("check") || raw.includes("todo")
                                    ? "plan"
                                    : raw.includes("choice") || raw.includes("option")
                                      ? "choices"
                                      : /audio|video|media|podcast|sound|music|clip/.test(raw)
                                        ? "media"
                                        : raw.includes("timeline") || raw.includes("history") || raw.includes("milestone")
                                          ? "timeline"
                                          : guessWidgetTypeFromShape(rec);
    if (!guess) return null;
    next._type = guess;
  }
  switch (next._type) {
    case "chart": {
      const ct = typeof next.chartType === "string" ? next.chartType : "";
      if (!CHART_FORM_SET.has(ct)) {
        const raw = ct.toLowerCase().replace(/[\s_]+/g, "-");
        next.chartType = CHART_FORM_SET.has(raw) ? raw : "bar";
      }
      if (typeof next.title !== "string") next.title = "Chart";
      if (next.data !== undefined) {
        next.data = asRecordList(next.data)
          .map((p) => ({ ...p, value: asNumber(p.value) }))
          .filter((p): p is { value: number } & Record<string, unknown> =>
            p.value !== null,
          );
      }
      if (next.series !== undefined) {
        next.series = asRecordList(next.series)
          .map((s) => ({
            ...s,
            name: asText(s.name) ?? "",
            data: (Array.isArray(s.data) ? s.data : []).map(asNumber),
          }))
          .filter((s) => s.name !== "" && s.data.every((d) => d !== null))
          .map((s) => ({
            ...s,
            data: s.data as number[],
          }));
      }
      if (next.groups !== undefined) {
        next.groups = asRecordList(next.groups)
          .map((g) => ({
            ...g,
            name: asText(g.name) ?? "",
            values: (Array.isArray(g.values) ? g.values : []).map(asNumber),
          }))
          .filter((g) => g.name !== "" && g.values.every((v) => v !== null))
          .map((g) => ({
            ...g,
            values: g.values as number[],
          }));
      }
      if (next.matrix !== undefined) {
        const m = asRecord(next.matrix);
        if (!m) {
          next.matrix = undefined;
        } else {
          const rows = (Array.isArray(m.rows) ? m.rows : []).map((r) =>
            String(r ?? ""),
          );
          const cols = (Array.isArray(m.cols) ? m.cols : []).map((c) =>
            String(c ?? ""),
          );
          const values = (Array.isArray(m.values) ? m.values : [])
            .map((row) => (Array.isArray(row) ? row.map(asNumber) : []))
            .map((row) => row.map((v) => v ?? 0));
          next.matrix = { rows, cols, values };
        }
      }
      if (next.scatter !== undefined) {
        next.scatter = asRecordList(next.scatter)
          .map((p) => ({ ...p, x: asNumber(p.x), y: asNumber(p.y) }))
          .filter(
            (p): p is { x: number; y: number } & Record<string, unknown> =>
              p.x !== null && p.y !== null,
          );
      }
      if (next.bins !== undefined) {
        next.bins = (Array.isArray(next.bins) ? next.bins : [])
          .map(asNumber)
          .filter((v): v is number => v !== null);
      }
      if (next.value !== undefined) {
        const v = asNumber(next.value);
        next.value = v ?? 0;
      }
      break;
    }
    case "table": {
      const columns = parseMaybeJson(next.columns);
      next.columns = Array.isArray(columns)
        ? columns.map((c) => (typeof c === "string" ? c : String(c ?? "")))
        : [];
      const rows = parseMaybeJson(next.rows);
      next.rows = Array.isArray(rows)
        ? rows.map((row) => normalizeTableRow(row))
        : [];
      break;
    }
    case "stat": {
      if (typeof next.label !== "string") next.label = "Metric";
      if (typeof next.value !== "string" && typeof next.value !== "number") {
        next.value = 0;
      }
      if (next.trend !== undefined && !STAT_TRENDS.has(String(next.trend))) {
        next.trend = undefined;
      }
      break;
    }
    case "progress": {
      if (typeof next.label !== "string") next.label = "Progress";
      const value = Number(next.value);
      next.value = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
      if (next.status !== undefined && !PROGRESS_STATUSES.has(String(next.status))) {
        next.status = undefined;
      }
      break;
    }
    case "form": {
      if (typeof next.title !== "string") next.title = "Form";
      next.fields = asRecordList(next.fields)
        .map((f) => {
          const name = asText(f.name) ?? asText(f.label) ?? "";
          const label = asText(f.label) ?? name;
          const type = FORM_FIELD_TYPES.has(String(f.type))
            ? String(f.type)
            : "text";
          return {
            ...f,
            name,
            label,
            type,
            ...(Array.isArray(f.options)
              ? { options: f.options.map((o) => String(o ?? "")) }
              : {}),
          };
        })
        .filter((f) => f.name !== "");
      break;
    }
    case "gallery": {
      next.images = asRecordList(next.images).flatMap((img) => {
        const src = asUrl(img.src);
        if (!src) return [];
        const alt = asText(img.alt) ?? src;
        return [{ ...img, src, alt }];
      });
      break;
    }
    case "code": {
      if (typeof next.language !== "string") next.language = "text";
      if (typeof next.code !== "string") next.code = "";
      break;
    }
    case "diagram": {
      if (typeof next.code !== "string") next.code = "";
      break;
    }
    case "diff": {
      if (typeof next.diff !== "string") next.diff = "";
      break;
    }
    case "draft": {
      if (typeof next.body !== "string") next.body = "";
      break;
    }
    case "media": {
      const url = asUrl(next.url) ?? asUrl(next.src);
      if (url) next.url = url;
      delete next.src;
      if (next.kind !== "audio" && next.kind !== "video") {
        next.kind =
          /audio|podcast|sound|music/.test(String(next.type ?? "").toLowerCase()) ||
          /\.(mp3|wav|m4a|ogg|oga|flac|aac)(\?|$)/i.test(String(next.url ?? ""))
            ? "audio"
            : "video";
      }
      break;
    }
    case "timeline": {
      next.events = asRecordList(next.events).flatMap((event) => {
        const title = asText(event.title) ?? asText(event.label) ?? asText(event.text) ?? asText(event.name);
        if (!title) return [];
        const rawWhen = String(event.when ?? event.status ?? "").toLowerCase();
        const time =
          asText(event.time) ??
          asText(event.date) ??
          (TIMELINE_WHEN.has(rawWhen) ? null : asText(event.when)) ??
          "";
        const when = TIMELINE_WHEN.has(rawWhen)
          ? rawWhen
          : /now|current|active|progress|today/.test(String(event.status ?? "").toLowerCase())
            ? "now"
            : /future|upcoming|planned|next|pending/.test(String(event.status ?? "").toLowerCase())
              ? "future"
              : "past";
        const detail = asText(event.detail) ?? asText(event.description);
        return [{ time, title, ...(detail ? { detail } : {}), when }];
      });
      break;
    }
    case "choices": {
      next.options = asRecordList(next.options).flatMap((option) => {
        const name = asText(option.name) ?? asText(option.title) ?? asText(option.label);
        if (!name) return [];
        const description = asText(option.description) ?? asText(option.text) ?? asText(option.summary);
        const detail = asText(option.detail);
        return [
          {
            name,
            ...(description ? { description } : {}),
            ...(detail ? { detail } : {}),
            ...(option.recommended === true ? { recommended: true } : {}),
          },
        ];
      });
      break;
    }
    case "plan": {
      next.steps = asRecordList(next.steps).flatMap((step) => {
        const text = asText(step.text) ?? asText(step.title) ?? asText(step.label);
        if (!text) return [];
        const raw = String(step.status ?? "").toLowerCase();
        const status = /done|complete|finish|success/.test(raw)
          ? "done"
          : /active|progress|running|current|doing/.test(raw)
            ? "active"
            : "pending";
        return [{ text, status }];
      });
      break;
    }
    case "terminal": {
      if (typeof next.command !== "string") next.command = "";
      if (Array.isArray(next.output)) next.output = next.output.map(String).join("\n");
      if (typeof next.output !== "string") next.output = "";
      break;
    }
    case "map": {
      next.places = asRecordList(next.places).flatMap((p) => {
        const label = asText(p.label);
        const lat = asNumber(p.lat);
        const lng = asNumber(p.lng);
        return label && lat !== null && lng !== null
          ? [{ ...p, label, lat, lng }]
          : [];
      });
      break;
    }
    default:
      break;
  }
  if (!differs(rec, next)) return null;
  return widgetSchema.safeParse(next).success ? next : null;
};
