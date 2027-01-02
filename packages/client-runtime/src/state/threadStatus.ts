import { isThreadQuiet } from "./threadAlertKinds.ts";
import { resolveThreadConnectionStatus, type EnvironmentThreadShell } from "./models.ts";
import { hasUnseenPermissionDenial, hasUnseenRunFailure } from "./threadSettled.ts";

export type ThreadListStatus =
  | "connecting"
  | "reconnecting"
  | "offline"
  | "approval"
  | "input"
  | "action"
  | "request"
  | "preparing"
  | "working"
  | "waiting"
  | "failed"
  | "limited"
  | "ready";

export type ThreadListStatusInput = Pick<
  EnvironmentThreadShell,
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "pendingGuestMessageCount"
  | "runtime"
  | "blockedOnThreadWait"
  | "connectionPhase"
  | "remoteWorking"
> & {
  readonly pendingBackgroundTasks?: EnvironmentThreadShell["pendingBackgroundTasks"] | undefined;
  readonly source?: Pick<EnvironmentThreadShell["source"], "pendingRuntimeRequest"> | undefined;
};

export type ThreadUnseenCompletionInput = Pick<EnvironmentThreadShell, "latestRun"> & {
  readonly lastVisitedAt?: string | null | undefined;
  readonly onlyWhenNeeded?: boolean | undefined;
  /** A side chat, which has no row of its own, has a result to read or a failure. */
  readonly sideChatNeedsUser?: boolean | undefined;
  /** An unread desktop completion notification marks the thread unread on its own. */
  readonly hasUnreadCompletionNotification?: boolean | undefined;
  readonly source?:
    | Pick<
        EnvironmentThreadShell["source"],
        "latestRunQuiet" | "lastResultAt" | "resultAttention" | "completionNotification" | "tags"
      >
    | undefined;
  readonly settledOverride?: EnvironmentThreadShell["settledOverride"] | undefined;
};

export type ThreadListRowStatusInput = ThreadListStatusInput &
  ThreadUnseenCompletionInput &
  Parameters<typeof hasUnseenPermissionDenial>[0];

export function hasUnseenCompletion(thread: ThreadUnseenCompletionInput): boolean {
  if (thread.hasUnreadCompletionNotification) return true;
  // A scheduled check that said nothing has no result to mark Done, but the one before it may.
  const completedAtMs =
    thread.source?.latestRunQuiet === true
      ? (thread.source.lastResultAt?.epochMilliseconds ?? NaN)
      : Date.parse(thread.latestRun?.completedAt ?? "");
  if (Number.isNaN(completedAtMs)) return false;
  if (thread.latestRun?.status === "interrupted" || thread.latestRun?.status === "cancelled") {
    return false;
  }
  if (!thread.lastVisitedAt) return false;
  const lastVisitedAtMs = Date.parse(thread.lastVisitedAt);
  // Mark unread deliberately rewinds the visit to one millisecond before the run ended.
  // Keep silent successes read locally without visiting away a pending or late result.
  if (
    thread.latestRun?.status === "completed" &&
    (thread.onlyWhenNeeded || isThreadQuiet(thread.source)) &&
    lastVisitedAtMs !== completedAtMs - 1 &&
    !unseenResultAttention(thread)
  )
    return false;
  if (Number.isNaN(lastVisitedAtMs)) return true;
  return completedAtMs > lastVisitedAtMs;
}

/** The result an agent asked the user to read, until a visit reaches it or the thread is settled. */
export function unseenResultAttention(
  thread: Pick<ThreadUnseenCompletionInput, "lastVisitedAt" | "source" | "settledOverride">,
) {
  const result = thread.source?.resultAttention;
  if (!result || thread.settledOverride === "settled") return null;
  return Date.parse(thread.lastVisitedAt ?? "") >= Date.parse(result.completedAt) ? null : result;
}

/** Input with no question to answer: the agent waits on work only the user can finish. */
export function waitsOnlyOnUserAction(
  thread: Pick<
    ThreadListStatusInput,
    "pendingSubagentRequest" | "source" | "pendingBackgroundTasks"
  >,
): boolean {
  return (
    thread.pendingSubagentRequest !== "user_input" &&
    thread.source?.pendingRuntimeRequest?.kind !== "user_input" &&
    (thread.pendingBackgroundTasks ?? []).some((task) => task.needsUserAction === true)
  );
}

export function resolveThreadRequest(thread: ThreadListStatusInput) {
  if (thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval") {
    return "approval";
  }
  if (thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input") {
    return waitsOnlyOnUserAction(thread) ? "action" : "input";
  }
  // A guest is waiting on the owner; the agent's own requests come first.
  if ((thread.pendingGuestMessageCount ?? 0) > 0) {
    return "request";
  }
  return null;
}

export function resolveThreadListStatus(thread: ThreadListStatusInput): ThreadListStatus {
  const request = resolveThreadRequest(thread);
  if (request) return request;
  const connectionStatus = resolveThreadConnectionStatus(thread);
  if (connectionStatus !== null) return connectionStatus;
  if (thread.runtime?.status === "running" && thread.blockedOnThreadWait === true) {
    return "waiting";
  }
  if (thread.runtime?.status === "preparing") {
    return "preparing";
  }
  if (
    thread.runtime !== null &&
    ["queued", "starting", "running", "waiting"].includes(thread.runtime.status)
  ) {
    return "working";
  }
  if (thread.runtime?.status === "idle") {
    return "waiting";
  }
  if (thread.remoteWorking) return "working";
  if (thread.runtime?.status === "failed") {
    return thread.runtime.lastErrorClass === "usage_limit" ? "limited" : "failed";
  }
  return "ready";
}

/** Keep an unread result visible even when another run starts. Delivery uses the live status. */
export function resolveThreadListRowStatus(thread: ThreadListRowStatusInput): ThreadListStatus {
  if (thread.sideChatNeedsUser || unseenResultAttention(thread)) return "action";
  const status = resolveThreadListStatus(thread);
  // To everything but the row, a run that ended on blocked tool calls is a finished one.
  if (status === "ready" && hasUnseenPermissionDenial(thread)) return "action";
  // A runtime failure without a failed run has nothing to date it, so it stays.
  const seenFailure =
    status === "failed" && thread.latestRun?.status === "failed" && !hasUnseenRunFailure(thread);
  return seenFailure ? "ready" : status;
}

/** What a tab counts a thread as: what it waits on the user for, or that it ended unseen. */
export type ThreadAttentionKind = "approval" | "input" | "failed" | "finished";

export function resolveThreadAttentionKind(
  thread: ThreadListRowStatusInput,
): ThreadAttentionKind | null {
  const status = resolveThreadListRowStatus(thread);
  switch (status) {
    case "approval":
      return "approval";
    case "input":
    case "request":
      return "input";
    case "action":
      return unseenResultAttention(thread) ? "finished" : "input";
    case "failed":
    case "limited":
      return "failed";
    case "ready":
      return hasUnseenCompletion(thread) ? "finished" : null;
    default:
      return null;
  }
}

/** Whether a row steps back visually: it is busy, or it is read and has nothing new. */
export function shouldRecedeThreadListRow(input: {
  readonly status: ThreadListStatus;
  readonly isUnread: boolean;
  readonly isWoke: boolean;
  readonly isActive: boolean;
  readonly isSelected: boolean;
}): boolean {
  if (
    input.isActive ||
    input.isSelected ||
    input.status === "input" ||
    input.status === "action" ||
    input.status === "request"
  ) {
    return false;
  }
  if (input.status === "preparing" || input.status === "working" || input.status === "waiting") {
    return true;
  }
  if (input.status === "ready" || input.status === "approval") {
    return !input.isUnread && !input.isWoke;
  }
  return false;
}
