import type { ScopedThreadRef } from "@t3tools/contracts";

import { type RightPanelSurface, useRightPanelStore } from "../rightPanelStore";

/** Closes the thread's panel. */
export function closeRightPanel(
  threadRef: ScopedThreadRef,
  // BlueCode: unused; closing the panel just closes it, its browser or device never floats.
  _activeSurface: RightPanelSurface | null,
): void {
  const panels = useRightPanelStore.getState();
  panels.setMaximized(threadRef, false);
  panels.close(threadRef);
}
