import { RadioGroupScope } from "./RadioGroupScope";
import { getPartialJsonObjectMeta } from "leopard-stream/utils";
import * as React from "react";
import { Fragment, type ReactNode } from "react";
import { z } from "zod";
import { hasFieldReference, resolveFieldReferences } from "./fieldReferences";
import {
  normalizeUINode,
  type Action,
  type NormalizedUIElement,
  type NormalizedUINode,
} from "./ir";
import { descend } from "./partialPath";
import type { GenerativeUILibrary, GenerativeUIRenderContext } from "./types";

const DEFAULT_CONTEXT: GenerativeUIRenderContext = { status: "done" };

const isElement = (node: NormalizedUINode): node is NormalizedUIElement =>
  typeof node === "object" && node !== null && !Array.isArray(node);

export function renderGenerativeUI(
  node: unknown,
  library: GenerativeUILibrary,
  context: GenerativeUIRenderContext = DEFAULT_CONTEXT,
): ReactNode {
  return renderGenerativeUITree(node, library, context, undefined);
}

type ChildKey = {
  kind: string;
  model: string | undefined;
  key: string;

  streaming: boolean;
};

export type ChildKeyMemory = {

  readonly committed: ReadonlyMap<string, readonly ChildKey[]>;

  readonly keyed: Map<string, string>;

  readonly rendered: Map<string, ChildKey[]>;
};

export function renderGenerativeUITree(
  node: unknown,
  library: GenerativeUILibrary,
  context: GenerativeUIRenderContext,
  keys: ChildKeyMemory | undefined,
): ReactNode {
  const meta = getPartialJsonObjectMeta(node as Record<symbol, unknown>);
  const partialPath = meta?.state === "partial" ? meta.partialPath : undefined;
  const rendered = renderNode(
    normalizeUINode(node, partialPath),
    library,
    withFieldFallbacks(context),
    keys,
    "",
    partialPath,
  );
  return rendered !== null && typeof rendered === "object" ? (
    <RadioGroupScope>{rendered}</RadioGroupScope>
  ) : (
    rendered
  );
}

const withFieldFallbacks = (
  context: GenerativeUIRenderContext,
): GenerativeUIRenderContext => {
  const { dispatch } = context;
  if (dispatch === undefined) return context;
  return {
    ...context,
    dispatch: (action) =>
      dispatch(
        hasFieldReference(action)
          ? (resolveFieldReferences(action, {}) as Action)
          : action,
      ),
  };
};

function renderNode(
  node: NormalizedUINode,
  library: GenerativeUILibrary,
  context: GenerativeUIRenderContext,
  keys: ChildKeyMemory | undefined,
  path: string,
  partialPath: readonly string[] | undefined,
): ReactNode {
  if (node == null || typeof node === "boolean") return null;
  if (typeof node === "string" || typeof node === "number") return node;
  if (Array.isArray(node)) {
    const childKeys = keys
      ? rememberedKeys(node, keys, path, partialPath)
      : node.map(nodeKey);
    return node.map((child, index) => (
      <Fragment key={childKeys[index]}>
        {renderNode(
          child,
          library,
          context,
          keys,
          `${path}/${pathSegment(childKeys[index]!)}`,
          descend(partialPath, String(index)),
        )}
      </Fragment>
    ));
  }
  return isElement(node)
    ? renderElement(node, library, context, keys, path, partialPath)
    : null;
}

const pathSegment = (key: string) =>
  key.replaceAll("~", "~0").replaceAll("/", "~1");

function rememberedKeys(
  nodes: readonly NormalizedUINode[],
  keys: ChildKeyMemory,
  path: string,
  partialPath: readonly string[] | undefined,
): string[] {
  const previous = keys.committed.get(path) ?? [];
  const children = nodes.map((node, index) => ({
    kind: nodeKind(node),
    model: modelKey(node),
    streaming: partialPath?.[0] === String(index),
  }));
  const taken = new Set<string>();
  const claim = (key: string) => {
    while (taken.has(key)) key += "'";
    taken.add(key);
    return key;
  };
  const assigned = children.map(({ kind, model }, index) => {
    if (model === undefined) return undefined;
    const id = JSON.stringify([path, model]);
    const remembered = keys.keyed.get(id);
    const before = previous[index];
    const key = claim(
      remembered ??
        (before?.streaming && before.model === undefined && before.kind === kind
          ? before.key
          : `model:${model}`),
    );
    if (remembered === undefined) keys.keyed.set(id, key);
    return key;
  });
  const result = children.map(
    ({ kind }, index) => assigned[index] ?? claim(`${index}:${kind}`),
  );
  keys.rendered.set(
    path,
    children.map((child, index) => ({ ...child, key: result[index]! })),
  );
  return result;
}

function renderElement(
  element: NormalizedUIElement,
  library: GenerativeUILibrary,
  context: GenerativeUIRenderContext,
  keys: ChildKeyMemory | undefined,
  path: string,
  partialPath: readonly string[] | undefined,
): ReactNode {
  const entry = Object.hasOwn(library, element.type)
    ? library[element.type]
    : undefined;
  if (!entry) {
    reportUnknownComponent(element.type, Object.keys(library));
    return null;
  }

  if (!entry.streamProperties && context.status === "streaming") return null;

  const props: Record<string, unknown> = {
    ...withoutForeignValues(element.type, element.props, library),
    $status: context.status,
  };
  if (context.dispatch !== undefined) {
    props["$dispatch"] = context.dispatch;
  }
  if (context.imageOrigins !== undefined) {
    props["$imageOrigins"] = context.imageOrigins;
  }
  if (element.action !== undefined) {
    props["$action"] = element.action;
  }
  if (element.children !== undefined) {
    props["children"] = renderNode(
      element.children,
      library,
      context,
      keys,
      path,
      descend(partialPath, "children"),
    );
  }

  return (
    <ElementBoundary key={element.type}>
      <GenerativeUIComponentRenderer render={entry.render} props={props} />
    </ElementBoundary>
  );
}

type ElementBoundaryProps = { children: ReactNode };
type ElementBoundaryState = { children: ReactNode; failed: boolean };

const ElementBoundary =
  typeof React.Component === "function"
    ? class extends React.Component<
        ElementBoundaryProps,
        ElementBoundaryState
      > {
        override state: ElementBoundaryState = {
          children: this.props.children,
          failed: false,
        };

        static getDerivedStateFromError() {
          return { failed: true };
        }

        static getDerivedStateFromProps(
          props: ElementBoundaryProps,
          state: ElementBoundaryState,
        ): Partial<ElementBoundaryState> | null {
          return props.children === state.children
            ? null
            : { children: props.children, failed: false };
        }

        override render() {
          return this.state.failed ? null : this.props.children;
        }
      }
    : ({ children }: ElementBoundaryProps) => children;

const propOwnersByLibrary = new WeakMap<
  GenerativeUILibrary,
  Map<string, Map<string, z.ZodType>>
>();

const getPropOwners = (library: GenerativeUILibrary) => {
  let propOwners = propOwnersByLibrary.get(library);
  if (!propOwners) {
    propOwners = new Map();
    for (const [type, entry] of Object.entries(library)) {
      if (!(entry.properties instanceof z.ZodObject)) continue;
      for (const [key, schema] of Object.entries(entry.properties.shape)) {
        const owners = propOwners.get(key) ?? new Map<string, z.ZodType>();
        owners.set(type, schema);
        propOwners.set(key, owners);
      }
    }
    propOwnersByLibrary.set(library, propOwners);
  }
  return propOwners;
};

function withoutForeignValues(
  type: string,
  props: Record<string, unknown>,
  library: GenerativeUILibrary,
): Record<string, unknown> {
  const propOwners = getPropOwners(library);
  return Object.fromEntries(
    Object.entries(props).filter(([key, value]) => {
      const owners = propOwners.get(key);
      if (owners === undefined || owners.size < 2) return true;
      const own = owners.get(type);
      if (own === undefined || own.safeParse(value).success) return true;
      for (const [owner, schema] of owners) {
        if (owner !== type && schema.safeParse(value).success) return false;
      }
      return true;
    }),
  );
}

function GenerativeUIComponentRenderer({
  render,
  props,
}: {
  render: (props: any) => ReactNode;
  props: Record<string, unknown>;
}): ReactNode {
  return render(props);
}

function nodeKind(node: NormalizedUINode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return "#text";
  if (Array.isArray(node)) return "#array";
  return isElement(node) ? node.type : "";
}

function modelKey(node: NormalizedUINode): string | undefined {
  return isElement(node) &&
    (typeof node.key === "string" || typeof node.key === "number")
    ? String(node.key)
    : undefined;
}

function nodeKey(node: NormalizedUINode, index: number): string {
  const model = modelKey(node);
  return model !== undefined ? `model:${model}` : `${index}:${nodeKind(node)}`;
}

function reportUnknownComponent(type: string, available: string[]): void {
  if (process.env["NODE_ENV"] !== "production") {
    console.error(
      `[leopard-ui/generative-ui] Unknown component "${type}". ` +
        `Available components: ${available.join(", ") || "(none)"}.`,
    );
  }
}
