import type { PullRequestDetailView } from "@t3tools/contracts/pullRequest";
import { useGT, useMessages, plural, part } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { PullRequestGlyph } from "./pullRequestIcons";
import {
  PullRequestCheckStatusIcon,
  pullRequestChecksState,
  pullRequestChecksStatePresentation,
  summarizePullRequestChecks,
} from "./pullRequestPresentation";
import { cn } from "~/lib/utils";

function ReadinessRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-8 min-w-0 items-center gap-2.5 px-3 text-sm">
      {icon}
      <span className="min-w-0 flex-1 truncate text-foreground">{label}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
        {children}
      </span>
    </div>
  );
}

/** What an open pull request's merge waits on, with the merge itself in the last row. */
export function PullRequestReadinessCard({
  detail,
  checksStale,
  onOpenChecks,
  reviews,
  mergeSlotRef,
}: {
  detail: PullRequestDetailView;
  checksStale: boolean;
  onOpenChecks: () => void;
  reviews: {
    readonly state: "approved" | "changes-requested" | null;
    readonly label: string;
    readonly people: ReactNode;
  };
  mergeSlotRef: Ref<HTMLDivElement> | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const state = checksStale ? null : pullRequestChecksState(detail.checks);
  const checks = state === null ? null : pullRequestChecksStatePresentation(state, m);
  // Skipped and neutral runs never block, so they count neither way.
  const counted = detail.checks.filter(
    (check) => check.status !== "skipped" && check.status !== "neutral",
  );
  const passed = counted.filter((check) => check.status === "success").length;
  const conflicting = detail.mergeability === "conflicting";
  const baseBranch = detail.baseBranch;
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card/40 py-1">
      <button
        type="button"
        onClick={onOpenChecks}
        className="block w-full cursor-pointer text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ReadinessRow
          icon={
            checks ? (
              <checks.Icon aria-hidden className={cn("size-3.5 shrink-0", checks.toneClassName)} />
            ) : (
              <PullRequestCheckStatusIcon status="neutral" />
            )
          }
          label={
            checksStale
              ? gt`Check details are out of date.`
              : (checks?.label ?? summarizePullRequestChecks(detail.checks, m))
          }
        >
          {checksStale || counted.length === 0
            ? null
            : gt`${{ passed }} of ${{ total: counted.length }}`}
          <ChevronRightIcon aria-hidden className="size-3.5" />
        </ReadinessRow>
      </button>
      <ReadinessRow
        icon={
          <PullRequestCheckStatusIcon
            status={
              reviews.state === "approved"
                ? "success"
                : reviews.state === "changes-requested"
                  ? "failure"
                  : "neutral"
            }
          />
        }
        label={reviews.label}
      >
        {reviews.people}
      </ReadinessRow>
      <ReadinessRow
        icon={
          conflicting ? (
            <PullRequestGlyph.conflicting
              aria-hidden
              className="size-3.5 shrink-0 text-destructive"
            />
          ) : (
            <PullRequestCheckStatusIcon
              status={detail.mergeability === "unknown" ? "pending" : "success"}
            />
          )
        }
        label={
          conflicting
            ? gt`Conflicts with ${{ baseBranch }}`
            : detail.mergeability === "unknown"
              ? gt`Checking for conflicts with ${{ baseBranch }}`
              : gt`No conflicts with ${{ baseBranch }}`
        }
      >
        {detail.commits.length === 0
          ? null
          : gt`${plural(
              { count: detail.commits.length },
              {
                one: part`${{ count: detail.commits.length }} commit`,
                other: part`${{ count: detail.commits.length }} commits`,
              },
            )}`}
      </ReadinessRow>
      <div ref={mergeSlotRef} className="px-3 pt-1.5 pb-2 empty:hidden" />
    </div>
  );
}
