import { useRef } from "react";
import { Menu } from "@base-ui/react/menu";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReadingFolder } from "@/types/library";
import { useFolderDialog } from "./useFolderDialog";

export function FolderMenu({ folder }: { folder: ReadingFolder }) {
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const open = useFolderDialog();

  return (
    <div ref={menu} className="relative ml-auto">
      <Menu.Root modal={false}>
        <Menu.Trigger ref={trigger} aria-label={"Folder actions for " + folder.name} render={<Button variant="ghost" size="icon" />}>
          <Ellipsis />
        </Menu.Trigger>
        <Menu.Portal container={menu}>
          <Menu.Positioner align="end" sideOffset={4} className="z-40">
            <Menu.Popup className="max-h-(--available-height) w-48 overflow-y-auto rounded-xl border border-library-border bg-card p-1 text-sm text-card-foreground shadow-lg">
              {([["rename", "Rename folder"], ["color", "Change color"], ["manage", "Manage readings"], ["delete", "Delete folder"]] as const)
                .map(([kind, label]) => (
                  <Menu.Item key={kind} className="folder-action" data-danger={kind === "delete"}
                    onClick={() => open({ kind, folder }, trigger.current ?? undefined)}>{label}</Menu.Item>
                ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
