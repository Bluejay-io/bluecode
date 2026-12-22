import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { beforeEach, expect, it } from "vite-plus/test";

import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { type ThreadPopout, useThreadPopoutStore } from "../threadPopoutStore";
import { revealThreadTerminal } from "./revealThreadTerminal";

const threadRef = scopeThreadRef(EnvironmentId.make("local"), ThreadId.make("settled-thread"));

beforeEach(() => {
  useTerminalUiStateStore.setState({
    terminalUiStateByThreadKey: {},
    suppressedTerminalIdsByThreadKey: {},
  });
  useRightPanelStore.setState({ byThreadKey: {} });
  useThreadPopoutStore.setState({ popouts: [] });
});

const panelState = () =>
  selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef);
const drawerState = () =>
  selectThreadTerminalUiState(
    useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
    threadRef,
  );

it("reopens the existing panel and selects a running terminal in its split", () => {
  const panels = useRightPanelStore.getState();
  panels.openTerminal(threadRef, "terminal-1");
  const surfaceId = selectThreadRightPanelState(
    useRightPanelStore.getState().byThreadKey,
    threadRef,
  ).activeSurfaceId!;
  panels.splitTerminal(threadRef, surfaceId, "setup-install");
  panels.activateTerminal(threadRef, surfaceId, "terminal-1");
  panels.close(threadRef);

  revealThreadTerminal(threadRef, "setup-install", { sheetLayout: false });
  expect(
    selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef),
  ).toMatchObject({
    isOpen: true,
    activeSurfaceId: surfaceId,
    surfaces: [
      {
        terminalIds: ["terminal-1", "setup-install"],
        activeTerminalId: "setup-install",
      },
    ],
  });
  expect(
    selectThreadTerminalUiState(
      useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
      threadRef,
    ).terminalIds,
  ).toEqual([]);
});

// BlueCode: there is no drawer. In the three tests that upstream wrote for one, a terminal no
// panel tab shows yet opens as a tab of the panel, whatever the panel's layout.
const expectTerminalTab = (terminalId: string) => {
  const panel = panelState();
  expect(panel.isOpen).toBe(true);
  expect(panel.surfaces.find((surface) => surface.id === panel.activeSurfaceId)).toMatchObject({
    kind: "terminal",
    terminalIds: [terminalId],
  });
  expect(drawerState().terminalIds).toEqual([]);
};

it("opens the terminal it reveals as a tab of a maximized panel", () => {
  const panels = useRightPanelStore.getState();
  panels.open(threadRef, "diff");
  panels.setMaximized(threadRef, true);

  revealThreadTerminal(threadRef, "drawer-terminal", { sheetLayout: false });

  expectTerminalTab("drawer-terminal");
  expect(panelState().maximized).toBe(true);
});

it("keeps the panel maximized when the terminal it reveals is in the panel", () => {
  const panels = useRightPanelStore.getState();
  panels.openTerminal(threadRef, "panel-terminal");
  panels.setMaximized(threadRef, true);

  revealThreadTerminal(threadRef, "panel-terminal", { sheetLayout: true });

  expect(panelState()).toMatchObject({ isOpen: true, maximized: true });
  expect(drawerState().terminalIds).toEqual([]);
});

it("opens the terminal it reveals as a tab of a sheet panel", () => {
  useRightPanelStore.getState().open(threadRef, "diff");

  revealThreadTerminal(threadRef, "drawer-terminal", { sheetLayout: true });

  expectTerminalTab("drawer-terminal");
});

it("opens the terminal it reveals as a tab when the thread is popped out", () => {
  const panels = useRightPanelStore.getState();
  panels.openThread(threadRef, ThreadId.make("side-chat"));
  panels.setMaximized(threadRef, true);
  const popout = { key: scopedThreadKey(threadRef), threadRef, window: {} } as ThreadPopout;
  useThreadPopoutStore.setState({ popouts: [popout] });

  revealThreadTerminal(threadRef, "drawer-terminal", { sheetLayout: true });

  expectTerminalTab("drawer-terminal");
});
