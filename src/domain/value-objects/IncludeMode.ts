export type IncludeMode = "none" | "full" | "compressed";

const NEXT_INCLUDE_MODE: Readonly<Record<IncludeMode, IncludeMode>> = {
  none: "full",
  full: "compressed",
  compressed: "none",
};

/** Estado siguiente en el ciclo de selección: none -> full -> compressed -> none. */
export function nextIncludeMode(mode: IncludeMode): IncludeMode {
  return NEXT_INCLUDE_MODE[mode];
}

export function isIncluded(mode: IncludeMode): boolean {
  return mode !== "none";
}
