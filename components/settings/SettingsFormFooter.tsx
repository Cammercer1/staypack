import { cn } from "@/lib/utils";
import { Check, Circle, LoaderCircle } from "lucide-react";

export type SettingsEditState = "clean" | "dirty" | "saving";

export function SettingsFormFooter({
  state, cleanMessage, saveLabel, onDiscard, error,
}: {
  state: SettingsEditState;
  cleanMessage: string;
  saveLabel: string;
  onDiscard: () => void;
  error?: string | null;
}) {
  const saving = state === "saving";
  const StatusIcon = saving ? LoaderCircle : state === "dirty" ? Circle : Check;
  return (
    <footer className={cn("space-y-3 border-t border-base-300 bg-base-100 px-4 py-3 sm:px-6",
      state !== "clean" && "bottom-0 z-10 shadow-sm [@media(min-width:24rem)_and_(min-height:36rem)]:sticky")}>
      {error && <p role="alert" className="text-sm font-medium text-error">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <StatusIcon aria-hidden="true" className={saving ? "size-4 motion-safe:animate-spin" : "size-3.5 shrink-0"} />
          {saving ? "Saving changes…" : state === "dirty" ? <span>Unsaved<span className="max-[399px]:sr-only"> changes</span></span> : cleanMessage}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {state !== "clean" && (
            <button type="button" className="du-btn du-btn-ghost du-btn-sm min-h-11 px-3" disabled={saving} onClick={onDiscard}>
              Discard
            </button>
          )}
          <button type="submit" aria-label={saving ? "Saving…" : saveLabel} className="du-btn du-btn-primary du-btn-sm min-h-11 px-4" disabled={state !== "dirty"}>
            {saving ? "Saving…" : <><span className="min-[400px]:hidden">Save</span><span className="hidden min-[400px]:inline">{saveLabel}</span></>}
          </button>
        </div>
      </div>
    </footer>
  );
}
