import { ChartNoAxesColumnIcon, HammerIcon, MessagesSquareIcon, SettingsIcon } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { needsMcpSignIn } from "@t3tools/client-runtime/tools-settings";
import type { ReactNode } from "react";
import { useGT } from "gt-react";
import { memo } from "react";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";

import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  resolveThreadAttentionKind,
  type ThreadAttentionKind,
} from "@t3tools/client-runtime/state/thread-status";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  hasUnreadCompletion,
  sideChatNeedsUser,
  useDesktopNotifications,
} from "../../desktopNotifications";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useScratchProject } from "../../hooks/useScratchProject";
import { useClientSettings, useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { useDelegatedUnderParent, useQuietThreadShells } from "../../state/entities";
import {
  openThreadTab,
  type ThreadTab,
  useActiveThreadTab,
  useThreadTabs,
} from "../../state/threadTab";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { sideChatParent } from "./SidebarThreadRow";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { mcpFailuresByEnvironmentAtom } from "../../state/presentation";
import { cn } from "../../lib/utils";
import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import {
  resolveEnvironmentIdentificationPillLabel,
  resolveSidebarStageBackdropVariant,
  SidebarStageBackdrop,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { Badge } from "../ui/badge";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "../ui/sidebar";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { IssueGlyph } from "../issue/issuePresentation";
import { type AppTab, isSidebarUtilityPage, resolveAppTab } from "./mainAppLocation";
import { SidebarNotifications } from "./SidebarNotifications";
import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";
import { SidebarHostPressureWarning } from "./SidebarHostPressureWarning";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";
import { SidebarUpdateArchitectureWarning, SidebarUpdatePill } from "./SidebarUpdatePill";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
}: {
  isElectron: boolean;
}) {
  const stageLabel = useEnvironmentStageLabel();
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const gt = useGT();
  const backdropVariant = resolveSidebarStageBackdropVariant(
    stageLabel,
    environmentIdentificationMode,
  );
  const pillLabel =
    environmentIdentificationMode === "pill"
      ? resolveEnvironmentIdentificationPillLabel(stageLabel)
      : null;

  return (
    <div
      className={cn(
        "relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 pr-3",
        isElectron && "drag-region",
      )}
    >
      {backdropVariant ? <SidebarStageBackdrop variant={backdropVariant} /> : null}
      <div className="relative top-[calc(var(--workspace-controls-top)-env(safe-area-inset-top))] z-10 ml-[calc(var(--workspace-controls-left)-env(safe-area-inset-left))] flex shrink-0 items-center md:hidden">
        <SidebarTrigger
          variant={backdropVariant ? "media-navigation" : "ghost"}
          className="relative top-auto translate-y-0"
          aria-label={gt`Toggle main sidebar`}
        />
      </div>
      <div className="relative z-10 flex h-8 min-w-0 flex-1 flex-wrap content-start items-center gap-x-2 overflow-hidden py-0.5">
        {pillLabel ? (
          <div className="ml-1 flex h-7 items-center">
            <Badge data-environment-identification="pill" size="sm" variant="secondary">
              {pillLabel}
            </Badge>
          </div>
        ) : null}
      </div>
    </div>
  );
});

function AppRailItem({
  icon,
  label,
  active,
  onClick,
  badges,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  /** Drawn over the button, which clips its own content. */
  badges?: ReactNode;
}) {
  return (
    <SidebarMenuItem>
      <SharedTooltipTrigger
        render={
          <SidebarMenuButton
            aria-label={label}
            aria-current={active ? "page" : undefined}
            data-app-tab-active={active ? "" : undefined}
            onClick={onClick}
            size="icon"
          >
            {icon}
          </SidebarMenuButton>
        }
        label={label}
        side="right"
      />
      {badges}
    </SidebarMenuItem>
  );
}

type ThreadAttentionCounts = Readonly<Record<ThreadAttentionKind, number>>;

/** Every kind keeps its own corner, so a count never moves when another appears. */
const ATTENTION_BADGES: Readonly<Record<ThreadAttentionKind, string>> = {
  approval: "-top-0.5 -left-1 bg-warning",
  input: "-top-0.5 -right-1 bg-indigo-400 dark:bg-indigo-300",
  failed: "-bottom-0.5 -left-1 bg-error",
  finished: "-right-1 -bottom-0.5 bg-success",
};
const ATTENTION_KINDS = ["approval", "input", "failed", "finished"] as const;

/** The threads of a tab that need the user or ended unseen, as their rows show them. */
function useThreadAttentionCounts(tab: ThreadTab): ThreadAttentionCounts {
  const threads = useQuietThreadShells();
  const { tabOf } = useThreadTabs();
  const delegatedUnderParent = useDelegatedUnderParent();
  const lastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const onlyWhenNeeded = useClientSettings((settings) => settings.notificationsOnlyWhenNeeded);
  const notifications = useDesktopNotifications((state) => state.items);
  const now = `${useNowMinute()}:00.000Z`;
  const counts = { approval: 0, input: 0, failed: 0, finished: 0 };
  for (const thread of filterVisibleThreadListThreads(threads, { delegatedUnderParent })) {
    if (
      tabOf(thread) !== tab ||
      thread.settledOverride === "settled" ||
      effectiveSnoozed(thread, { now })
    )
      continue;
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    const kind = resolveThreadAttentionKind({
      ...thread,
      onlyWhenNeeded,
      hasUnreadCompletionNotification: hasUnreadCompletion(notifications, ref, sideChatParent),
      sideChatNeedsUser: sideChatNeedsUser(notifications, ref, sideChatParent),
      lastVisitedAt: resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        lastVisitedAtById[scopedThreadKey(ref)],
      ),
    });
    if (kind !== null) counts[kind] += 1;
  }
  return counts;
}

function ThreadTabItem({
  tab,
  icon,
  label,
  active,
  onClick,
}: {
  tab: ThreadTab;
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  const gt = useGT();
  const counts = useThreadAttentionCounts(tab);
  const countLabels: Record<ThreadAttentionKind, string> = {
    approval: gt`Approvals: ${{ count: counts.approval }}`,
    input: gt`Questions: ${{ count: counts.input }}`,
    failed: gt`Failed: ${{ count: counts.failed }}`,
    finished: gt`Finished: ${{ count: counts.finished }}`,
  };
  const shown = ATTENTION_KINDS.filter((kind) => counts[kind] > 0);
  return (
    <AppRailItem
      icon={icon}
      label={[label, ...shown.map((kind) => countLabels[kind])].join(" · ")}
      active={active}
      onClick={onClick}
      badges={shown.map((kind) => (
        <span
          key={kind}
          aria-hidden
          data-attention={kind}
          className={cn(
            "pointer-events-none absolute z-10 flex h-3 min-w-3 items-center justify-center rounded-full px-0.5 text-3xs/none font-bold text-black tabular-nums ring-2 ring-sidebar",
            ATTENTION_BADGES[kind],
          )}
        >
          {counts[kind] > 99 ? "99+" : counts[kind]}
        </span>
      ))}
    />
  );
}

/** The left strip. It stays put while the sidebar and the page beside it change. */
export const AppRail = memo(function AppRail() {
  const navigate = useNavigate();
  const router = useRouter();
  const { scratchEnvironmentId, startScratchThread } = useScratchProject();
  const threadTab = useActiveThreadTab();
  const gt = useGT();
  const { isMobile, setOpenMobile, setOpen } = useSidebar();
  const pathname = useLocation({ select: (location) => location.pathname });
  const activeTab = resolveAppTab(pathname);
  const mcpSignInNeeded = useAtomValue(mcpFailuresByEnvironmentAtom, needsMcpSignIn);
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();
  const [hiddenEntries] = useHiddenNavigationEntries();
  const openThreads = (tab: ThreadTab) => {
    const isShown = activeTab === "threads" && threadTab === tab && !isSidebarUtilityPage(pathname);
    if (isShown) {
      if (!isMobile) setOpen(true);
      return;
    }
    if (openThreadTab(router, tab)) return;
    const environmentId = tab === "chat" ? scratchEnvironmentId(null) : null;
    if (environmentId !== null) void startScratchThread(environmentId);
    else void navigate({ to: "/" });
  };
  const openTab = (tab: Exclude<AppTab, "threads">) => {
    if (isMobile) setOpenMobile(false);
    if (tab === activeTab) return;
    if (tab === "pull-requests") {
      void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() });
    } else if (tab === "issues") {
      void navigate({ to: "/issues", search: readIssueListPreferences() });
    } else {
      void navigate({ to: tab === "usage" ? "/usage" : "/settings" });
    }
  };
  const threadItem = (tab: ThreadTab, icon: ReactNode, label: string) => (
    <ThreadTabItem
      tab={tab}
      icon={icon}
      label={label}
      active={activeTab === "threads" && threadTab === tab}
      onClick={() => openThreads(tab)}
    />
  );
  const item = (tab: Exclude<AppTab, "threads">, icon: ReactNode, label: string) => (
    <AppRailItem
      icon={icon}
      label={label}
      active={tab === activeTab}
      onClick={() => openTab(tab)}
    />
  );

  return (
    <nav
      aria-label={gt`App`}
      data-app-sidebar=""
      data-app-rail=""
      className="app-rail flex w-(--app-rail-width) shrink-0 flex-col items-center justify-between pt-1 pb-3 text-sidebar-foreground"
    >
      <span aria-hidden className="app-rail-pill" />
      <ul className="flex flex-col gap-1.5">
        {threadItem("build", <HammerIcon />, gt({ context: "tab with coding threads" })`Build`)}
        {threadItem(
          "chat",
          <MessagesSquareIcon />,
          gt({ context: "tab with threads that have no project" })`Chat`,
        )}
        {pullRequestsSupported && !hiddenEntries.includes("pullRequests")
          ? item("pull-requests", <PullRequestGlyph.pullRequest />, gt`Pull requests`)
          : null}
        {issuesSupported && !hiddenEntries.includes("issues")
          ? item(
              "issues",
              <IssueGlyph.issue />,
              gt({ context: "sidebar link to the list of issues" })`Issues`,
            )
          : null}
      </ul>
      <ul className="flex flex-col items-center gap-1.5">
        <SidebarNotifications />
        <SidebarHostPressureWarning />
        <SidebarUpdatePill />
        {!hiddenEntries.includes("usage")
          ? item("usage", <ChartNoAxesColumnIcon />, gt`Usage`)
          : null}
        {item(
          "settings",
          <>
            <SettingsIcon />
            {mcpSignInNeeded ? (
              <span
                aria-hidden
                className="absolute right-1 top-1 size-2 rounded-full bg-warning ring-2 ring-sidebar"
              />
            ) : null}
          </>,
          gt`Settings`,
        )}
      </ul>
    </nav>
  );
});

export const SidebarChromeFooter = memo(function SidebarChromeFooter() {
  return (
    <SidebarFooter className="@container empty:hidden">
      <SidebarProviderUpdatePill />
      <SidebarUpdateArchitectureWarning />
      <SidebarMenu className="empty:hidden">
        <SidebarThreadUndoNotice />
      </SidebarMenu>
    </SidebarFooter>
  );
});
