import {
  resolveThreadTabs,
  type ThreadTab,
  type ThreadTabs,
} from "@t3tools/client-runtime/state/thread-tab";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { AnyRouter } from "@tanstack/react-router";
import { create } from "zustand";

import { type DraftId, useComposerDraftStore } from "../composerDraftStore";
import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";
import {
  buildThreadRouteParams,
  resolveThreadRouteTarget,
  type ThreadRouteTarget,
} from "../threadRoutes";
import {
  readDelegatedUnderParent,
  readProjects,
  readThreadShell,
  readVisibleThreadShells,
  useProjects,
  useQuietThreadShell,
  useQuietThreadShells,
} from "./entities";

export type { ThreadTab };

/** The tab shown last, for pages that show no thread, and what each tab had open. */
const useThreadTabStore = create<{
  readonly last: ThreadTab;
  readonly open: Partial<Record<ThreadTab, ThreadRouteTarget>>;
}>(() => ({ last: "build", open: {} }));

const readThreadTabs = () =>
  resolveThreadTabs({ projects: readProjects(), threads: readVisibleThreadShells() });

/** Read when a thread's menu opens. */
export const readThreadTabMove: ThreadTabs["moveTarget"] = (thread) =>
  readThreadTabs().moveTarget(thread);

export function useThreadTabs(): ThreadTabs {
  return resolveThreadTabs({ projects: useProjects(), threads: useQuietThreadShells() });
}

/** The tab of the open thread or draft, so opening one from anywhere also picks its tab. */
export function useActiveThreadTab(): ThreadTab {
  const { shownTarget } = useShownThreadRouteTarget();
  const thread = useQuietThreadShell(shownTarget?.kind === "server" ? shownTarget.threadRef : null);
  const draft = useComposerDraftStore((store) =>
    shownTarget?.kind === "draft" ? store.getDraftSession(shownTarget.draftId) : null,
  );
  const tabs = useThreadTabs();
  const last = useThreadTabStore((state) => state.last);
  const shown = thread ?? draft;
  return shown ? tabs.tabOf(shown) : last;
}

function targetTab(target: ThreadRouteTarget, tabs: ThreadTabs): ThreadTab | null {
  const shown =
    target.kind === "server"
      ? readThreadShell(target.threadRef)
      : useComposerDraftStore.getState().getDraftSession(target.draftId);
  if (!shown || ("archivedAt" in shown && shown.archivedAt !== null)) return null;
  return tabs.tabOf(shown);
}

const readOpenTarget = (router: AnyRouter) =>
  resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});

export function readActiveThreadTab(router: AnyRouter): ThreadTab {
  const target = readOpenTarget(router);
  return (target && targetTab(target, readThreadTabs())) ?? useThreadTabStore.getState().last;
}

/** Remembers the open thread as its tab's place to come back to. */
export function rememberThreadTab(router: AnyRouter): void {
  const target = readOpenTarget(router);
  const tab = target && targetTab(target, readThreadTabs());
  if (!tab) return;
  useThreadTabStore.setState(({ open }) => ({ last: tab, open: { ...open, [tab]: target } }));
}

/**
 * Opens a tab on the thread it last had open, or its newest open one. False when the tab has no such
 * thread; it still becomes the tab shown.
 */
export function openThreadTab(router: AnyRouter, tab: ThreadTab): boolean {
  rememberThreadTab(router);
  const tabs = readThreadTabs();
  const remembered = useThreadTabStore.getState().open[tab];
  useThreadTabStore.setState({ last: tab });
  if (remembered && targetTab(remembered, tabs) === tab) {
    if (remembered.kind === "draft") openDraft(router, remembered.draftId);
    else openThread(router, remembered.threadRef);
    return true;
  }
  const listed = filterVisibleThreadListThreads(readVisibleThreadShells(), {
    delegatedUnderParent: readDelegatedUnderParent(),
  });
  let newest: { readonly ref: ScopedThreadRef; readonly at: string } | null = null;
  for (const thread of listed) {
    const at = resolveThreadActivityTimestamp(thread) ?? "";
    if (
      tabs.tabOf(thread) === tab &&
      thread.settledOverride !== "settled" &&
      (newest === null || at > newest.at)
    ) {
      newest = { ref: scopeThreadRef(thread.environmentId, thread.id), at };
    }
  }
  if (newest === null) return false;
  openThread(router, newest.ref);
  return true;
}

function openThread(router: AnyRouter, ref: ScopedThreadRef) {
  void router.navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
}

function openDraft(router: AnyRouter, draftId: DraftId) {
  void router.navigate({ to: "/draft/$draftId", params: { draftId } });
}
