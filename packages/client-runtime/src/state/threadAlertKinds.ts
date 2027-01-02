import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentCatalogState } from "./connections.ts";
import type { DesktopNotification } from "@t3tools/contracts/desktopNotifications";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";

/** Keep the saved Chats filter during startup, then ignore removed or disabled environments. */
export function liveActivityEnvironmentId(
  saved: EnvironmentId | null | undefined,
  catalog: EnvironmentCatalogState,
): EnvironmentId | null {
  return saved && (!catalog.isReady || catalog.entries.get(saved)?.enabled) ? saved : null;
}

/** Which thread alerts a device raises. Only when needed keeps finished turns quiet; approvals, questions and failures still alert. */
export function resolveThreadAlertKinds(onlyWhenNeeded: boolean) {
  return {
    notifyOnApproval: true,
    notifyOnInput: true,
    notifyOnCompletion: !onlyWhenNeeded,
    notifyOnFailure: true,
  };
}

/** What an agent said about its result. A thread set to alert on its own sends its title instead, which says nothing new. */
export function resultDetail(threadTitle: string, summary: string | undefined): string | undefined {
  return summary === threadTitle ? undefined : summary;
}

/** On a thread whose finished turns never alert or count. A tag syncs it to every client. */
export const MUTED_TAG = "client:muted";

/** Finished turns of a quiet thread stay silent. Questions, approvals and failures still alert. */
export function isThreadQuiet(
  thread: Partial<Pick<OrchestrationV2ThreadShell, "completionNotification" | "tags">> | undefined,
): boolean {
  return thread?.completionNotification === "quiet" || isThreadMuted(thread);
}

export function isThreadMuted(
  thread: Partial<Pick<OrchestrationV2ThreadShell, "tags">> | undefined,
): boolean {
  return thread?.tags?.includes(MUTED_TAG) === true;
}

type AlertItem = Pick<DesktopNotification, "kind" | "read" | "summary" | "quiet">;

/** Whether an inbox item counts toward the bell and the app icon badge. Every finished thread does. */
export function isUnreadNotification(item: AlertItem): boolean {
  return (
    !item.read && (item.kind !== "completed" || item.summary !== undefined || item.quiet !== true)
  );
}

/** The app icon badge: threads that finished or need the user, each once however many items it has. */
export function unreadThreadCount(items: readonly DesktopNotification[]): number {
  return new Set(
    items.filter(isUnreadNotification).map((item) => `${item.environmentId}:${item.threadId}`),
  ).size;
}

/** Whether an inbox item also shows a system notification. */
export function isAlertingNotification(item: AlertItem, onlyWhenNeeded: boolean): boolean {
  return (
    isUnreadNotification(item) &&
    (item.kind !== "completed" ||
      item.summary !== undefined ||
      resolveThreadAlertKinds(onlyWhenNeeded).notifyOnCompletion)
  );
}
