import { msg, type Msg } from "gt-react";

import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { SidebarThreadSummary } from "~/types";

/**
 * Everything a thread's agent can be doing, as one value every surface draws the same way:
 * busy states are a dashed ring, states that need the user are a filled disc, and a finished turn
 * the user has not opened is a message dot.
 */
export type AgentState =
  | "idle"
  | "starting"
  | "working"
  | "waiting"
  | "approval"
  | "input"
  | "action"
  | "request"
  | "limited"
  | "failed"
  | "unread"
  | "woke";

export function agentStateOf(
  status: ThreadListStatus,
  flags: { readonly isUnread: boolean; readonly isWoke: boolean },
): AgentState {
  switch (status) {
    case "preparing":
      return "starting";
    case "ready":
      return flags.isWoke ? "woke" : flags.isUnread ? "unread" : "idle";
    // Not something the agent is doing; the sidebar row draws its own connection icon.
    case "connecting":
    case "reconnecting":
    case "offline":
      return "idle";
    default:
      return status;
  }
}

/** For surfaces that hold only the shell, such as tabs: snooze wakes belong to the sidebar. */
export function agentStateOfShell(
  shell: SidebarThreadSummary,
  lastVisitedAt: string | undefined,
): AgentState {
  const thread = { ...shell, lastVisitedAt };
  return agentStateOf(resolveThreadListRowStatus(thread), {
    isUnread: hasUnseenCompletion(thread),
    isWoke: false,
  });
}

// Reuses the sidebar's existing strings so every locale already has them.
export const AGENT_STATE_LABELS = {
  starting: msg("Connecting"),
  working: msg("Working"),
  waiting: msg("Waiting"),
  approval: msg("Pending Approval"),
  input: msg("Awaiting Input"),
  action: msg({
    context: "thread status: the agent waits until the user does something outside the thread",
  })`Needs you`,
  request: msg("Guest Request"),
  limited: msg({ context: "thread status: usage limited" })`Limited`,
  failed: msg("Failed"),
  unread: msg("Completed"),
  woke: msg({ context: "thread status: woke from snooze" })`Woke`,
} as const satisfies Record<Exclude<AgentState, "idle">, string | Msg>;
