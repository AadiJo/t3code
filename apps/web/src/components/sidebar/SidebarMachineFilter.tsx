import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";

import { Menu, MenuCheckboxItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

/** The Chat sidebar's only list filter: which machines' chats show. */
export function SidebarMachineFilter(props: {
  readonly environments: readonly {
    readonly environmentId: EnvironmentId;
    readonly label: string;
  }[];
  readonly excludedEnvironmentIds: ReadonlySet<EnvironmentId>;
  readonly onChange: (excludedIds: ReadonlySet<EnvironmentId>) => void;
}) {
  const gt = useGT();
  const excluded = props.excludedEnvironmentIds;
  if (props.environments.length < 2 && excluded.size === 0) return null;
  return (
    <Menu>
      <MenuTrigger render={<SidebarHeaderIconButton label={gt`Filter environments`} />}>
        <ListFilterIcon className="size-4" />
        {excluded.size > 0 ? (
          <span
            aria-hidden
            className="absolute top-1 right-1 size-1.5 rounded-full bg-warning ring-2 ring-sidebar"
          />
        ) : null}
      </MenuTrigger>
      <MenuPopup align="end">
        {props.environments.map(({ environmentId, label }) => (
          <MenuCheckboxItem
            key={environmentId}
            checked={!excluded.has(environmentId)}
            closeOnClick={false}
            onCheckedChange={(checked) => {
              const next = new Set(excluded);
              if (checked) next.delete(environmentId);
              else next.add(environmentId);
              props.onChange(next);
            }}
          >
            {label}
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
