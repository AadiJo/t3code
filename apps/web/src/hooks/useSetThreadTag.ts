import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { MUTED_TAG } from "@t3tools/client-runtime/state/thread-alert-kinds";
import { BUILD_TAB_TAG } from "@t3tools/client-runtime/state/thread-tab";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { msg, useMessages } from "gt-react";

import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";

const TAG_ACTIONS = {
  mute: { tag: MUTED_TAG, tagged: true },
  unmute: { tag: MUTED_TAG, tagged: false },
  "move-to-build": { tag: BUILD_TAB_TAG, tagged: true },
  "move-to-chat": { tag: BUILD_TAB_TAG, tagged: false },
} as const;

/** Runs the thread menu choices that a tag stores, and says why when the server refuses. */
export function useThreadTagAction() {
  const m = useMessages();
  const setTag = useAtomCommand(threadEnvironment.setTag, { reportFailure: false });
  return async (threadRef: ScopedThreadRef, action: keyof typeof TAG_ACTIONS) => {
    const result = await setTag({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, ...TAG_ACTIONS[action] },
    });
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: m(msg("Could not update this thread")),
        description:
          thrownErrorMessage(squashAtomCommandFailure(result), m) ?? m(msg("An error occurred.")),
      }),
    );
  };
}
