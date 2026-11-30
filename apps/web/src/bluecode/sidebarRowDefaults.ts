import {
  isDefaultSidebarRowLayout as isDefaultLayout,
  resolveSidebarRowLayout as resolveLayout,
  storedSidebarRowLayout as storedLayout,
  type SidebarRowLayout,
  type StoredSidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";

// BlueCode's card is two lines until someone arranges it: the title leads, and the project sits
// under it beside the environment.
const BLUECODE_DEFAULT_STORED_LAYOUT: NonNullable<Parameters<typeof resolveLayout>[1]> = {
  top: ["title", "time"],
  middle: [],
  bottom: [
    "projectIcon",
    "projectName",
    "environment:wide",
    "spacer",
    "terminals",
    "subagents",
    "pullRequest",
    "issues",
    "agents",
  ],
  hidden: ["branch:wide"],
};

export const resolveSidebarRowLayout = (stored: StoredSidebarRowLayout) =>
  resolveLayout(stored, BLUECODE_DEFAULT_STORED_LAYOUT);

export const isDefaultSidebarRowLayout = (layout: SidebarRowLayout) =>
  isDefaultLayout(layout, BLUECODE_DEFAULT_STORED_LAYOUT);

export const storedSidebarRowLayout = (layout: SidebarRowLayout) =>
  storedLayout(layout, BLUECODE_DEFAULT_STORED_LAYOUT);

export const DEFAULT_SIDEBAR_ROW_LAYOUT = resolveSidebarRowLayout({});
