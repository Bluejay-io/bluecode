import type { ScopedThreadRef } from "@t3tools/contracts";

import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import { focusTerminalOnNavigation } from "./terminalFocus";

/** `sheetLayout`: whether the window that shows the thread draws its panel as a sheet. */
export function revealThreadTerminal(
  threadRef: ScopedThreadRef,
  terminalId: string,
  // BlueCode: unused; the terminal opens in the panel, so no panel can cover it.
  _options?: { readonly sheetLayout: boolean },
) {
  const panels = useRightPanelStore.getState();
  const surface = selectThreadRightPanelState(panels.byThreadKey, threadRef).surfaces.find(
    (surface) => surface.kind === "terminal" && surface.terminalIds.includes(terminalId),
  );
  if (surface) {
    panels.activateTerminal(threadRef, surface.id, terminalId);
    panels.activateSurface(threadRef, surface.id);
    focusTerminalOnNavigation(threadRef, terminalId);
    return;
  }
  // BlueCode: a terminal no panel tab shows yet opens in its own tab; there is no drawer.
  panels.openTerminal(threadRef, terminalId);
  focusTerminalOnNavigation(threadRef, terminalId);
}
