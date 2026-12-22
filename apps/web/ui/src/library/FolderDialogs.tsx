import { useRef, useState, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Plus, X } from "lucide-react";
import { ApiError } from "@/api/apiClient";
import { Button } from "@/components/ui/button";
import { folderService } from "@/service/folders.service";
import { folderColors, type FolderColor } from "@/types/library";
import { FolderIcon } from "./FolderIcon";
import { ReadingPicker } from "./ReadingPicker";
import { FolderDialogContext, type FolderAction } from "./useFolderDialog";
import { useLibrary } from "./useLibrary";

const titles = {
  assign: "Move to folder", create: "Create new folder", rename: "Rename folder", color: "Change color",
  manage: "Manage readings", delete: "Delete folder?",
};

export function FolderDialogs({ children }: { children: ReactNode }) {
  const [action, setAction] = useState<FolderAction | null>(null);
  const trigger = useRef<HTMLElement | null>(null);

  return (
    <FolderDialogContext.Provider value={(next, source) => {
      trigger.current = source ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      setAction(next);
    }}>
      {children}
      {action && <FolderDialog key={action.kind} action={action} create={readingId => setAction({ kind: "create", readingId })} close={() => {
        setAction(null);
        requestAnimationFrame(() => {
          const target = trigger.current;
          if (target?.isConnected) target.focus();
          else document.getElementById("library-title")?.focus();
        });
      }} />}
    </FolderDialogContext.Provider>
  );
}

function FolderDialog({ action, create, close }: { action: FolderAction; create: (readingId: string) => void; close: () => void }) {
  const nameInput = useRef<HTMLInputElement>(null);
  const portal = useRef<HTMLDivElement>(null);
  const { folders, folderIds, saveFolder, updateFolderReadings, removeFolder, updateMemberships, refresh } = useLibrary();
  const { kind } = action;
  const folder = "folder" in action ? action.folder : undefined;
  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState<FolderColor>(folder?.color ?? "harbor");
  const [selected, setSelected] = useState(() => {
    if (action.kind === "assign") return folderIds.get(action.readingId) ?? [];
    if (action.kind === "create" && action.readingId) return [action.readingId];
    return folder?.readingIds ?? [];
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const assigning = kind === "assign";
  const creating = kind === "create";
  const deleting = kind === "delete";
  const naming = creating || kind === "rename";
  const normalized = name.trim().normalize("NFC");
  const length = [...normalized].length;
  const full = creating && folders.length >= 20;
  const duplicate = naming && folders.some(f => f.id !== folder?.id && f.name.toLowerCase() === normalized.toLowerCase());
  const validation = full ? "You can have up to 20 folders."
    : duplicate ? "You already have a folder with this name."
    : naming && (length > 40 || (name && !length)) ? "Enter a folder name of 1–40 characters." : "";

  function toggle(id: string) {
    setError("");
    if (selected.includes(id)) setSelected(selected.filter(key => key !== id));
    else if (selected.length >= 20) setError("Each folder can hold up to 20 readings.");
    else setSelected([...selected, id]);
  }

  async function save() {
    if (saving || validation || (naming && !length)) return;
    setSaving(true);
    try {
      switch (action.kind) {
        case "assign":
          updateMemberships(await folderService.assign(action.readingId, selected));
          break;
        case "create":
          saveFolder(await folderService.create(normalized, selected));
          break;
        case "manage":
          updateFolderReadings(await folderService.manageReadings(action.folder.id, selected));
          break;
        case "delete":
          removeFolder(await folderService.remove(action.folder.id));
          break;
        default: {
          const changes = kind === "color" ? { color } : { name: normalized };
          saveFolder(await folderService.update(action.folder.id, changes));
        }
      }
      close();
    } catch (failure) {
      setSaving(false);
      setError(failure instanceof ApiError ? failure.message : "Changes couldn’t be saved. Check your connection and try again.");
      if (failure instanceof ApiError && [404, 409].includes(failure.status)) refresh();
    }
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !saving) close(); }}>
      <div ref={portal} />
      <Dialog.Portal container={portal}>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/30" />
        <Dialog.Popup data-assigning={assigning} initialFocus={naming ? nameInput : undefined} className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-library-border bg-card p-5 text-sm text-card-foreground shadow-lg">
          <div className="mb-4 flex items-center justify-between gap-3">
            <Dialog.Title className="workspace-title text-2xl">{titles[kind]}</Dialog.Title>
            <Dialog.Close disabled={saving} aria-label="Close" render={<Button size="icon" variant="ghost" />}><X /></Dialog.Close>
          </div>
          <form onSubmit={event => { event.preventDefault(); void save(); }}>
            <fieldset disabled={saving} className="grid min-w-0 gap-4">
              {deleting && <Dialog.Description className="wrap-anywhere">
                Delete “{folder?.name}”? Its readings will stay in your Library and in any other folders.
              </Dialog.Description>}
              {naming && (
                <div className="grid gap-2">
                  <div className="flex justify-between">
                    <label htmlFor="folder-name">Folder name</label><span>{length} / 40</span>
                  </div>
                  <input ref={nameInput} id="folder-name" className="folder-input pl-3" required value={name}
                    onChange={e => { setName(e.target.value); setError(""); }} />
                </div>
              )}
              {kind === "color" && (
                <div className="grid grid-cols-2 gap-2">
                  {folderColors.map(choice => (
                    <label key={choice} className="flex cursor-pointer items-center gap-2 rounded-lg border border-library-border p-3 capitalize">
                      <input type="radio" name="color" checked={choice === color} onChange={() => setColor(choice)} />
                      <FolderIcon color={choice} filled={!!folder?.readingIds.length} className="size-6" />{choice}
                    </label>
                  ))}
                </div>
              )}
              {action.kind === "assign" && (
                <>
                  <Dialog.Description className="workspace-title text-base wrap-anywhere">{action.title}</Dialog.Description>
                  {folders.length > 0 && (
                    <div className="max-h-[45dvh] overflow-y-auto rounded-lg border border-library-border py-1">
                      {folders.map(entry => (
                        <label key={entry.id} className="flex min-h-[38px] cursor-pointer items-center gap-3 px-3 py-1 hover:bg-(--q-hover)">
                          <input type="checkbox" className="size-4 shrink-0 accent-(--q-harbor)" checked={selected.includes(entry.id)}
                            onChange={() => toggle(entry.id)} aria-label={entry.name} />
                          <FolderIcon picker color={entry.color} filled={entry.readingIds.length > 0} className="size-5" />
                          <span className="wrap-anywhere">{entry.name}</span>
                          <span className="ml-auto text-xs text-library-muted-foreground tabular-nums">{entry.readingIds.length}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <button type="button" className="flex cursor-pointer items-center gap-1 justify-self-start text-(--q-harbor) hover:underline"
                    onClick={() => create(action.readingId)}>
                    <Plus className="size-4" /><span className="underline underline-offset-4">New folder…</span>
                  </button>
                </>
              )}
              {creating && <p>Add readings now (optional)</p>}
              {(creating || kind === "manage") && <ReadingPicker selected={selected} toggle={toggle} />}
              {(validation || error) && <p role="alert" className="text-destructive">{validation || error}</p>}
              <div className="flex justify-end gap-2">
                <Dialog.Close render={<Button type="button" size="lg" variant={assigning ? "ghost" : "outline"} />}>Cancel</Dialog.Close>
                <Button type="submit" className={assigning ? "folder-primary h-9" : undefined} variant={deleting ? "destructive" : "default"} disabled={saving || !!validation || (naming && !length)}>
                  {saving ? "Saving…" : creating ? "Create folder" : deleting ? "Delete folder" : assigning ? "Save" : "Save changes"}
                </Button>
              </div>
            </fieldset>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
