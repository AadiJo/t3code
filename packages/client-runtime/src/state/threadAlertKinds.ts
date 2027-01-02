import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentCatalogState } from "./connections.ts";
import type { DesktopNotification } from "@t3tools/contracts/desktopNotifications";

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

/** Whether an inbox item counts toward the bell, the app icon badge and system notifications. */
export function isAlertingNotification(
  item: Pick<DesktopNotification, "kind" | "read" | "summary" | "quiet">,
  onlyWhenNeeded: boolean,
): boolean {
  return (
    !item.read &&
    (item.kind !== "completed" ||
      item.summary !== undefined ||
      (item.quiet !== true && resolveThreadAlertKinds(onlyWhenNeeded).notifyOnCompletion))
  );
}
