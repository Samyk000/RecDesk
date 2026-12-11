import { useState } from "react";
import {
  DownloadSimple,
  FileXls,
  Info,
  ShieldCheck,
  UploadSimple,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { readFile, readTextFile, writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { useQueryClient } from "@tanstack/react-query";
import { useTheme } from "../store/theme";
import { apiClients, apiData, apiJobs } from "../lib/api";
import { PageHeader } from "../components/common/PageHeader";
import { Button } from "../components/ui/button";
import { Switch } from "../components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "../components/ui/tooltip";
import { errorMessage, cn } from "../lib/utils";
import type { ExcelImportValidation } from "../lib/excelImport";
import { ExcelImportPreviewDialog } from "../components/common/ExcelImportPreviewDialog";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import type { ExportEnvelope, ThemeMode, ThemeName } from "../types";

const themeModeCards: { value: ThemeMode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
];

const colorThemes: { value: ThemeName; label: string; primary: string; bg: string; darkBg: string }[] = [
  { value: "blue", label: "Titanium", primary: "#1d4ed8", bg: "#f7f6f2", darkBg: "#141312" },
  { value: "teal", label: "Emerald", primary: "#047857", bg: "#f6f6f2", darkBg: "#121413" },
  { value: "violet", label: "Indigo", primary: "#4f46e5", bg: "#f6f5f2", darkBg: "#141316" },
  { value: "rose", label: "Crimson", primary: "#be123c", bg: "#f7f5f3", darkBg: "#151213" },
  { value: "amber", label: "Amber", primary: "#92400e", bg: "#f7f4ee", darkBg: "#141210" },
  { value: "slate", label: "Coral", primary: "#c2410c", bg: "#f7f5f2", darkBg: "#151311" },
];

function ThemeThumbnail({ mode, accent }: { mode: ThemeMode; accent: string }) {
  const lightWindow = (
    <div className="flex h-full w-full overflow-hidden rounded-[7px] bg-[#f7f6f2] p-1.5 gap-1">
      <div className="w-[26%] rounded-[4px] bg-[#eae7df] p-1 flex flex-col gap-1">
        <div className="flex gap-0.5">
          <span className="h-1 w-1 rounded-full bg-[#e06c65]" />
          <span className="h-1 w-1 rounded-full bg-[#e5b54f]" />
          <span className="h-1 w-1 rounded-full bg-[#5cb860]" />
        </div>
        <div className="mt-1 h-1 w-full rounded-full bg-[#d2cec4]" />
        <div className="h-1 w-3/4 rounded-full bg-[#dcd8cf]" />
        <div className="h-1 w-4/5 rounded-full bg-[#dcd8cf]" />
      </div>
      <div className="flex-1 rounded-[4px] bg-white p-1.5 flex flex-col justify-between shadow-2xs">
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-6 rounded-full bg-[#d6d3cb]" />
          <span className="h-2 w-4 rounded-full" style={{ backgroundColor: accent }} />
        </div>
        <div className="space-y-1">
          <div className="h-1.5 w-4/5 rounded-full bg-[#eceae4]" />
          <div className="h-1.5 w-3/5 rounded-full bg-[#eceae4]" />
        </div>
        <div className="h-2.5 w-full rounded-[3px] border border-[#e6e3dc] bg-[#faf9f7]" />
      </div>
    </div>
  );

  const darkWindow = (
    <div className="flex h-full w-full overflow-hidden rounded-[7px] bg-[#171614] p-1.5 gap-1">
      <div className="w-[26%] rounded-[4px] bg-[#22211e] p-1 flex flex-col gap-1">
        <div className="flex gap-0.5">
          <span className="h-1 w-1 rounded-full bg-[#e06c65]" />
          <span className="h-1 w-1 rounded-full bg-[#e5b54f]" />
          <span className="h-1 w-1 rounded-full bg-[#5cb860]" />
        </div>
        <div className="mt-1 h-1 w-full rounded-full bg-[#3a3833]" />
        <div className="h-1 w-3/4 rounded-full bg-[#302e2a]" />
        <div className="h-1 w-4/5 rounded-full bg-[#302e2a]" />
      </div>
      <div className="flex-1 rounded-[4px] bg-[#201f1d] p-1.5 flex flex-col justify-between border border-[#2f2d29]">
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-6 rounded-full bg-[#3d3a35]" />
          <span className="h-2 w-4 rounded-full" style={{ backgroundColor: accent }} />
        </div>
        <div className="space-y-1">
          <div className="h-1.5 w-4/5 rounded-full bg-[#2e2c28]" />
          <div className="h-1.5 w-3/5 rounded-full bg-[#2e2c28]" />
        </div>
        <div className="h-2.5 w-full rounded-[3px] border border-[#32302c] bg-[#181715]" />
      </div>
    </div>
  );

  if (mode === "light") return lightWindow;
  if (mode === "dark") return darkWindow;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[7px]">
      <div className="absolute inset-0">{lightWindow}</div>
      <div
        className="absolute inset-0"
        style={{ clipPath: "polygon(58% 0, 100% 0, 100% 100%, 38% 100%)" }}
      >
        {darkWindow}
      </div>
    </div>
  );
}

export function Settings() {
  const qc = useQueryClient();
  const { mode, theme, setMode, setTheme } = useTheme();

  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [excelValidation, setExcelValidation] = useState<ExcelImportValidation | null>(null);
  const [pendingJson, setPendingJson] = useState<{ json: string; counts: string } | null>(null);

  const activeAccent =
    colorThemes.find((c) => c.value === theme)?.primary ?? "#1d4ed8";
  const isMac =
    typeof navigator !== "undefined" && navigator.userAgent.toLowerCase().includes("mac");

  function invalidateAllDataQueries() {
    qc.invalidateQueries({ queryKey: ["clients"] });
    qc.invalidateQueries({ queryKey: ["jobs"] });
    qc.invalidateQueries({ queryKey: ["candidates"] });
    qc.invalidateQueries({ queryKey: ["candidatesWithJob"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    qc.invalidateQueries({ queryKey: ["globalSearch"] });
  }

  async function exportJsonData() {
    setBusy("export-json");
    try {
      const json = await apiData.export();
      const path = await saveDialog({
        title: "Export JSON backup",
        defaultPath: `recdesk-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return;
      await writeTextFile(path, json);
      toast.success("JSON backup exported");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function exportExcelData() {
    setBusy("export-excel");
    try {
      const json = await apiData.export();
      const envelope: ExportEnvelope = JSON.parse(json);
      const { generateExcelWorkbook } = await import("../lib/excelExport");
      const excelBytes = generateExcelWorkbook(envelope);

      const path = await saveDialog({
        title: "Export Excel workbook",
        defaultPath: `recdesk-export-${new Date().toISOString().slice(0, 10)}.xlsx`,
        filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }],
      });
      if (!path) return;
      await writeFile(path, excelBytes);
      toast.success("Excel workbook exported");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function downloadExcelTemplate() {
    setBusy("template");
    try {
      const { generateSampleExcelTemplate } = await import("../lib/excelExport");
      const templateBytes = generateSampleExcelTemplate();
      const path = await saveDialog({
        title: "Save sample Excel template",
        defaultPath: `recdesk-sample-template.xlsx`,
        filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }],
      });
      if (!path) return;
      await writeFile(path, templateBytes);
      toast.success("Sample Excel template saved");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleImportClick() {
    setBusy("import");
    try {
      const path = await openDialog({
        title: "Import data (JSON or Excel)",
        multiple: false,
        filters: [
          { name: "Supported Data Files", extensions: ["json", "xlsx", "xls"] },
          { name: "Excel Workbook", extensions: ["xlsx", "xls"] },
          { name: "JSON Backup", extensions: ["json"] },
        ],
      });
      if (!path || typeof path !== "string") return;

      const lower = path.toLowerCase();
      if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
        const bytes = await readFile(path);
        const [existingClients, existingJobs] = await Promise.all([
          apiClients.list().catch(() => []),
          apiJobs.list().catch(() => []),
        ]);
        const { parseExcelImport } = await import("../lib/excelImport");
        const validation = parseExcelImport(bytes, existingClients, existingJobs);
        setExcelValidation(validation);
      } else {
        const json = await readTextFile(path);
        let counts = "unknown number of records";
        try {
          const parsed = JSON.parse(json) as {
            clients?: unknown[];
            jobs?: unknown[];
            candidates?: unknown[];
          };
          counts = `${parsed.clients?.length ?? 0} clients, ${parsed.jobs?.length ?? 0} jobs, ${parsed.candidates?.length ?? 0} candidates`;
        } catch {
          // backend validates the file; dialog still warns before importing
        }
        setPendingJson({ json, counts });
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function confirmExcelImport() {
    if (!excelValidation) return;
    setBusy("confirming-excel");
    try {
      const json = JSON.stringify(excelValidation.envelope);
      const summary = await apiData.import(json, replace);
      invalidateAllDataQueries();
      setExcelValidation(null);
      toast.success(
        `Imported ${summary.clients} clients, ${summary.jobs} jobs, ${summary.candidates} candidates from Excel`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function confirmJsonImport() {
    if (!pendingJson) return;
    setBusy("confirming-json");
    try {
      const summary = await apiData.import(pendingJson.json, replace);
      invalidateAllDataQueries();
      setPendingJson(null);
      toast.success(
        `Imported ${summary.clients} clients, ${summary.jobs} jobs, ${summary.candidates} candidates`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="px-6 pt-3 pb-8">
      <PageHeader
        title="Settings"
        subtitle="Workspace appearance, local backups, and shortcuts."
        actions={
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex items-center gap-2 rounded-full border border-border/80 bg-surface px-3 py-1.5 text-xs text-fg-muted shadow-raise cursor-help transition-colors hover:bg-surface-hover">
                <Info className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="font-medium text-fg">
                  RecDesk <span className="font-normal text-fg-subtle">v0.1.6</span>
                </span>
                <span className="text-border-strong">•</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-fg-subtle">
                  <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  100% Offline
                </span>
              </div>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="end" className="max-w-xs text-xs">
              Local-first recruiting workspace built with Tauri, Rust, SQLite, and React. All records stay locally on your device.
            </TooltipContent>
          </Tooltip>
        }
      />

      {/* Top Row: Appearance & Data/Backups aligned top-to-top and bottom-to-bottom */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 items-stretch">
        {/* Left Column: Appearance */}
        <div className="flex flex-col">
          <h2 className="mb-2.5 px-1 text-[13px] font-semibold text-fg">
            Appearance
          </h2>
          <section className="flex flex-1 flex-col rounded-2xl border border-border/80 bg-surface shadow-raise divide-y divide-border/60 overflow-hidden">
            {/* Theme Visual Selector — Centered */}
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="space-y-0.5">
                <p className="text-[14.5px] font-semibold text-fg">Theme</p>
                <p className="text-[12.5px] text-fg-subtle">
                  Choose light, dark, or match your system appearance
                </p>
              </div>

              <div className="grid grid-cols-3 gap-5 w-full max-w-[440px] mx-auto">
                {themeModeCards.map((opt) => {
                  const selected = mode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setMode(opt.value)}
                      className="group flex flex-col items-center gap-2.5 cursor-pointer focus:outline-none"
                    >
                      <div
                        className={cn(
                          "h-[84px] w-full rounded-xl p-1.5 transition-all duration-150 bg-surface-hover/70",
                          selected
                            ? "ring-2 ring-primary ring-offset-2 ring-offset-surface shadow-raise"
                            : "border border-border/80 group-hover:border-border-strong",
                        )}
                      >
                        <ThemeThumbnail mode={opt.value} accent={activeAccent} />
                      </div>
                      <span className="flex items-center gap-1.5 text-[13px] font-medium text-fg">
                        <span
                          className={cn(
                            "flex h-4 w-4 items-center justify-center rounded-full border transition-colors",
                            selected
                              ? "border-primary bg-primary"
                              : "border-border-strong bg-surface",
                          )}
                        >
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-primary-fg" />}
                        </span>
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent Palette — Centered */}
            <div className="flex flex-col items-center justify-center gap-3.5 px-6 py-6 text-center">
              <div className="space-y-0.5">
                <p className="text-[14.5px] font-semibold text-fg">Accent palette</p>
                <p className="text-[12.5px] text-fg-subtle">
                  Subtle accent color for buttons, indicators, and focus states
                </p>
              </div>
              <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-surface-hover/75 p-1.5">
                {colorThemes.map((opt) => {
                  const selected = theme === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTheme(opt.value)}
                      className={cn(
                        "flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-[12.5px] font-medium transition-all duration-150",
                        selected
                          ? "bg-surface text-fg shadow-raise"
                          : "text-fg-muted hover:text-fg",
                      )}
                    >
                      <span
                        className="h-3 w-3 rounded-full shrink-0 ring-1 ring-black/10"
                        style={{ backgroundColor: opt.primary }}
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Data & Backups */}
        <div className="flex flex-col">
          <h2 className="mb-2.5 px-1 text-[13px] font-semibold text-fg">
            Data &amp; backups
          </h2>
          <section className="flex flex-1 flex-col rounded-2xl border border-border/80 bg-surface shadow-raise divide-y divide-border/60 overflow-hidden">
            <div className="flex flex-1 items-center justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-fg">Export JSON snapshot</p>
                <p className="text-[12px] text-fg-subtle">
                  Full local backup of clients, jobs, and candidates for migration
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0"
                onClick={exportJsonData}
                disabled={busy !== null}
              >
                <DownloadSimple className="h-3.5 w-3.5" />
                {busy === "export-json" ? "Exporting…" : "Export JSON"}
              </Button>
            </div>

            <div className="flex flex-1 items-center justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-fg">Export Excel workbook</p>
                <p className="text-[12px] text-fg-subtle">
                  Multi-sheet .xlsx tables ready for reporting and sharing
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0"
                onClick={exportExcelData}
                disabled={busy !== null}
              >
                <FileXls className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {busy === "export-excel" ? "Exporting…" : "Export Excel"}
              </Button>
            </div>

            <div className="flex flex-1 items-center justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-fg">Import data file</p>
                <p className="text-[12px] text-fg-subtle">
                  Load records from a .json backup or .xlsx spreadsheet
                </p>
              </div>
              <Button
                size="sm"
                variant="primary"
                className="shrink-0"
                onClick={handleImportClick}
                disabled={busy !== null}
              >
                <UploadSimple className="h-3.5 w-3.5" />
                {busy === "import" ? "Reading…" : "Import File"}
              </Button>
            </div>

            <div className="flex flex-1 items-center justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-fg">Sample Excel template</p>
                <p className="text-[12px] text-fg-subtle">
                  Pre-formatted spreadsheet structure for bulk candidate imports
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0"
                onClick={downloadExcelTemplate}
                disabled={busy !== null}
              >
                {busy === "template" ? "Generating…" : "Download"}
              </Button>
            </div>

            <div className="flex flex-1 items-center justify-between gap-4 px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-fg">
                  Replace existing records on import
                </p>
                <p className="text-[12px] text-fg-subtle">
                  Erase existing database records prior to importing a new file
                </p>
              </div>
              <Switch checked={replace} onCheckedChange={setReplace} />
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Row: Keyboard Shortcuts full-width aligned card */}
      <div className="mt-6">
        <h2 className="mb-2.5 px-1 text-[13px] font-semibold text-fg">
          Keyboard shortcuts
        </h2>
        <section className="rounded-2xl border border-border/80 bg-surface shadow-raise grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border/60 overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-3.5">
            <div className="min-w-0">
              <p className="text-[13.5px] font-medium text-fg">Global search</p>
              <p className="text-[12px] text-fg-subtle">
                Jump directly to any client, job requisition, or candidate
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <kbd className="flex h-6 min-w-[26px] items-center justify-center rounded-md border border-border bg-surface px-1.5 font-mono text-[11px] font-medium text-fg shadow-2xs">
                {isMac ? "⌘" : "Ctrl"}
              </kbd>
              <kbd className="flex h-6 min-w-[26px] items-center justify-center rounded-md border border-border bg-surface px-1.5 font-mono text-[11px] font-medium text-fg shadow-2xs">
                K
              </kbd>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 px-5 py-3.5">
            <div className="min-w-0">
              <p className="text-[13.5px] font-medium text-fg">New job requisition</p>
              <p className="text-[12px] text-fg-subtle">
                Open the create job dialog from anywhere in the workspace
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <kbd className="flex h-6 min-w-[26px] items-center justify-center rounded-md border border-border bg-surface px-1.5 font-mono text-[11px] font-medium text-fg shadow-2xs">
                {isMac ? "⌘" : "Ctrl"}
              </kbd>
              <kbd className="flex h-6 min-w-[26px] items-center justify-center rounded-md border border-border bg-surface px-1.5 font-mono text-[11px] font-medium text-fg shadow-2xs">
                N
              </kbd>
            </div>
          </div>
        </section>
      </div>

      {excelValidation && (
        <ExcelImportPreviewDialog
          validation={excelValidation}
          replace={replace}
          onConfirm={confirmExcelImport}
          onClose={() => setExcelValidation(null)}
          isImporting={busy === "confirming-excel"}
        />
      )}

      {pendingJson && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setPendingJson(null)}
          title="Import JSON backup?"
          description={
            replace
              ? `This file contains ${pendingJson.counts}. Replace is ON: all existing clients, jobs, and candidates will be erased first.`
              : `This file contains ${pendingJson.counts}. Existing records will be kept and merged.`
          }
          confirmLabel="Import"
          destructive={replace}
          loading={busy === "confirming-json"}
          onConfirm={confirmJsonImport}
        />
      )}
    </div>
  );
}
