import { type ComponentProps, createContext, type ReactNode, use } from "react";

import { useMediaQuery } from "../hooks/useMediaQuery";
import { PageEmptyState } from "./PageEmptyState";
import { Button } from "./ui/button";

/** Wide enough for a list with its selected item open beside it. */
export function useListDetailSplit() {
  return useMediaQuery("lg");
}

/** True in a list narrowed to sit beside its detail: icon menus and two-line rows. */
export const CompactListContext = createContext(false);

/** The trigger of a list's sort, filter and saved view menus. */
export function ListToolbarButton(props: Omit<ComponentProps<typeof Button>, "variant" | "size">) {
  const compact = use(CompactListContext);
  return (
    <Button
      {...props}
      variant={compact ? "ghost-muted" : "outline"}
      size={compact ? "icon-sm" : "default"}
    />
  );
}

export function ListToolbarLabel({ children }: { children: ReactNode }) {
  return use(CompactListContext) ? <span className="sr-only">{children}</span> : children;
}

/** Fills the detail side while nothing is selected. */
export function ListDetailEmpty(
  props: Pick<ComponentProps<typeof PageEmptyState>, "icon" | "title" | "description">,
) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-center bg-background p-8">
      <PageEmptyState {...props} />
    </div>
  );
}
