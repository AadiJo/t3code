import { useAtomValue } from "@effect/atom-react";
import { useParams, useNavigate } from "@tanstack/react-router";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import {
  isThreadMuted,
  isThreadQuiet,
  unreadThreadCount,
} from "@t3tools/client-runtime/state/thread-alert-kinds";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  DesktopNotification,
  DesktopNotificationThread,
} from "@t3tools/contracts/desktopNotifications";
import * as Option from "effect/Option";
import { msg, useMessages } from "gt-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  deriveAcknowledgedCompletions,
  desktopTurnState,
  latestRunReadState,
  notificationBridge,
  updateDesktopNotifications,
  useDesktopNotifications,
} from "../../desktopNotifications";
import { useAcknowledgeThreadWoke } from "../../hooks/useThreadActions";
import { readThreadShell, useDelegatedUnderParent } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { environmentShell } from "../../state/shell";
import { environmentThreadShells } from "../../state/threads";
import { resolveThreadRouteRef } from "../../threadRoutes";
import { useClientSettings } from "../../hooks/useSettings";
import {
  resolveThreadListStatus,
  resolveThreadRequest,
  unseenResultAttention,
} from "@t3tools/client-runtime/state/thread-status";
import { setInboxBadge } from "../../threadNotifications";

function EnvironmentNotifications({
  environmentId,
  label,
  onScreenThreadId,
}: {
  environmentId: EnvironmentId;
  label: string;
  /** The thread open in this window while it has focus, if it is in this environment. */
  onScreenThreadId: ThreadId | null;
}) {
  const m = useMessages();
  const shell = useAtomValue(environmentShell.stateValueAtom(environmentId));
  const notificationMode = useClientSettings((settings) => settings.notificationMode);
  const appIconBadge = useClientSettings((settings) => settings.appIconBadgeEnabled);
  const onlyWhenNeeded = useClientSettings((settings) => settings.notificationsOnlyWhenNeeded);
  const subagentRequests = useAtomValue(
    environmentThreadShells.pendingSubagentRequestsAtom(environmentId),
  );
  const delegatedUnderParent = useDelegatedUnderParent();
  const lastSent = useRef("");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes this environment's notification state to the Electron main process over IPC
  useEffect(() => {
    if (shell.status !== "live" || Option.isNone(shell.snapshot)) return;
    const snapshot = shell.snapshot.value;
    const projects = new Map(snapshot.projects.map((project) => [project.id, project.title]));
    const now = new Date().toISOString();
    // A side chat has its own notification, so its request must not count again on its parent.
    const askedInSideChat = new Set(
      snapshot.threads.flatMap((thread) =>
        thread.lineage.sideChat === true &&
        resolveThreadRequest(
          presentThreadShell(environmentId, thread, subagentRequests.get(thread.id) ?? null),
        ) !== null
          ? [thread.lineage.parentThreadId]
          : [],
      ),
    );
    const mutedThreadIds = new Set(
      snapshot.threads.flatMap((thread) => (isThreadMuted(thread) ? [thread.id] : [])),
    );
    const payload = {
      notificationMode,
      appIconBadge,
      onlyWhenNeeded,
      environmentIds: [environmentId],
      threads: snapshot.threads.flatMap((rawThread): DesktopNotificationThread[] => {
        // Subagents, here or on a linked environment, ask through the thread that lists them.
        if (
          rawThread.lineage.relationshipToParent === "subagent" ||
          delegatedUnderParent.has(threadKey({ environmentId, threadId: rawThread.id }))
        )
          return [];
        const thread = presentThreadShell(
          environmentId,
          rawThread,
          askedInSideChat.has(rawThread.id) ? null : (subagentRequests.get(rawThread.id) ?? null),
        );
        const status = resolveThreadListStatus(thread);
        // A side chat has no menu of its own in the sidebar, so it follows its parent.
        const muted =
          mutedThreadIds.has(rawThread.id) ||
          (rawThread.lineage.sideChat === true &&
            rawThread.lineage.parentThreadId !== null &&
            mutedThreadIds.has(rawThread.lineage.parentThreadId));
        const result = muted ? null : unseenResultAttention(thread);
        const turnState = desktopTurnState(thread.latestRun, status);
        return [
          {
            environmentId,
            threadId: thread.id,
            threadTitle: thread.title,
            projectTitle: projects.get(thread.projectId) ?? m(msg("Project")),
            environmentTitle: label,
            turnId: thread.latestRun?.runId ?? null,
            turnState,
            completedAt: turnState === "completed" ? (thread.latestRun?.completedAt ?? null) : null,
            result: result && { runId: result.runId, summary: result.summary },
            // A scheduled check that said nothing is not a finish either.
            quiet: muted || isThreadQuiet(rawThread) || rawThread.latestRunQuiet === true,
            approval: thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval",
            input: thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input",
            archived: thread.archivedAt !== null,
            settled: thread.settledOverride === "settled",
            snoozed: effectiveSnoozed(thread, { now }),
            backgroundWorking: status === "waiting",
            readState: latestRunReadState(thread),
            onScreen: thread.id === onScreenThreadId,
          },
        ];
      }),
    };
    // Shell updates can include progress. Only send notification-relevant changes over IPC.
    const identity = JSON.stringify(payload);
    if (identity === lastSent.current) return;
    lastSent.current = identity;
    void notificationBridge()
      ?.syncNotifications?.(payload)
      .catch((error) => {
        lastSent.current = "";
        console.error("Could not synchronize notifications.", error);
      });
  }, [
    shell,
    environmentId,
    label,
    notificationMode,
    appIconBadge,
    onlyWhenNeeded,
    subagentRequests,
    delegatedUnderParent,
    onScreenThreadId,
    m,
  ]);
  return null;
}

export function DesktopNotificationCoordinator() {
  const navigate = useNavigate();
  const params = useParams({ strict: false });
  const thread = resolveThreadRouteRef(params);
  const environmentId = thread?.environmentId;
  const threadId = thread?.threadId;
  const { environments } = useEnvironments();
  const items = useDesktopNotifications((state) => state.items);
  const ready = useDesktopNotifications((state) => state.ready);
  const recordThreadVisit = useAcknowledgeThreadWoke();
  const previousItems = useRef(items);
  // Notifications a mark-unread made unread again. Being on screen does not
  // read them, so the mark stays until the thread is opened again.
  const markedUnreadIds = useRef(new Set<string>());
  // The sidebar's Done badge follows the inbox: a completion read there, or
  // read because the thread was settled or snoozed, counts as a visit.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- inbox items arrive over IPC, so their reads have no handler here
  useEffect(() => {
    const previous = previousItems.current;
    previousItems.current = items;
    const wasRead = new Set(previous.filter((item) => item.read).map((item) => item.id));
    for (const item of items) {
      if (item.read) markedUnreadIds.current.delete(item.id);
      else if (wasRead.has(item.id)) markedUnreadIds.current.add(item.id);
    }
    for (const { thread, visitedAt } of deriveAcknowledgedCompletions(
      previous,
      items,
      (ref) => readThreadShell(ref)?.latestRun?.completedAt,
    )) {
      // Already seen on the server (often read on another client): another
      // visit would only broadcast a redundant event.
      const shell = readThreadShell(thread);
      if (shell && latestRunReadState(shell) === "seen") continue;
      recordThreadVisit(thread, visitedAt);
    }
  }, [items, recordThreadVisit]);
  const unreadCount = unreadThreadCount(items);
  const appIconBadge = useClientSettings((settings) => settings.appIconBadgeEnabled);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws the inbox's alert count onto the Windows taskbar over IPC
  useEffect(() => {
    if (ready) setInboxBadge(appIconBadge ? unreadCount : 0);
  }, [ready, unreadCount, appIconBadge]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the route change is the thread open that clears its mark-unread memory
  useEffect(() => {
    // Opening a thread reads it, including a mark-unread left from before.
    markedUnreadIds.current.clear();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- The route change is the open that clears the marks.
  }, [environmentId, threadId]);
  const [focused, setFocused] = useState(() => document.hasFocus());
  const open = (item: DesktopNotification) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: item.environmentId, threadId: item.threadId },
    });
    void updateDesktopNotifications({ type: "read", ids: [item.id] }).catch(console.error);
  };
  const openFromNotification = useEffectEvent(open);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the desktop bridge and window focus while mounted
  useEffect(() => {
    const bridge = notificationBridge();
    if (!bridge) return;
    let active = true;
    let received = false;
    const unsubscribe = bridge.onNotifications?.((next) => {
      received = true;
      useDesktopNotifications.setState({ items: next, ready: true });
    });
    const unsubscribeOpen = bridge.onNotificationOpen?.((item) => openFromNotification(item));
    void bridge
      .getNotifications?.()
      .then((next) => {
        if (active && !received) useDesktopNotifications.setState({ items: next, ready: true });
      })
      .catch((error) => console.error("Could not load notifications.", error));
    const focus = () => setFocused(true);
    const blur = () => setFocused(false);
    window.addEventListener("focus", focus);
    window.addEventListener("blur", blur);
    return () => {
      active = false;
      unsubscribe?.();
      unsubscribeOpen?.();
      window.removeEventListener("focus", focus);
      window.removeEventListener("blur", blur);
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- marks the open thread read in the desktop inbox while the window has focus
  useEffect(() => {
    if (!focused || !environmentId || !threadId) return;
    const ids = items
      .filter(
        (item) =>
          !item.read &&
          item.environmentId === environmentId &&
          item.threadId === threadId &&
          !markedUnreadIds.current.has(item.id),
      )
      .map((item) => item.id);
    if (ids.length === 0) return;
    void updateDesktopNotifications({ type: "read", ids }).catch(console.error);
  }, [items, focused, environmentId, threadId]);
  if (!notificationBridge() || !ready) return null;
  return environments
    .filter((environment) => environment.connection.phase === "connected")
    .map((environment) => (
      <EnvironmentNotifications
        key={environment.environmentId}
        environmentId={environment.environmentId}
        label={environment.label}
        onScreenThreadId={
          focused && environment.environmentId === environmentId ? (threadId ?? null) : null
        }
      />
    ));
}
