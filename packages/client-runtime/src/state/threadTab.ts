import type { EnvironmentProject, EnvironmentThreadShell } from "./models.ts";

/** Chat lists the threads that run without a project; Build lists every other thread. */
export type ThreadTab = "build" | "chat";

/** On a thread without a project that the user keeps in Build. A tag syncs it to every client. */
export const BUILD_TAB_TAG = "client:build-tab";

type TabThread = Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "group"> & {
  /** Drafts have none. */
  readonly source?: Pick<EnvironmentThreadShell["source"], "tags">;
};

const projectKeyOf = (ref: { readonly environmentId: string; readonly projectId: string }) =>
  `${ref.environmentId}:${ref.projectId}`;

export interface ThreadTabs {
  /** `environmentId:projectId` keys, as thread list scopes use them. */
  readonly projectKeys: Readonly<Record<ThreadTab, ReadonlySet<string>>>;
  readonly tabOf: (thread: TabThread) => ThreadTab;
  /** The tab the user can move the thread to. Null when its project or group decides. */
  readonly moveTarget: (thread: TabThread) => ThreadTab | null;
}

/** A group with any Build thread stays whole in Build. */
export function resolveThreadTabs(input: {
  readonly projects: Iterable<Pick<EnvironmentProject, "environmentId" | "id" | "isScratch">>;
  readonly threads: Iterable<TabThread>;
}): ThreadTabs {
  const chat = new Set<string>();
  const build = new Set<string>();
  for (const project of input.projects) {
    const key = projectKeyOf({ environmentId: project.environmentId, projectId: project.id });
    (project.isScratch ? chat : build).add(key);
  }
  const startsInChat = (thread: TabThread) =>
    chat.has(projectKeyOf(thread)) && thread.source?.tags?.includes(BUILD_TAB_TAG) !== true;
  const buildGroupIds = new Set<string>();
  for (const thread of input.threads) {
    if (thread.group && !startsInChat(thread)) buildGroupIds.add(thread.group.id);
  }
  const tabOf = (thread: TabThread): ThreadTab =>
    startsInChat(thread) && !(thread.group && buildGroupIds.has(thread.group.id))
      ? "chat"
      : "build";
  return {
    projectKeys: { chat, build },
    tabOf,
    moveTarget: (thread) => {
      if (tabOf(thread) === "chat") return "build";
      return chat.has(projectKeyOf(thread)) && !startsInChat(thread) ? "chat" : null;
    },
  };
}

export type ChatHistoryPeriod = "today" | "yesterday" | "week" | "older";

/** The heading a chat lists under, by calendar days in the viewer's time zone. */
export function chatHistoryPeriod(at: Date, now: Date): ChatHistoryPeriod {
  const daysAgo = calendarDay(now) - calendarDay(at);
  if (daysAgo <= 0) return "today";
  if (daysAgo === 1) return "yesterday";
  return daysAgo <= 7 ? "week" : "older";
}

/** Counts local calendar days, so a daylight saving change never shifts a heading. */
const calendarDay = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
