import "~/index.css";
import "./buttons.css";
import "./composer.css";

import type { ComponentProps } from "react";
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

const noop = () => {};

function footer(overrides: Partial<ComponentProps<typeof ComposerPrimaryActions>>) {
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
          speechAction={
            <ComposerSpeechControls
              joined
              floatingStatus
              state={{ phase: "idle", error: null, errorAction: null }}
              onStart={noop}
              onStop={noop}
              onCancel={noop}
              onSkipPostProcessing={noop}
            />
          }
          {...overrides}
        />
      </div>
    </form>
  );
}

const pill = () => document.querySelector<HTMLElement>("[data-primary-action='solid']");
const mic = () => page.getByRole("button", { name: "Start voice input" });
const send = () => page.getByRole("button", { name: "Submit message" });

it("gives the send's place to the mic until there is something to send", async () => {
  await using screen = await render(footer({}));
  await expect.element(mic()).toBeVisible();
  expect(send().query()).toBeNull();
  // One 28px circle in the solid look, as a lone send is.
  expect(pill()?.contains(mic().element())).toBe(true);
  expect(pill()?.getBoundingClientRect().width).toBeCloseTo(28, 0);
  expect(pill()?.getBoundingClientRect().height).toBeCloseTo(28, 0);

  await screen.rerender(footer({ hasSendableContent: true }));
  await expect.element(send()).toBeVisible();
  expect(pill()?.contains(mic().element())).toBe(true);
  expect(pill()?.contains(send().element())).toBe(true);

  await screen.rerender(footer({ isRunning: true, canInterrupt: true }));
  await expect.element(page.getByRole("button", { name: "Stop generation" })).toBeVisible();
  await expect.element(mic()).toBeVisible();
});
