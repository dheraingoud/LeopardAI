"use client";

import { Component, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Chart } from "@/leopard-ui/diagrammatic/spec";
import { cn } from "@/lib/utils";
import { mono, paper } from "../surfaces";
import { type ChartSpec } from "./registry";
import { toUpstreamSpec } from "./upstream-spec";

// Leopard chart surface — every forked diagrammatic form, themed with the
// --dg-* palette globals.css already maps onto --chart-*.

type BoundaryProps = { children: ReactNode };
type BoundaryState = { failed: boolean };

class ChartBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error("[leopard-chart]", error?.message);
  }

  render() {
    if (this.state.failed) {
      return (
        <p className={cn(mono, "text-muted-foreground text-[11px]")}>
          Chart unavailable
        </p>
      );
    }
    return this.props.children;
  }
}

const MIN_CHART_WIDTH = 300;
const MAX_CHART_WIDTH = 640;

function useColumnWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const column = ref.current;
    if (!column) return;
    const measure = () =>
      setWidth(Math.round(Math.min(MAX_CHART_WIDTH, Math.max(MIN_CHART_WIDTH, column.clientWidth))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function ChartFigure({ spec, width }: { spec: ChartSpec; width?: number }) {
  let upstream;
  try {
    upstream = toUpstreamSpec(spec);
  } catch {
    return (
      <p className={cn(mono, "text-muted-foreground text-[11px]")}>
        Chart unavailable
      </p>
    );
  }
  return (
    <ChartBoundary>
      <Chart spec={width && !("width" in upstream) ? { ...upstream, width } : upstream} />
    </ChartBoundary>
  );
}

export function LeopardChart({ spec }: { spec: ChartSpec }) {
  const { ref, width } = useColumnWidth();
  return (
    <div data-dg-motion="" className={cn(paper, "rounded-xl p-4 my-2")}>
      {spec.title ? (
        <p
          className={cn(
            mono,
            "text-muted-foreground mb-3 text-[11px] uppercase tracking-wider",
          )}
        >
          {spec.title}
        </p>
      ) : null}
      <div ref={ref} className="text-foreground overflow-x-auto">
        <ChartFigure spec={spec} width={width} />
      </div>
    </div>
  );
}
