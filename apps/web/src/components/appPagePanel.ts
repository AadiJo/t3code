import { createContext } from "react";

/**
 * The area beside the left strip, where Settings and Usage render over the thread they opened
 * from. Null until it mounts; undefined outside the app shell.
 */
export const AppPagePanelContext = createContext<HTMLElement | null | undefined>(undefined);
