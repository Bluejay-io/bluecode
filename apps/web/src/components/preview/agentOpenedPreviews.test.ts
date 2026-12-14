import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  DEFAULT_CLIENT_SETTINGS,
  type DeviceServiceState,
  type EnvironmentId,
  type PreviewSessionSnapshot,
  type ServerConfig,
  ThreadId,
} from "@t3tools/contracts";
import { Atom, AtomRegistry } from "effect/reactivity";
import { describe, expect, it, vi } from "vite-plus/test";

import { setAgentBrowserScreenForTests } from "../../bluecode/agentTakeoverPanel";
import { __setClientSettingsForTests } from "../../hooks/useSettings";

import { browserMiniPlayerSource, usePreviewMiniPlayerStore } from "../../previewMiniPlayerStore";
import {
  __testing as previewStateTesting,
  applyPreviewServerEvent,
  applyPreviewServerSnapshot,
  beginPreviewSessionClose,
  cancelPreviewSessionClose,
  readThreadPreviewState,
  reconcilePreviewServerSessions,
  resetPreviewStateForTests,
  setActivePreviewTab,
} from "../../previewStateStore";
import { hostRightPanel, useRightPanelStore } from "../../rightPanelStore";
import {
  applyDeviceSnapshot,
  dockFloatingPreviewInPanel,
  followPreviewSessions,
  panelBrowserTabId,
  resetDeviceSessionBaselinesForTests,
  revealServerTabs,
  shouldWatchEnvironmentDevices,
  startAgentOpenedPreviews,
  startEnvironmentDeviceWatches,
} from "./agentOpenedPreviews";

vi.mock("../../state/entities", () => ({
  readEnvironmentSupportsServerBrowser: () => true,
}));

const ref = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-1"));
const threadKey = scopedThreadKey(ref);

const device = {
  hostId: "local",
  id: "pixel",
  platform: "android",
  name: "Pixel 8",
  version: "15",
  booted: true,
  physical: false,
} as const;

const session = {
  threadId: ref.threadId,
  hostId: "local",
  deviceId: "pixel",
  platform: "android",
  openedAt: "2026-01-01T00:00:00.000Z",
} as const;

const deviceState = (input: {
  readonly sessions?: ReadonlyArray<
    Omit<typeof session, "openedAt"> & { readonly openedAt: string }
  >;
  readonly devices?: ReadonlyArray<typeof device>;
}) =>
  ({
    hosts: [],
    hostStatus: "ready",
    hostStatuses: {},
    devices: input.devices ?? [device],
    sessions: input.sessions ?? [],
    onboardingCompleted: true,
    agentAccessEnabled: true,
    hubBasePath: "/api/device-hub",
    revision: 0,
  }) as unknown as DeviceServiceState;

const layout = { sheetLayout: false };

function setup() {
  resetPreviewStateForTests();
  resetDeviceSessionBaselinesForTests();
  usePreviewMiniPlayerStore.setState({ byThreadKey: {} });
  useRightPanelStore.setState({ byThreadKey: {} });
  __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
  setAgentBrowserScreenForTests(null);
}

const miniPlayerSource = () => usePreviewMiniPlayerStore.getState().byThreadKey[threadKey]?.source;
const deviceTargets = (key = threadKey) =>
  useRightPanelStore
    .getState()
    .byThreadKey[key]?.surfaces.filter((surface) => surface.kind === "device")
    .map((surface) => surface.target) ?? [];

describe("applyDeviceSnapshot", () => {
  it("treats the first snapshot as a baseline and opens a panel tab for sessions that start later", () => {
    setup();
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);
    expect(deviceTargets()).toEqual([]);

    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [] }), layout);
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);
    expect(deviceTargets()).toMatchObject([{ deviceId: "pixel" }]);
    expect(miniPlayerSource()).toBeUndefined();
  });

  it("closes a floating device when its session ends, even before a baseline", () => {
    setup();
    usePreviewMiniPlayerStore.getState().open(ref, {
      kind: "device",
      hostId: "local",
      deviceId: "pixel",
      platform: "android",
      name: "Pixel 8",
    });
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);
    expect(miniPlayerSource()).toMatchObject({ kind: "device" });

    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [] }), layout);
    expect(miniPlayerSource()).toBeUndefined();
  });

  it("opens a device for a thread that had no sessions when the baseline was taken", () => {
    setup();
    const otherRef = scopeThreadRef(ref.environmentId, ThreadId.make("thread-2"));
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);
    applyDeviceSnapshot(
      ref.environmentId,
      deviceState({ sessions: [session, { ...session, threadId: otherRef.threadId }] }),
      layout,
    );
    expect(deviceTargets()).toEqual([]);
    expect(deviceTargets(scopedThreadKey(otherRef))).toMatchObject([{ deviceId: "pixel" }]);
  });
});

describe("dockFloatingPreviewInPanel", () => {
  it("ends the float when the reopened panel shows that browser, and keeps other floats", () => {
    setup();
    useRightPanelStore.getState().openBrowser(ref, "tab_panel");
    useRightPanelStore.getState().close(ref);
    usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource("tab_panel"));
    dockFloatingPreviewInPanel(ref);
    expect(miniPlayerSource()).toEqual(browserMiniPlayerSource("tab_panel"));

    useRightPanelStore.getState().toggleVisibility(ref);
    dockFloatingPreviewInPanel(ref);
    expect(miniPlayerSource()).toBeUndefined();

    usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource("tab_other"));
    dockFloatingPreviewInPanel(ref);
    expect(miniPlayerSource()).toEqual(browserMiniPlayerSource("tab_other"));
  });
});

describe("revealServerTabs", () => {
  const tab = (tabId: string, force?: boolean): PreviewSessionSnapshot => ({
    threadId: "thread-1",
    tabId,
    navStatus: { _tag: "Loading", url: "http://localhost:5173/", title: "" },
    canGoBack: false,
    canGoForward: false,
    updatedAt: "2026-01-01T00:00:00.000Z",
    runtime: "server",
    reveal: true,
    ...(force === undefined ? {} : { revealRequest: { id: "r1", force } }),
  });
  const floatingTabId = () => {
    const source = miniPlayerSource();
    return source?.kind === "browser" ? source.tabId : null;
  };

  it("never floats; a forced reveal opens its panel tab", () => {
    setup();
    const userActionRevision = useRightPanelStore.getState().getUserActionRevision(ref);
    revealServerTabs(ref, [tab("tab_plain")]);
    expect(floatingTabId()).toBeNull();
    expect(useRightPanelStore.getState().byThreadKey[threadKey]).toBeUndefined();
    setAgentBrowserScreenForTests({ threadKey, beside: false });
    revealServerTabs(ref, [tab("tab_forced", true)]);
    expect(floatingTabId()).toBeNull();
    expect(useRightPanelStore.getState().byThreadKey[threadKey]).toMatchObject({
      isOpen: true,
      activeSurfaceId: "browser:tab_forced",
    });
    expect(useRightPanelStore.getState().getUserActionRevision(ref)).toBe(userActionRevision);
  });

  const panel = () => useRightPanelStore.getState().byThreadKey[threadKey];
  const besideChat = { threadKey, beside: true };

  it("an agent's reveal opens the panel on its tab only beside the thread on screen", () => {
    setup();
    const userActionRevision = useRightPanelStore.getState().getUserActionRevision(ref);
    setAgentBrowserScreenForTests({ threadKey: "env-1:other-thread", beside: true });
    revealServerTabs(ref, [tab("tab_a", false)]);
    expect(panel()).toBeUndefined();

    // Full width and sheet layouts would cover the chat; the tab-row pill shows the agent instead.
    setAgentBrowserScreenForTests({ threadKey, beside: false });
    revealServerTabs(ref, [tab("tab_a", false)]);
    expect(panel()).toBeUndefined();

    setAgentBrowserScreenForTests(besideChat);
    __setClientSettingsForTests({
      ...DEFAULT_CLIENT_SETTINGS,
      browserAutoShowFloatingPreview: false,
    });
    revealServerTabs(ref, [tab("tab_a", false)]);
    expect(panel()).toBeUndefined();

    __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
    revealServerTabs(ref, [tab("tab_a", false)]);
    expect(panel()).toMatchObject({ isOpen: true, activeSurfaceId: "browser:tab_a" });
    expect(useRightPanelStore.getState().getUserActionRevision(ref)).toBe(userActionRevision);
  });

  it("keeps a tab the user closed, or closed the panel on, shut to later reveals", () => {
    setup();
    setAgentBrowserScreenForTests(besideChat);
    revealServerTabs(ref, [tab("tab_a", false)]);
    useRightPanelStore.getState().close(ref);
    revealServerTabs(ref, [tab("tab_a", false)]);
    expect(panel()?.isOpen).toBe(false);
    // The dismissal is saved with the panel, so a reload mid-run does not reopen it.
    const saved = useRightPanelStore.persist
      .getOptions()
      .partialize?.(useRightPanelStore.getState());
    expect(saved).toMatchObject({
      byThreadKey: { [threadKey]: { dismissedDeviceSurfaceIds: ["browser:tab_a"] } },
    });

    revealServerTabs(ref, [tab("tab_b", false)]);
    useRightPanelStore.getState().closeSurface(ref, "browser:tab_b");
    revealServerTabs(ref, [tab("tab_b", false)]);
    expect(panel()?.activeSurfaceId).not.toBe("browser:tab_b");

    // An explicit `open: true` still shows it, and showing it again lifts the dismissal.
    revealServerTabs(ref, [tab("tab_a", true)]);
    expect(panel()).toMatchObject({ isOpen: true, activeSurfaceId: "browser:tab_a" });
    useRightPanelStore.getState().openBrowser(ref, "tab_a");
    expect(panel()?.dismissedDeviceSurfaceIds).toEqual(["browser:tab_b"]);
  });

  it("lets a thread opened on its chat at full width reveal its browser again in split view", () => {
    setup();
    setAgentBrowserScreenForTests(besideChat);
    revealServerTabs(ref, [tab("tab_a", false)]);
    // Full width, arriving from a thread with its panel hidden hides this one: navigation, not a dismissal.
    setAgentBrowserScreenForTests({ threadKey, beside: false });
    const from = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-2"));
    useRightPanelStore.getState().open(from, "diff");
    useRightPanelStore.getState().close(from);
    useRightPanelStore.getState().carryPanel(from, ref, true);
    expect(panel()?.isOpen).toBe(false);

    setAgentBrowserScreenForTests(besideChat);
    revealServerTabs(ref, [tab("tab_a", false)]);
    expect(panel()).toMatchObject({ isOpen: true, activeSurfaceId: "browser:tab_a" });
  });

  it("lifts a dismissal when the user brings the tab back by minimizing, without moving focus", () => {
    setup();
    setAgentBrowserScreenForTests(besideChat);
    revealServerTabs(ref, [tab("tab_a", false)]);
    useRightPanelStore.getState().close(ref);
    expect(panel()?.dismissedDeviceSurfaceIds).toEqual(["browser:tab_a"]);

    const userActionRevision = useRightPanelStore.getState().getUserActionRevision(ref);
    useRightPanelStore.getState().restoreSurface(ref, "browser:tab_a");
    expect(panel()).toMatchObject({ isOpen: true, activeSurfaceId: "browser:tab_a" });
    expect(panel()?.dismissedDeviceSurfaceIds ?? []).toEqual([]);
    expect(useRightPanelStore.getState().getUserActionRevision(ref)).toBe(userActionRevision);
  });

  it("a forced reveal never changes the panel of a thread that is not on screen", () => {
    setup();
    useRightPanelStore.getState().openBrowser(ref, "tab_a");
    useRightPanelStore.getState().open(ref, "diff");
    useRightPanelStore.getState().close(ref);
    const before = panel();

    // Settings or another thread is in front, so no thread, or another one, is registered.
    for (const screen of [null, { threadKey: "env-1:other-thread", beside: true }]) {
      setAgentBrowserScreenForTests(screen);
      revealServerTabs(ref, [tab("tab_a", true), tab("tab_b", true)]);
      expect(panel()).toBe(before);
    }
  });

  // BlueCode: nothing floats, and a panel the user closed on the tab stays shut.
  it("does not float a revealed tab that is only in the closed panel", () => {
    setup();
    setAgentBrowserScreenForTests(besideChat);
    useRightPanelStore.getState().openBrowser(ref, "tab_a");
    useRightPanelStore.getState().close(ref);
    revealServerTabs(ref, [tab("tab_a", false)]);
    expect(floatingTabId()).toBeNull();
    expect(panel()?.isOpen).toBe(false);
  });

  it("ends the float of a tab a forced reveal docks in the panel", () => {
    setup();
    useRightPanelStore.getState().openBrowser(ref, "tab_a");
    useRightPanelStore.getState().openBrowser(ref, "tab_b");
    usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource("tab_a"));
    // BlueCode: a reveal needs its thread on screen, and takes no float option.
    setAgentBrowserScreenForTests(besideChat);
    revealServerTabs(ref, [tab("tab_a", true)]);
    expect(useRightPanelStore.getState().byThreadKey[threadKey]?.activeSurfaceId).toBe(
      "browser:tab_a",
    );
    expect(floatingTabId()).toBeNull();
  });

  // BlueCode: nothing floats and the host's panel cannot hold another thread's browser, so a
  // hosted side chat's reveal leaves the host's chat and panel as they are (upstream floats it).
  it("leaves the host alone when a side chat its panel hosts reveals a tab", () => {
    setup();
    const sideChatRef = scopeThreadRef(ref.environmentId, ThreadId.make("side-chat-1"));
    const stopHosting = hostRightPanel(sideChatRef, ref);
    try {
      useRightPanelStore.getState().openThread(ref, sideChatRef.threadId);
      setAgentBrowserScreenForTests(besideChat);
      const before = useRightPanelStore.getState().byThreadKey[threadKey];
      revealServerTabs(sideChatRef, [{ ...tab("tab_side", true), threadId: "side-chat-1" }]);
      expect(useRightPanelStore.getState().byThreadKey[threadKey]).toBe(before);
      expect(floatingTabId()).toBeNull();
    } finally {
      stopHosting();
    }
  });
});

describe("followPreviewSessions", () => {
  const snapshot = (tabId: string, reveal = true): PreviewSessionSnapshot => ({
    threadId: "thread-1",
    tabId,
    navStatus: { _tag: "Loading", url: "http://localhost:5173/", title: "" },
    canGoBack: false,
    canGoForward: false,
    updatedAt: "2026-01-01T00:00:00.000Z",
    runtime: "server",
    reveal,
  });
  const previewState = (sessions: ReadonlyArray<PreviewSessionSnapshot>, listLoaded = true) => ({
    ...previewStateTesting.EMPTY_THREAD_PREVIEW_STATE,
    listLoaded,
    sessions: Object.fromEntries(sessions.map((entry) => [entry.tabId, entry])),
  });
  const browserTabs = () =>
    useRightPanelStore
      .getState()
      .byThreadKey[threadKey]?.surfaces.filter((surface) => surface.kind === "preview")
      .map((surface) => surface.id) ?? [];

  it("adds visible sessions as tabs and drops tabs whose session ended", () => {
    setup();
    useRightPanelStore.getState().openBrowser(ref, "tab_gone");
    followPreviewSessions(ref, previewState([snapshot("tab_a"), snapshot("tab_hidden", false)]));
    expect(browserTabs()).toEqual(["browser:tab_a"]);
  });

  it("waits for the first server list before treating missing sessions as closed", () => {
    setup();
    useRightPanelStore.getState().openBrowser(ref, "tab_a");
    usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource("tab_a"));
    followPreviewSessions(ref, previewState([], false));
    expect(browserTabs()).toEqual(["browser:tab_a"]);
    expect(miniPlayerSource()).toMatchObject({ kind: "browser", tabId: "tab_a" });

    followPreviewSessions(ref, previewState([]));
    expect(browserTabs()).toEqual([]);
    expect(miniPlayerSource()).toBeUndefined();
  });

  it("ends the float of a tab the open panel falls back to when its tab closes", () => {
    setup();
    useRightPanelStore.getState().openBrowser(ref, "tab_b");
    useRightPanelStore.getState().openBrowser(ref, "tab_a");
    usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource("tab_b"));
    followPreviewSessions(ref, previewState([snapshot("tab_b")]));
    expect(browserTabs()).toEqual(["browser:tab_b"]);
    expect(miniPlayerSource()).toBeUndefined();
  });

  it("ends a side chat's float over its host chat when the side chat's tab closes", () => {
    setup();
    const sideChatRef = scopeThreadRef(ref.environmentId, ThreadId.make("side-chat-1"));
    const stopHosting = hostRightPanel(sideChatRef, ref);
    try {
      usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource("tab_own"));
      followPreviewSessions(sideChatRef, previewState([]));
      expect(miniPlayerSource()).toMatchObject({ tabId: "tab_own" });

      usePreviewMiniPlayerStore
        .getState()
        .open(ref, browserMiniPlayerSource("tab_side", sideChatRef.threadId));
      followPreviewSessions(sideChatRef, previewState([snapshot("tab_side")]));
      expect(miniPlayerSource()).toMatchObject({ tabId: "tab_side" });
      followPreviewSessions(sideChatRef, previewState([]));
      expect(miniPlayerSource()).toBeUndefined();
    } finally {
      stopHosting();
    }
  });

  it("opens the person's tab from the shortcut while an agent's hidden tab is active", () => {
    const tabs = [snapshot("tab_a"), snapshot("tab_b"), snapshot("tab_agent", false)];
    const pick = (
      activeTabId: string,
      panelTabId: string | null,
      sessions = tabs,
      closing: string[] = [],
    ) =>
      panelBrowserTabId(
        { ...previewState(sessions), activeTabId, closingTabIds: new Set(closing) },
        panelTabId,
      );
    expect(pick("tab_agent", "tab_a")).toBe("tab_a");
    expect(pick("tab_agent", null)).toBe("tab_b");
    expect(pick("tab_agent", null, tabs, ["tab_b"])).toBe("tab_a");
    expect(pick("tab_agent", null, [snapshot("tab_agent", false)])).toBeNull();
    expect(pick("tab_a", "tab_b")).toBe("tab_a");
  });
});

describe("startAgentOpenedPreviews", () => {
  const serverEpoch = "server-a";
  const serverTab = (overrides: Partial<PreviewSessionSnapshot> = {}): PreviewSessionSnapshot => ({
    threadId: "thread-1",
    tabId: "tab_a",
    navStatus: { _tag: "Loading", url: "http://localhost:5173/", title: "" },
    canGoBack: false,
    canGoForward: false,
    updatedAt: "2026-01-01T00:00:00.000Z",
    runtime: "server",
    reveal: true,
    ...overrides,
  });
  const following = () => {
    setup();
    return { [Symbol.dispose]: startAgentOpenedPreviews() };
  };
  const navigated = (revision: number, snapshot: PreviewSessionSnapshot) =>
    applyPreviewServerEvent(ref, {
      type: "navigated",
      threadId: "thread-1",
      tabId: snapshot.tabId,
      createdAt: snapshot.updatedAt,
      snapshot,
      serverEpoch,
      revision,
    });
  const floatingTabId = () => {
    const source = miniPlayerSource();
    return source?.kind === "browser" ? source.tabId : null;
  };
  const browserTabs = (threadKeyToRead = threadKey) =>
    useRightPanelStore
      .getState()
      .byThreadKey[threadKeyToRead]?.surfaces.filter((surface) => surface.kind === "preview")
      .map((surface) => surface.id);

  it("treats the first list as a baseline and gives tabs opened later a panel tab, never a float", () => {
    using _following = following();
    reconcilePreviewServerSessions(ref, {
      sessions: [serverTab({ tabId: "tab_restored" })],
      serverEpoch,
      revision: 1,
    });
    expect(floatingTabId()).toBeNull();
    expect(browserTabs()).toEqual(["browser:tab_restored"]);

    const opened = serverTab({ tabId: "tab_agent" });
    applyPreviewServerEvent(ref, {
      type: "opened",
      threadId: "thread-1",
      tabId: opened.tabId,
      createdAt: opened.updatedAt,
      snapshot: opened,
      serverEpoch,
      revision: 2,
    });
    expect(floatingTabId()).toBeNull();
    expect(browserTabs()).toEqual(["browser:tab_restored", "browser:tab_agent"]);
  });

  it("reveals an existing tab only for a new reveal request", () => {
    using _following = following();
    setAgentBrowserScreenForTests({ threadKey, beside: false });
    const tab = serverTab({ revealRequest: { id: "r1", force: false } });
    const other = serverTab({ tabId: "tab_b", updatedAt: "2026-01-01T00:00:01.000Z" });
    reconcilePreviewServerSessions(ref, { sessions: [tab, other], serverEpoch, revision: 1 });

    navigated(2, { ...tab, updatedAt: "2026-01-01T00:00:01.000Z" });
    expect(floatingTabId()).toBeNull();

    useRightPanelStore.getState().openBrowser(ref, other.tabId);
    expect(readThreadPreviewState(ref).activeTabId).toBe("tab_b");
    navigated(3, {
      ...tab,
      revealRequest: { id: "r2", force: true },
      updatedAt: "2026-01-01T00:00:02.000Z",
    });
    expect(useRightPanelStore.getState().byThreadKey[threadKey]?.activeSurfaceId).toBe(
      "browser:tab_a",
    );
    expect(readThreadPreviewState(ref).activeTabId).toBe("tab_a");
  });

  it("makes the tab the panel falls back to the active preview when the server closes its tab", () => {
    using _following = following();
    // Tab B was touched last, so the latest-tab fallback differs from the panel's first tab.
    const tabA = serverTab({ tabId: "tab_a", updatedAt: "2026-01-01T00:00:00.000Z" });
    const tabB = serverTab({ tabId: "tab_b", updatedAt: "2026-01-01T00:00:02.000Z" });
    const tabC = serverTab({ tabId: "tab_c", updatedAt: "2026-01-01T00:00:01.000Z" });
    reconcilePreviewServerSessions(ref, { sessions: [tabA, tabB, tabC], serverEpoch, revision: 1 });
    useRightPanelStore.getState().openBrowser(ref, tabC.tabId);
    setActivePreviewTab(ref, tabC.tabId);

    applyPreviewServerEvent(ref, {
      type: "closed",
      threadId: "thread-1",
      tabId: tabC.tabId,
      createdAt: "2026-01-01T00:00:03.000Z",
      serverEpoch,
      revision: 2,
    });
    expect(useRightPanelStore.getState().byThreadKey[threadKey]?.activeSurfaceId).toBe(
      "browser:tab_a",
    );
    expect(readThreadPreviewState(ref).activeTabId).toBe("tab_a");
  });

  it("never opens the panel for a tab an agent opened with `open: false`", () => {
    using _following = following();
    setAgentBrowserScreenForTests({ threadKey, beside: true });
    reconcilePreviewServerSessions(ref, { sessions: [], serverEpoch, revision: 1 });
    const background = serverTab({ reveal: false, automationOwner: "agent-1" });
    applyPreviewServerEvent(ref, {
      type: "opened",
      threadId: "thread-1",
      tabId: background.tabId,
      createdAt: background.updatedAt,
      snapshot: background,
      serverEpoch,
      revision: 2,
    });
    navigated(3, {
      ...background,
      agentActiveAt: "2026-01-01T00:00:03.000Z",
      updatedAt: "2026-01-01T00:00:03.000Z",
    });
    expect(useRightPanelStore.getState().byThreadKey[threadKey]?.isOpen ?? false).toBe(false);
  });

  it("leaves the panel store alone when only a tab's agent activity changes", () => {
    using _following = following();
    const tab = serverTab();
    reconcilePreviewServerSessions(ref, { sessions: [tab], serverEpoch, revision: 1 });
    const writes = vi.fn();
    const unsubscribe = useRightPanelStore.subscribe(writes);
    try {
      navigated(2, {
        ...tab,
        agentActiveAt: "2026-01-01T00:00:03.000Z",
        updatedAt: "2026-01-01T00:00:03.000Z",
      });
      expect(writes).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it("never reveals tabs this client opened, desktop tabs, or a tab whose close failed", () => {
    using _following = following();
    const tab = serverTab({ tabId: "tab_closing" });
    reconcilePreviewServerSessions(ref, { sessions: [tab], serverEpoch, revision: 1 });
    applyPreviewServerSnapshot(ref, serverTab({ tabId: "tab_own", reveal: undefined }));
    applyPreviewServerSnapshot(ref, { ...serverTab({ tabId: "tab_desktop" }), runtime: "desktop" });
    beginPreviewSessionClose(ref, tab.tabId);
    cancelPreviewSessionClose(ref, tab, tab.tabId);
    expect(floatingTabId()).toBeNull();
  });

  it("follows background threads and closes the floating browser when its session ends", () => {
    using _following = following();
    const other = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-2"));
    reconcilePreviewServerSessions(other, {
      sessions: [serverTab({ threadId: "thread-2", tabId: "tab_b" })],
      serverEpoch,
      revision: 1,
    });
    expect(browserTabs(scopedThreadKey(other))).toEqual(["browser:tab_b"]);

    reconcilePreviewServerSessions(ref, { sessions: [], serverEpoch, revision: 1 });
    const opened = serverTab();
    applyPreviewServerEvent(ref, {
      type: "opened",
      threadId: "thread-1",
      tabId: opened.tabId,
      createdAt: opened.updatedAt,
      snapshot: opened,
      serverEpoch,
      revision: 2,
    });
    expect(floatingTabId()).toBeNull();
    usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource("tab_a"));
    applyPreviewServerEvent(ref, {
      type: "closed",
      threadId: "thread-1",
      tabId: opened.tabId,
      createdAt: opened.updatedAt,
      serverEpoch,
      revision: 3,
    });
    expect(floatingTabId()).toBeNull();
  });

  describe("a popup tab that closes itself", () => {
    // Tab A was touched last, so falling back to the latest or first tab lands on A, not the opener.
    const tabA = serverTab({ tabId: "tab_a", updatedAt: "2026-01-01T00:00:02.000Z" });
    const tabB = serverTab({ tabId: "tab_b", updatedAt: "2026-01-01T00:00:00.000Z" });
    const popupWithOpener = {
      ...serverTab({ tabId: "tab_popup", updatedAt: "2026-01-01T00:00:01.000Z" }),
      openerTabId: "tab_b",
    };
    const popup: PreviewSessionSnapshot = popupWithOpener;
    const popupClosed = () =>
      applyPreviewServerEvent(ref, {
        type: "closed",
        threadId: "thread-1",
        tabId: popup.tabId,
        createdAt: "2026-01-01T00:00:03.000Z",
        serverEpoch,
        revision: 2,
      });

    it("returns the right panel and the active preview to its opener tab", () => {
      using _following = following();
      reconcilePreviewServerSessions(ref, {
        sessions: [tabA, tabB, popup],
        serverEpoch,
        revision: 1,
      });
      useRightPanelStore.getState().openBrowser(ref, popup.tabId);
      expect(useRightPanelStore.getState().byThreadKey[threadKey]?.activeSurfaceId).toBe(
        "browser:tab_popup",
      );

      popupClosed();
      expect(browserTabs()).toEqual(["browser:tab_a", "browser:tab_b"]);
      expect(useRightPanelStore.getState().byThreadKey[threadKey]?.activeSurfaceId).toBe(
        "browser:tab_b",
      );
      expect(readThreadPreviewState(ref).activeTabId).toBe("tab_b");
    });

    it("keeps the floating preview open on its opener tab", () => {
      using _following = following();
      reconcilePreviewServerSessions(ref, {
        sessions: [tabA, tabB, popup],
        serverEpoch,
        revision: 1,
      });
      usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource(popup.tabId));

      popupClosed();
      expect(floatingTabId()).toBe("tab_b");
    });

    it("floats nothing when the open panel already shows its opener tab", () => {
      using _following = following();
      reconcilePreviewServerSessions(ref, {
        sessions: [tabA, tabB, popup],
        serverEpoch,
        revision: 1,
      });
      useRightPanelStore.getState().openBrowser(ref, tabB.tabId);
      usePreviewMiniPlayerStore.getState().open(ref, browserMiniPlayerSource(popup.tabId));

      popupClosed();
      expect(floatingTabId()).toBeNull();
    });
  });
});

// BlueCode: a session an agent starts opens a panel tab, so these look for the tab where upstream
// looks for a float. A device floated by hand still counts as demand.
describe("startEnvironmentDeviceWatches", () => {
  const configWithDeviceSettings = (input: {
    readonly enableDeviceSupport: boolean;
    readonly enableAgentDeviceAccess: boolean;
  }) =>
    ({
      settings: input,
    }) as unknown as ServerConfig;

  it("watches an environment only when agent device access is enabled or a device is floating", () => {
    expect(shouldWatchEnvironmentDevices(undefined, false)).toBe(false);
    expect(
      shouldWatchEnvironmentDevices(
        configWithDeviceSettings({ enableDeviceSupport: false, enableAgentDeviceAccess: true }),
        false,
      ),
    ).toBe(false);
    expect(
      shouldWatchEnvironmentDevices(
        configWithDeviceSettings({ enableDeviceSupport: true, enableAgentDeviceAccess: false }),
        false,
      ),
    ).toBe(false);
    expect(
      shouldWatchEnvironmentDevices(
        configWithDeviceSettings({ enableDeviceSupport: true, enableAgentDeviceAccess: true }),
        false,
      ),
    ).toBe(true);
    expect(shouldWatchEnvironmentDevices(undefined, true)).toBe(true);
  });

  it("stays quiet when device access is off and starts/stops dynamically with settings and floating devices", () => {
    setup();
    const registry = AtomRegistry.make();
    const connectedEnvironmentIdsAtom = Atom.make<ReadonlyArray<EnvironmentId>>([
      ref.environmentId,
    ]).pipe(Atom.keepAlive);
    const serverConfigsAtom = Atom.make<ReadonlyMap<EnvironmentId, ServerConfig>>(
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: false,
            enableAgentDeviceAccess: false,
          }),
        ],
      ]),
    ).pipe(Atom.keepAlive);

    const active = new Set<EnvironmentId>();
    const watchEnvironment = vi.fn((environmentId: EnvironmentId) => {
      active.add(environmentId);
      return () => {
        active.delete(environmentId);
      };
    });

    const stop = startEnvironmentDeviceWatches({
      registry,
      connectedEnvironmentIdsAtom,
      serverConfigsAtom,
      watchEnvironment,
    });

    expect(watchEnvironment).not.toHaveBeenCalled();
    expect([...active]).toEqual([]);

    registry.set(
      serverConfigsAtom,
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: false,
          }),
        ],
      ]),
    );
    expect(watchEnvironment).not.toHaveBeenCalled();

    usePreviewMiniPlayerStore.getState().open(ref, {
      kind: "device",
      hostId: "local",
      deviceId: "pixel",
      platform: "android",
      name: "Pixel 8",
    });
    expect(watchEnvironment).toHaveBeenCalledTimes(1);
    expect([...active]).toEqual([ref.environmentId]);

    usePreviewMiniPlayerStore.getState().close(ref);
    expect([...active]).toEqual([]);

    registry.set(
      serverConfigsAtom,
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: true,
          }),
        ],
      ]),
    );
    expect(watchEnvironment).toHaveBeenCalledTimes(2);
    expect([...active]).toEqual([ref.environmentId]);

    registry.set(connectedEnvironmentIdsAtom, []);
    expect([...active]).toEqual([]);

    stop();
    registry.dispose();
  });

  it("clears the baseline when demand ends but preserves it across transient disconnects", () => {
    setup();
    const otherRef = scopeThreadRef(ref.environmentId, ThreadId.make("thread-2"));
    const otherSession = { ...session, threadId: otherRef.threadId };
    const registry = AtomRegistry.make();
    const connectedEnvironmentIdsAtom = Atom.make<ReadonlyArray<EnvironmentId>>([
      ref.environmentId,
    ]).pipe(Atom.keepAlive);
    const serverConfigsAtom = Atom.make<ReadonlyMap<EnvironmentId, ServerConfig>>(
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: false,
          }),
        ],
      ]),
    ).pipe(Atom.keepAlive);
    const stop = startEnvironmentDeviceWatches({
      registry,
      connectedEnvironmentIdsAtom,
      serverConfigsAtom,
      watchEnvironment: () => () => {},
    });

    usePreviewMiniPlayerStore.getState().open(ref, {
      kind: "device",
      hostId: "local",
      deviceId: "pixel",
      platform: "android",
      name: "Pixel 8",
    });
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);

    usePreviewMiniPlayerStore.getState().close(ref);
    usePreviewMiniPlayerStore.getState().open(ref, {
      kind: "device",
      hostId: "local",
      deviceId: "pixel",
      platform: "android",
      name: "Pixel 8",
    });
    applyDeviceSnapshot(
      ref.environmentId,
      deviceState({ sessions: [session, otherSession] }),
      layout,
    );
    expect(deviceTargets(scopedThreadKey(otherRef))).toEqual([]);

    usePreviewMiniPlayerStore.getState().close(ref);
    registry.set(
      serverConfigsAtom,
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: true,
          }),
        ],
      ]),
    );
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);

    registry.set(connectedEnvironmentIdsAtom, []);
    registry.set(connectedEnvironmentIdsAtom, [ref.environmentId]);
    applyDeviceSnapshot(
      ref.environmentId,
      deviceState({ sessions: [session, otherSession] }),
      layout,
    );
    expect(deviceTargets(scopedThreadKey(otherRef))).toMatchObject([{ deviceId: "pixel" }]);

    stop();
    registry.dispose();
  });

  it("clears the baseline when demand ends while disconnected, while keeping it if demand stays active", () => {
    setup();
    const otherRef = scopeThreadRef(ref.environmentId, ThreadId.make("thread-2"));
    const otherSession = { ...session, threadId: otherRef.threadId };
    const floatingSource = {
      kind: "device",
      hostId: "local",
      deviceId: "pixel",
      platform: "android",
      name: "Pixel 8",
    } as const;
    const registry = AtomRegistry.make();
    const connectedEnvironmentIdsAtom = Atom.make<ReadonlyArray<EnvironmentId>>([
      ref.environmentId,
    ]).pipe(Atom.keepAlive);
    const serverConfigsAtom = Atom.make<ReadonlyMap<EnvironmentId, ServerConfig>>(
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: false,
          }),
        ],
      ]),
    ).pipe(Atom.keepAlive);
    const stop = startEnvironmentDeviceWatches({
      registry,
      connectedEnvironmentIdsAtom,
      serverConfigsAtom,
      watchEnvironment: () => () => {},
    });

    // Establish a baseline while connected via floating device demand.
    usePreviewMiniPlayerStore.getState().open(ref, floatingSource);
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);

    // Disconnect while floating, then close the floating device while still disconnected.
    registry.set(connectedEnvironmentIdsAtom, []);
    usePreviewMiniPlayerStore.getState().close(ref);

    // Reconnect and float again: the first snapshot must form a fresh baseline, not diff stale sessions.
    registry.set(connectedEnvironmentIdsAtom, [ref.environmentId]);
    usePreviewMiniPlayerStore.getState().open(ref, floatingSource);
    applyDeviceSnapshot(
      ref.environmentId,
      deviceState({ sessions: [session, otherSession] }),
      layout,
    );
    expect(deviceTargets(scopedThreadKey(otherRef))).toEqual([]);

    // Contrast: disconnect and reconnect while floating demand remains active keeps the baseline.
    const thirdRef = scopeThreadRef(ref.environmentId, ThreadId.make("thread-3"));
    const thirdSession = { ...session, threadId: thirdRef.threadId };
    registry.set(connectedEnvironmentIdsAtom, []);
    registry.set(connectedEnvironmentIdsAtom, [ref.environmentId]);
    applyDeviceSnapshot(
      ref.environmentId,
      deviceState({ sessions: [session, otherSession, thirdSession] }),
      layout,
    );
    expect(deviceTargets(scopedThreadKey(thirdRef))).toMatchObject([{ deviceId: "pixel" }]);

    stop();
    registry.dispose();
  });

  it("keeps one tracked watch and cleans up cleanly when watchEnvironment re-enters synchronously", () => {
    setup();
    const otherRef = scopeThreadRef(ref.environmentId, ThreadId.make("thread-2"));
    const otherSession = { ...session, threadId: otherRef.threadId };
    const registry = AtomRegistry.make();
    const connectedEnvironmentIdsAtom = Atom.make<ReadonlyArray<EnvironmentId>>([
      ref.environmentId,
    ]).pipe(Atom.keepAlive);
    const serverConfigsAtom = Atom.make<ReadonlyMap<EnvironmentId, ServerConfig>>(
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: true,
          }),
        ],
      ]),
    ).pipe(Atom.keepAlive);

    let activeWatches = 0;
    let nextSnapshot: DeviceServiceState = deviceState({ sessions: [session] });
    const watchEnvironment = vi.fn((environmentId: EnvironmentId) => {
      activeWatches += 1;
      let stopped = false;
      // Mirrors `appAtomRegistry.subscribe(..., { immediate: true })` firing before returning.
      applyDeviceSnapshot(environmentId, nextSnapshot, layout);
      return () => {
        if (stopped) return;
        stopped = true;
        activeWatches -= 1;
      };
    });

    const stop = startEnvironmentDeviceWatches({
      registry,
      connectedEnvironmentIdsAtom,
      serverConfigsAtom,
      watchEnvironment,
    });
    expect(watchEnvironment).toHaveBeenCalledTimes(1);
    expect(activeWatches).toBe(1);

    // Reconnect with a new session in the immediate snapshot.
    registry.set(connectedEnvironmentIdsAtom, []);
    expect(activeWatches).toBe(0);
    nextSnapshot = deviceState({ sessions: [session, otherSession] });
    registry.set(connectedEnvironmentIdsAtom, [ref.environmentId]);
    expect(watchEnvironment).toHaveBeenCalledTimes(2);
    expect(activeWatches).toBe(1);
    expect(deviceTargets(scopedThreadKey(otherRef))).toMatchObject([{ deviceId: "pixel" }]);

    // Ending all demand stops the single tracked watch with no orphan subscription left behind.
    registry.set(
      serverConfigsAtom,
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: false,
          }),
        ],
      ]),
    );
    usePreviewMiniPlayerStore.getState().close(otherRef);
    expect(activeWatches).toBe(0);

    // If the immediate snapshot ends floating demand synchronously before watchEnvironment returns,
    // the newly created watch is stopped immediately too.
    nextSnapshot = deviceState({ sessions: [] });
    usePreviewMiniPlayerStore.getState().open(ref, {
      kind: "device",
      hostId: "local",
      deviceId: "pixel",
      platform: "android",
      name: "Pixel 8",
    });
    expect(watchEnvironment).toHaveBeenCalledTimes(3);
    expect(miniPlayerSource()).toBeUndefined();
    expect(activeWatches).toBe(0);

    stop();
    registry.dispose();
  });

  it("keeps the baseline cleared when a snapshot closes the last floating device", () => {
    setup();
    const otherRef = scopeThreadRef(ref.environmentId, ThreadId.make("thread-2"));
    const otherSession = { ...session, threadId: otherRef.threadId };
    const floatingSource = {
      kind: "device",
      hostId: "local",
      deviceId: "pixel",
      platform: "android",
      name: "Pixel 8",
    } as const;
    const registry = AtomRegistry.make();
    const connectedEnvironmentIdsAtom = Atom.make<ReadonlyArray<EnvironmentId>>([
      ref.environmentId,
    ]).pipe(Atom.keepAlive);
    const serverConfigsAtom = Atom.make<ReadonlyMap<EnvironmentId, ServerConfig>>(
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: false,
          }),
        ],
      ]),
    ).pipe(Atom.keepAlive);

    const active = new Set<EnvironmentId>();
    const watchEnvironment = vi.fn((environmentId: EnvironmentId) => {
      active.add(environmentId);
      return () => {
        active.delete(environmentId);
      };
    });

    const stop = startEnvironmentDeviceWatches({
      registry,
      connectedEnvironmentIdsAtom,
      serverConfigsAtom,
      watchEnvironment,
    });

    usePreviewMiniPlayerStore.getState().open(ref, floatingSource);
    expect([...active]).toEqual([ref.environmentId]);
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [session] }), layout);

    // Ending the last floating session synchronously stops the watch and clears the baseline.
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [] }), layout);
    expect(miniPlayerSource()).toBeUndefined();
    expect([...active]).toEqual([]);

    // Restart watching after a new session was created while inactive: the first snapshot
    // must establish a fresh baseline instead of diffing against a recreated stale entry.
    registry.set(
      serverConfigsAtom,
      new Map([
        [
          ref.environmentId,
          configWithDeviceSettings({
            enableDeviceSupport: true,
            enableAgentDeviceAccess: true,
          }),
        ],
      ]),
    );
    expect([...active]).toEqual([ref.environmentId]);
    expect(watchEnvironment).toHaveBeenCalledTimes(2);
    applyDeviceSnapshot(ref.environmentId, deviceState({ sessions: [otherSession] }), layout);
    expect(deviceTargets(scopedThreadKey(otherRef))).toEqual([]);

    // Subsequent sessions after the fresh baseline still reveal normally.
    const thirdRef = scopeThreadRef(ref.environmentId, ThreadId.make("thread-3"));
    const thirdSession = { ...session, threadId: thirdRef.threadId };
    applyDeviceSnapshot(
      ref.environmentId,
      deviceState({ sessions: [otherSession, thirdSession] }),
      layout,
    );
    expect(deviceTargets(scopedThreadKey(thirdRef))).toMatchObject([{ deviceId: "pixel" }]);

    stop();
    registry.dispose();
  });
});
