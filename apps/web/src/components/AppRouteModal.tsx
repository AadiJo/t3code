import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import { useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { getCommandPaletteOpener } from "../commandPaletteStore";
import { requestWorkspaceContentFocus, requestWorkspaceFocus } from "../lib/workspaceFocus";
import { AppPagePanelContext } from "./appPagePanel";
import { useCloseAppModal } from "./sidebar/mainAppLocation";
import { GlobalVoiceInputIndicator } from "./chat/GlobalVoiceInputIndicator";
import { Button } from "./ui/button";
import { closeOpenPopups } from "./ui/open-popups";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";

/**
 * Fills the app panel with the Settings or Usage route, over the thread that opened it. Esc
 * returns to that thread. Keyboard guards that skip dialogs exempt `[data-app-modal]`, because
 * these pages own their shortcuts.
 */
export function AppRouteModal({
  label,
  actionsRef,
  children,
}: {
  label: string;
  actionsRef?: RefObject<DialogPrimitive.Root.Actions | null>;
  children: ReactNode;
}) {
  const closeAppModal = useCloseAppModal();
  const [open, setOpen] = useState(true);
  const closeReasonRef = useRef<DialogPrimitive.Root.ChangeEventReason | null>(null);
  // Focus the surface, not its first control: no stray focus ring, no phone keyboard.
  // On close, return focus to the opener only after a keyboard close (Esc, or a shortcut that
  // closes through `actionsRef`); after a pointer close it would paint a focus ring.
  const popupRef = useRef<HTMLDivElement>(null);
  const [opener] = useState(
    () =>
      getCommandPaletteOpener() ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null),
  );
  const panel = useContext(AppPagePanelContext);
  const router = useRouter();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- popups opened before a keyboard shortcut opened the modal would stay drawn above it
  useEffect(closeOpenPopups, []);
  // Leaving the page without closing (Navigation: Back) unmounts a focused field during a
  // commit, when React no longer delivers its blur, so commit-on-blur rows would drop what was
  // typed. Blur text fields before the navigation renders; other controls keep their focus.
  // Not onBeforeNavigate: the router skips it while a past redirect is still recorded.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- router listener that blurs a field before navigation unmounts it
  useEffect(
    () =>
      router.subscribe("onBeforeLoad", ({ pathChanged }) => {
        const focused = document.activeElement;
        if (pathChanged && focused?.matches("input, textarea, [contenteditable]")) {
          blurFocusedWithin(popupRef.current);
        }
      }),
    [router],
  );

  if (panel === null) return null;
  return (
    <DialogPrimitive.Root
      open={open}
      // The left strip stays usable beside the page.
      modal={false}
      actionsRef={actionsRef}
      // Portaled layers outside this tree (toasts, Clerk, confirm dialogs) are not backdrop presses.
      disablePointerDismissal
      onOpenChange={(nextOpen, eventDetails) => {
        if (nextOpen) return;
        // Base UI's dismiss handler fires on held Esc repeats after a nested popup closes.
        if (eventDetails.reason === "escape-key" && eventDetails.event.repeat) {
          return eventDetails.cancel();
        }
        // Some IMEs cancel composition with an Escape that reports keyCode 229.
        if (
          eventDetails.reason === "escape-key" &&
          (eventDetails.event.isComposing || eventDetails.event.keyCode === 229)
        ) {
          return eventDetails.cancel();
        }
        // Esc from a layer outside Base UI (Clerk's modals) is that layer's to handle.
        const target = eventDetails.event.target;
        if (
          eventDetails.reason === "escape-key" &&
          target !== document.body &&
          target instanceof Node &&
          !popupRef.current?.contains(target)
        ) {
          return eventDetails.cancel();
        }
        // Closing unmounts a focused field without a blur, so commit-on-blur rows would
        // drop what was typed. Blur first so they commit.
        blurFocusedWithin(popupRef.current);
        closeReasonRef.current = eventDetails.reason;
        setOpen(false);
      }}
      onOpenChangeComplete={(nextOpen) => {
        if (!nextOpen) void closeAppModal();
      }}
    >
      <DialogPrimitive.Portal container={panel}>
        <DialogPrimitive.Popup
          ref={popupRef}
          initialFocus={popupRef}
          finalFocus={(closeType) => {
            const keyboardClose =
              closeType === "keyboard" || closeReasonRef.current === "imperative-action";
            if (!keyboardClose) return false;
            if (!opener?.isConnected || opener === document.body) {
              // Dismissing a popup on open can remove its focused control.
              requestWorkspaceContentFocus();
              return false;
            }
            if (!opener.closest("[inert]")) return opener;
            // The thread behind the modal stays inert until the route closes, so its area
            // takes focus once it is usable again.
            const area = opener.closest<HTMLElement>("[data-workspace-area]");
            if (area?.dataset.workspaceArea)
              requestWorkspaceFocus({ area: area.dataset.workspaceArea });
            return false;
          }}
          aria-label={label}
          data-slot="dialog-popup"
          data-app-modal=""
          className="absolute inset-0 z-50 flex min-h-0 min-w-0 flex-col overflow-hidden bg-background text-foreground outline-none max-sm:pb-safe"
        >
          {children}
          <GlobalVoiceInputIndicator />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function blurFocusedWithin(container: HTMLElement | null) {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && container?.contains(focused)) focused.blur();
}

/** Narrow windows have no left strip to leave the page with. */
export function AppRouteModalClose() {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <DialogPrimitive.Close
          aria-label={gt`Close`}
          render={<Button size="icon-sm" variant="ghost" className="md:hidden" />}
        />
      }
      label={
        <>
          <T>Close (Esc)</T>
        </>
      }
      side="bottom"
    >
      <XIcon />
    </SharedTooltipTrigger>
  );
}
