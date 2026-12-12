import { createContext, use, type ReactNode } from "react";

/**
 * BlueCode: with nothing to send, ComposerPrimaryActions hands its primary slot to the mic it was
 * given as children, which then takes the solid send look. The value is the idle send, for a
 * composer with no mic to draw in its place, so the slot is never empty. Null outside that state.
 */
export const ComposerPrimarySlot = createContext<ReactNode>(null);

/** Stands where the mic would be in a composer without dictation: the idle send keeps its place. */
export function ComposerIdleSend(): ReactNode {
  return use(ComposerPrimarySlot);
}
