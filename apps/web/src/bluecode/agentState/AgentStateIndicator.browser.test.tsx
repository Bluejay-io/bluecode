import { expect, it } from "vite-plus/test";

import "~/index.css";
import { render } from "../../../test/render";
import type { AgentState } from "./agentState";
import { AgentStateIndicator } from "./AgentStateIndicator";

const STATES = [
  "starting",
  "working",
  "waiting",
  "approval",
  "input",
  "action",
  "request",
  "limited",
  "failed",
  "unread",
  "woke",
] as const satisfies ReadonlyArray<AgentState>;

it.each(STATES)("the %s glyph draws and holds still", async (state) => {
  await using screen = await render(<AgentStateIndicator state={state} labelled />);
  const glyph = screen.getByRole("img").first().element();
  expect(glyph.querySelector("svg")?.getBoundingClientRect().width).toBe(12);
  expect(glyph.getAnimations({ subtree: true })).toEqual([]);
});
