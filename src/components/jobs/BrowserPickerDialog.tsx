import { useEffect, useState } from "react";
import { Globe } from "@phosphor-icons/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { apiJobDiva } from "../../lib/api";
import type { BrowserOption } from "../../types";

const STORAGE_KEY = "recdesk_jobdiva_browser";

export function getSavedJobDivaBrowser(): string | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export function setSavedJobDivaBrowser(browserId: string) {
  try {
    localStorage.setItem(STORAGE_KEY, browserId);
  } catch {
    // ignore storage errors
  }
}

export async function openUrlWithChosenBrowser(url: string, browserId: string): Promise<void> {
  if (browserId === "default") {
    await openUrl(url);
  } else {
    await apiJobDiva.openUrlInBrowser(url, browserId);
  }
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelected: (browserId: string) => void;
}

export function BrowserPickerDialog({ open, onOpenChange, onSelected }: Props) {
  const [browsers, setBrowsers] = useState<BrowserOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    apiJobDiva
      .detectBrowsers()
      .then((list) => setBrowsers(list))
      .catch(() => setBrowsers([{ id: "default", name: "System Default Browser" }]))
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Choose browser</DialogTitle>
          <DialogDescription>
            Select which browser opens JobDiva job links. RecDesk remembers your choice for one-click opening next time.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5 px-6 pb-5 pt-2">
          {loading ? (
            <p className="py-4 text-center text-xs text-fg-subtle">Detecting installed browsers…</p>
          ) : (
            browsers.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSavedJobDivaBrowser(b.id);
                  onOpenChange(false);
                  onSelected(b.id);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl border border-border/80 bg-surface px-3.5 py-2.5 text-left text-[13px] font-medium text-fg transition-colors hover:border-primary/50 hover:bg-surface-hover cursor-pointer"
              >
                <Globe className="h-4 w-4 text-primary shrink-0" />
                <span>{b.name}</span>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
