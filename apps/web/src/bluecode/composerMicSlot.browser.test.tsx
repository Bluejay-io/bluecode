import "~/index.css";
import "./buttons.css";
import "./composer.css";

import type { ComponentProps, ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";

vi.mock("~/hooks/useSettings", () => ({
  useEnvironmentIdentificationMode: () => "none",
  useClientSettings: () => false,
}));
vi.mock("../components/SidebarStageBackdrop", () => ({
  StageBackdropButtonArt: () => null,
  useSidebarStageBackdropVariant: () => null,
}));

import { ComposerPrimaryActions } from "../components/chat/ComposerPrimaryActions";
import { ComposerSpeechControls } from "../components/chat/ComposerSpeechButton";
import { ComposerIdleSend } from "./composerPrimarySlot";

const noop = () => {};

const speechControls = (
  <ComposerSpeechControls
    floatingStatus
    state={{ phase: "idle", error: null, errorAction: null }}
    onStart={noop}
    onStop={noop}
    onCancel={noop}
    onSkipPostProcessing={noop}
  />
);

function footer(
  overrides: Partial<ComponentProps<typeof ComposerPrimaryActions>>,
  mic: ReactNode = speechControls,
) {
  return (
    <form data-chat-composer-form="true" style={{ width: "400px", padding: "16px" }}>
      <div data-chat-composer-footer="true" className="flex items-center justify-end">
        <ComposerPrimaryActions
          compact={false}
          canOperateThread
          pendingAction={null}
          isRunning={false}
          canInterrupt={false}
          isSendBusy={false}
          sendDisabledReason={null}
          isEnvironmentUnavailable={false}
          isPreparingWorktree={false}
          hasSendableContent={false}
          onPreviousPendingQuestion={noop}
          onInterrupt={noop}
          {...overrides}
        >
          {mic}
        </ComposerPrimaryActions>
      </div>
    </form>
  );
}

const solid = () => document.querySelector<HTMLElement>("[data-primary-action='solid']");
const mic = () => page.getByRole("button", { name: "Start voice input" });
const send = () => page.getByRole("button", { name: "Submit message" });

it("gives the send's place to the mic until there is something to send", async () => {
  await using screen = await render(footer({}));
  await expect.element(mic()).toBeVisible();
  expect(send().query()).toBeNull();
  // One 28px circle in the solid look, as a lone send is.
  expect(solid()).toBe(mic().element());
  expect(solid()?.getBoundingClientRect().width).toBeCloseTo(28, 0);
  expect(solid()?.getBoundingClientRect().height).toBeCloseTo(28, 0);

  await screen.rerender(footer({ hasSendableContent: true }));
  await expect.element(send()).toBeVisible();
  // The send takes the solid look back and the mic sits quietly before it.
  expect(solid()).toBe(send().element());
  expect(mic().element().hasAttribute("data-primary-action")).toBe(false);

  await screen.rerender(footer({ isRunning: true, canInterrupt: true }));
  await expect.element(page.getByRole("button", { name: "Stop generation" })).toBeVisible();
  await expect.element(mic()).toBeVisible();
});

it("keeps the idle send where a composer has no mic", async () => {
  await using _ = await render(footer({}, <ComposerIdleSend />));
  await expect.element(send()).toBeVisible();
  expect(mic().query()).toBeNull();
});
