// What every tool's meta file declares: its kind, its risk and how its row reads.

export type ToolKind = "lookup" | "ui" | "client" | "action" | "context";

type Fields = Record<string, unknown>;

export type ToolMeta = {
  kind: ToolKind;
  label: string;
  active: string;
  lowRisk?: boolean;
  target?: (input: Fields) => string;
  result?: (output: Fields) => string | undefined;
};
