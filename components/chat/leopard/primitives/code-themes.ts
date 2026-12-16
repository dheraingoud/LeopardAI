// Leopard's own syntax themes for code blocks: "night" on a warm umber surface and "day" on vellum,
// built around the app's amber, plus a black and white pair for the artifact panel.
import type { ThemeRegistration } from "shiki";

type Palette = {
  fg: string; comment: string; keyword: string; string: string; number: string;
  fn: string; type: string; variable: string; punct: string; tag: string; attr: string;
  inserted: string; deleted: string;
};

function theme(name: string, type: "dark" | "light", p: Palette): ThemeRegistration {
  return {
    name,
    type,
    colors: { "editor.foreground": p.fg, "editor.background": "#00000000" },
    tokenColors: [
      { settings: { foreground: p.fg } },
      { scope: ["comment", "punctuation.definition.comment", "string.comment"], settings: { foreground: p.comment, fontStyle: "italic" } },
      { scope: ["keyword", "storage", "storage.type", "keyword.control", "keyword.operator.new", "keyword.operator.expression", "variable.language", "constant.language.import-export-all"], settings: { foreground: p.keyword } },
      { scope: ["string", "string.quoted", "string.template", "markup.inline.raw", "constant.other.symbol"], settings: { foreground: p.string } },
      { scope: ["constant.numeric", "constant.language", "constant.character", "support.constant", "variable.other.constant", "constant.other"], settings: { foreground: p.number } },
      { scope: ["entity.name.function", "support.function", "meta.function-call entity.name.function", "variable.function"], settings: { foreground: p.fn } },
      { scope: ["entity.name.type", "entity.name.class", "support.class", "support.type", "entity.other.inherited-class", "storage.type.primitive", "entity.name.namespace"], settings: { foreground: p.type } },
      { scope: ["variable.parameter", "meta.object-literal.key", "support.type.property-name", "variable.other.property", "variable.other.object.property"], settings: { foreground: p.variable } },
      { scope: ["punctuation", "meta.brace", "keyword.operator", "punctuation.separator", "punctuation.terminator"], settings: { foreground: p.punct } },
      { scope: ["entity.name.tag", "punctuation.definition.tag", "support.class.component"], settings: { foreground: p.tag } },
      { scope: ["entity.other.attribute-name"], settings: { foreground: p.attr, fontStyle: "italic" } },
      { scope: ["markup.heading", "entity.name.section"], settings: { foreground: p.keyword, fontStyle: "bold" } },
      { scope: ["markup.bold"], settings: { fontStyle: "bold" } },
      { scope: ["markup.italic"], settings: { fontStyle: "italic" } },
      { scope: ["markup.inserted", "meta.diff.header.to-file", "punctuation.definition.inserted"], settings: { foreground: p.inserted } },
      { scope: ["markup.deleted", "meta.diff.header.from-file", "punctuation.definition.deleted"], settings: { foreground: p.deleted } },
      { scope: ["string.regexp", "constant.character.escape"], settings: { foreground: p.number } },
    ],
  };
}

export const leopardNight = theme("leopard-night", "dark", {
  fg: "#e9dfcb", comment: "#958670", keyword: "#f4ae45", string: "#afc985", number: "#e597b2",
  fn: "#8ec7dc", type: "#f0cf7e", variable: "#d8c6a6", punct: "#a2937a", tag: "#f4ae45", attr: "#c3a4e6",
  inserted: "#afc985", deleted: "#ec8a7e",
});

export const leopardDay = theme("leopard-day", "light", {
  fg: "#2c2418", comment: "#76684d", keyword: "#a45f00", string: "#4c7a1d", number: "#a83d68",
  fn: "#1d6784", type: "#86600a", variable: "#5c4a2c", punct: "#76674c", tag: "#a45f00", attr: "#6a45a6",
  inserted: "#4c7a1d", deleted: "#b23a2c",
});

export const leopardMonoNight = theme("leopard-mono-night", "dark", {
  fg: "#e6e6e6", comment: "#7a7a7a", keyword: "#ffffff", string: "#bdbdbd", number: "#d4d4d4",
  fn: "#f5f5f5", type: "#ffffff", variable: "#cfcfcf", punct: "#8f8f8f", tag: "#ffffff", attr: "#a8a8a8",
  inserted: "#ffffff", deleted: "#8f8f8f",
});

export const leopardMonoDay = theme("leopard-mono-day", "light", {
  fg: "#1a1a1a", comment: "#8a8a8a", keyword: "#000000", string: "#4d4d4d", number: "#333333",
  fn: "#0d0d0d", type: "#000000", variable: "#3a3a3a", punct: "#737373", tag: "#000000", attr: "#5c5c5c",
  inserted: "#000000", deleted: "#737373",
});
