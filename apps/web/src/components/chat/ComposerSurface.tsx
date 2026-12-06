import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

function Shell({
  contextRow = false,
  className,
  ...props
}: ComponentProps<"div"> & { contextRow?: boolean }) {
  return (
    <div
      data-slot="composer-shell"
      data-context-row={contextRow || undefined}
      className={cn(
        "@container/composer-surface group/composer-surface relative isolate mx-auto w-full max-w-(--chat-content-max-width)",
        // BlueCode: Capy's edge, a hairline that fades from 12% ink at the top to 8% at the bottom.
        "[--chat-composer-drawer-inset:1.375rem] [--chat-composer-glass-surface:var(--card)] [--chat-composer-outline-top:rgb(0_0_0/11%)] [--chat-composer-outline:rgb(0_0_0/8%)]",
        "dark:[--chat-composer-outline-top:rgb(255_255_255/12%)] dark:[--chat-composer-outline:rgb(255_255_255/8%)]",
        // BlueCode: upstream's Appearance Contrast boost, applied to both ends of the hairline.
        "[--chat-composer-contrast-outline-top:color-mix(in_srgb,var(--chat-composer-outline-top),var(--foreground)_var(--appearance-contrast-border-boost))] [--chat-composer-contrast-outline:color-mix(in_srgb,var(--chat-composer-outline),var(--foreground)_var(--appearance-contrast-border-boost))]",
        "before:pointer-events-none before:absolute before:inset-0 before:z-0 before:rounded-2xl before:bg-(--chat-composer-glass-surface)/(--glass-opacity) before:backdrop-blur-(--glass-blur) before:backdrop-saturate-(--glass-saturation)",
        "not-supports-[((backdrop-filter:blur(1px))_or_(-webkit-backdrop-filter:blur(1px)))]:before:bg-(--chat-composer-glass-surface)",
        "has-data-[composer-banner-surface=attached]:before:hidden",
        // With a context row below, the card paints its own glass (see Host) so the row stays bare.
        "data-context-row:before:hidden",
        className,
      )}
      {...props}
    />
  );
}

const outlineClasses =
  "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-transparent after:bg-linear-to-b after:from-(--chat-composer-contrast-outline-top) after:to-(--chat-composer-contrast-outline) after:[mask:linear-gradient(#000,#000)_padding-box_exclude,linear-gradient(#000,#000)_border-box]";

function Host({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="composer-host"
      className={cn(
        "relative z-10 w-full rounded-2xl shadow-composer after:z-1 dark:shadow-composer-dark",
        "group-data-context-row/composer-surface:before:pointer-events-none group-data-context-row/composer-surface:before:absolute group-data-context-row/composer-surface:before:inset-0 group-data-context-row/composer-surface:before:-z-1 group-data-context-row/composer-surface:before:rounded-2xl group-data-context-row/composer-surface:before:bg-(--chat-composer-glass-surface)/(--glass-opacity) group-data-context-row/composer-surface:before:backdrop-blur-(--glass-blur) group-data-context-row/composer-surface:before:backdrop-saturate-(--glass-saturation)",
        outlineClasses,
        "group-has-data-[composer-banner-surface=attached]/composer-surface:shadow-none group-has-data-[composer-banner-surface=attached]/composer-surface:before:hidden group-has-data-[composer-banner-surface=attached]/composer-surface:after:hidden",
        className,
      )}
      {...props}
    />
  );
}

export function composerMainSurfaceClassName(className?: string) {
  return cn(
    "group relative z-10 rounded-2xl p-px",
    outlineClasses,
    "after:z-20 after:hidden group-has-data-[composer-banner-surface=attached]/composer-surface:after:block",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:bg-(--chat-composer-glass-surface)/(--glass-opacity) group-has-data-[composer-banner-surface=attached]/composer-surface:backdrop-blur-(--glass-blur) group-has-data-[composer-banner-surface=attached]/composer-surface:backdrop-saturate-(--glass-saturation)",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:shadow-composer dark:group-has-data-[composer-banner-surface=attached]/composer-surface:shadow-composer-dark",
    "not-supports-[((backdrop-filter:blur(1px))_or_(-webkit-backdrop-filter:blur(1px)))]:group-has-data-[composer-banner-surface=attached]/composer-surface:bg-(--chat-composer-glass-surface)",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:**:data-[chat-composer-mobile-collapsed=true]:min-h-[calc(1rem+1px)]",
    className,
  );
}

/** A row under the card (environment, worktree, branch); page-coloured glass hides the timeline scrolling behind it. */
function ContextStrip({
  bare = false,
  className,
  ...props
}: ComponentProps<"div"> & { bare?: boolean }) {
  return (
    <div
      data-slot="composer-context-strip"
      className={cn(
        "group/composer-context relative flex w-full items-center gap-2 overflow-x-clip text-muted-foreground",
        !bare && "surface-glass px-2 pt-2",
        className,
      )}
      {...props}
    />
  );
}

export const ComposerSurface = { Shell, Host, ContextStrip };
