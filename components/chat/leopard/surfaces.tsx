"use client";

// the whole kit. recipes mapped to leopard's amber/solid
// tokens.

export const paper = "border border-hairline bg-card";

export const floating = "border border-border bg-popover shadow-float";

export const field = "bg-wash";

export const fieldInteractive =
  "bg-wash transition-colors hover:bg-fill";

export const pressable =
  "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.96] motion-reduce:transition-none";

export const ghostButton =
  "flex items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,scale] duration-150 hover:bg-fill hover:text-foreground active:scale-[0.96] focus-visible:ring-1 focus-visible:ring-ring/40 motion-reduce:transition-none";

// The ONE solid-amber action (Allow once / selected suggestion) — matches the
// send-button tint (255,180,0).
export const inkButton =
  "bg-primary text-primary-foreground transition-[filter,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:brightness-110 active:scale-[0.96] motion-reduce:transition-none";

export const iconSwap =
  "[grid-area:1/1] transition-[opacity,scale,filter] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none";

export const iconSwapIn = "scale-100 opacity-100 blur-none";

export const iconSwapOut = "scale-[0.25] opacity-0 blur-[4px]";

// Live/active accent — upstream blue remapped to leopard amber.
export const live = "text-brand";

export const mono = "font-mono text-[11px] tracking-tight";

export const codeScroll = "overflow-x-auto";

export const codeSurface = "w-max min-w-full";
