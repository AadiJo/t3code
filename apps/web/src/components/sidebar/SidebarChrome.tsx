import { ChartNoAxesColumnIcon, MessagesSquareIcon, SettingsIcon } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { needsMcpSignIn } from "@t3tools/client-runtime/tools-settings";
import type { ReactNode } from "react";
import { useGT } from "gt-react";
import { memo } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

import { useEnvironmentIdentificationMode } from "../../hooks/useSettings";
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
import {
  type AppTab,
  isSidebarUtilityPage,
  resolveAppTab,
  useNavigateToMainApp,
} from "./mainAppLocation";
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
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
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
    </SidebarMenuItem>
  );
}

/** The left strip. It stays put while the sidebar and the page beside it change. */
export const AppRail = memo(function AppRail() {
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const gt = useGT();
  const { isMobile, setOpenMobile, setOpen } = useSidebar();
  const pathname = useLocation({ select: (location) => location.pathname });
  const activeTab = resolveAppTab(pathname);
  const mcpSignInNeeded = useAtomValue(mcpFailuresByEnvironmentAtom, needsMcpSignIn);
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();
  const [hiddenEntries] = useHiddenNavigationEntries();
  const openTab = (tab: AppTab) => {
    if (tab === "threads") {
      if (activeTab !== "threads" || isSidebarUtilityPage(pathname)) void navigateToMainApp();
      else if (!isMobile) setOpen(true);
      return;
    }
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
  const item = (tab: AppTab, icon: ReactNode, label: string) => (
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
      className="app-rail flex w-(--app-rail-width) shrink-0 flex-col items-center justify-between bg-sidebar pt-1 pb-3 text-sidebar-foreground"
    >
      <span aria-hidden className="app-rail-pill" />
      <ul className="flex flex-col gap-1.5">
        {item("threads", <MessagesSquareIcon />, gt`Threads`)}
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
        {!hiddenEntries.includes("usage")
          ? item("usage", <ChartNoAxesColumnIcon />, gt`Usage`)
          : null}
      </ul>
      <ul className="flex flex-col items-center gap-1.5">
        <SidebarNotifications />
        <SidebarHostPressureWarning />
        <SidebarUpdatePill />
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
