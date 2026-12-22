// A quiet line for a step that did not run to the end: the user declined it, or the turn stopped.

export function StoppedChip({ reason, name }: { reason: "declined" | "interrupted"; name: string }) {
  return (
    <div className="my-2 inline-flex items-center gap-2 rounded-lg border border-hairline bg-wash px-3 py-1.5 text-[12px] text-muted-foreground">
      <span className="font-mono text-[10px] uppercase tracking-wide">{reason}</span>
      <span className="font-medium">{name}</span>
      {reason === "declined" ? "— you blocked this action" : "— the turn stopped before it finished"}
    </div>
  );
}
