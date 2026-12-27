import { createRouter, RouterHistory } from "@tanstack/react-router";

import { appTabTransitionTypes } from "./components/sidebar/mainAppLocation";
import { observeNavigationBlockers } from "./lib/navigationBlockers";
import { routeTree } from "./routeTree.gen";

/** Commits a route, animating it when it opens another tab of the left strip. */
function commitWithTabTransition(from: string | undefined, to: string, commit: () => void) {
  const types =
    typeof document === "undefined" ||
    typeof document.startViewTransition !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? false
      : appTabTransitionTypes(from, to);
  if (types === false) return commit();
  // Rejects when a quick second navigation replaces this one; the route still commits.
  document.startViewTransition({ update: commit, types }).ready.catch(() => {});
}

export function getRouter(history: RouterHistory) {
  const router = createRouter({
    routeTree,
    history: observeNavigationBlockers(history),
    context: {},
    defaultPreload: "intent",
  });
  router.startViewTransition = (commit) =>
    commitWithTabTransition(
      router.state.resolvedLocation?.pathname,
      router.latestLocation.pathname,
      commit,
    );
  return router;
}

export type AppRouter = ReturnType<typeof getRouter>;

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}
