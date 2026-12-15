import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { WorkLogButton, WorkLogRow } from "./WorkLog";

export function TimelineSystemDivider(props: {
  readonly label: string;
  readonly detail?: ReactNode | null;
  readonly centerDetail?: boolean;
  readonly tone?: "neutral" | "danger";
  readonly icon?: LucideIcon;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}) {
  const Icon = props.icon;
  const danger = props.tone === "danger";
  // BlueCode: no empty slot without an icon; BlueCode's work rows are plain text from the edge.
  const icon = Icon ? (
    <span
      data-timeline-divider-icon=""
      className={cn(
        "flex size-4 items-center justify-center",
        danger ? "text-destructive" : "text-icon-muted",
      )}
    >
      <Icon aria-hidden className="block size-4 shrink-0 stroke-2" />
    </span>
  ) : undefined;
  const inlineDetail = props.detail != null && typeof props.detail !== "string";
  const label = (
    <span
      className={cn(
        "flex min-w-0 flex-wrap gap-1.5",
        props.centerDetail ? "items-center" : "items-baseline",
        danger && "text-destructive",
        props.onAction && !danger && "group-hover/timeline-row:text-foreground",
      )}
    >
      <span data-timeline-divider-label="" className="max-w-full shrink-0">
        {props.label}
      </span>
      {props.detail ? (
        <span
          data-timeline-divider-detail="value"
          className={cn(
            "min-w-0 opacity-70",
            inlineDetail ? "inline-flex items-center" : "truncate",
          )}
        >
          {props.detail}
        </span>
      ) : null}
    </span>
  );

  return (
    // BlueCode: hooks for the theme accents in bluecode/timeline-accents.css.
    <div data-timeline-divider={props.tone ?? "neutral"} className="py-1">
      {props.onAction ? (
        <SharedTooltipTrigger
          render={
            <WorkLogButton
              aria-label={props.actionLabel}
              onClick={props.onAction}
              icon={icon}
              label={label}
              wrapLabel
            />
          }
          label={props.actionLabel}
        />
      ) : (
        <WorkLogRow icon={icon} label={label} wrapLabel />
      )}
    </div>
  );
}
