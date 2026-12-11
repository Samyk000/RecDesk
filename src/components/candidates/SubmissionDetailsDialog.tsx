import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretUp,
  Check,
  CircleNotch,
  Copy,
  FloppyDisk,
  IdentificationCard,
  PencilSimple,
  Plus,
  Sparkle,
  Trash,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { useCandidate, useJob, useUpdateCandidate } from "../../hooks/useQueries";
import { useDebounce } from "../../hooks/useDebounce";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { Spinner } from "../common/Spinner";
import { errorMessage, escapeHtml } from "../../lib/utils";
import {
  toCandidateInput,
  isLegalNameRow,
  isEmailRow,
  isPhoneRow,
  isLocationRow,
  isLinkedinRow,
  isCurrentTitleRow,
  isCurrentCompanyRow,
} from "../../lib/candidateUtils";
import type { Candidate, CandidateInput, Job } from "../../types";

interface Props {
  candidateId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface SubmissionRowItem {
  id: string;
  key: string;
  label: string;
  value: string;
  type?: "text" | "textarea";
}

interface TemplateFieldConfig {
  key: string;
  label: string;
  defaultVal: string;
  type?: "text" | "textarea";
  placeholder?: string;
  options?: string[];
}

interface DefaultFieldDef extends TemplateFieldConfig {
  fromCandidate?: (c: Candidate, job?: Job | null) => string | null | undefined;
}

const TEMPLATE_STORAGE_KEY = "recdesk_candidate_details_template_v1";

const DEFAULT_SUBMISSION_FIELDS: DefaultFieldDef[] = [
  {
    key: "legal_name",
    label: "Candidate Legal Name:",
    defaultVal: "",
    fromCandidate: (c) => c.name,
  },
  {
    key: "reverify_legal_name",
    label: "REVERIFY LEGAL NAME:",
    defaultVal: "",
    placeholder: "Re-enter legal name to verify",
    fromCandidate: (c) => c.name,
  },
  {
    key: "phone",
    label: "Phone:",
    defaultVal: "",
    fromCandidate: (c) => c.phone,
  },
  {
    key: "email",
    label: "Email:",
    defaultVal: "",
    fromCandidate: (c) => c.email,
  },
  {
    key: "linkedin",
    label: "Link to LinkedIn Profile:",
    defaultVal: "",
    fromCandidate: (c) => c.linkedin_url,
  },
  {
    key: "linkedin_creation_date",
    label: "LinkedIn Profile Creation Date:",
    defaultVal: "",
    placeholder: "e.g. Jan 2018",
  },
  {
    key: "us_work_authorized",
    label: "Is the candidate legally authorized to work in the US:",
    defaultVal: "Yes - USC",
    options: [
      "Yes - USC",
      "Yes - Green Card",
      "Yes - EAD",
      "Yes - H1B",
      "Yes - TN",
      "Yes - OPT",
      "No",
    ],
  },
  {
    key: "requires_sponsorship",
    label: "Does the candidate require sponsorship now or in the future to work in the US:",
    defaultVal: "No",
    options: ["No", "Yes"],
  },
  {
    key: "ssn",
    label: "SSN:",
    defaultVal: "",
    placeholder: "Enter SSN",
  },
  {
    key: "dob",
    label: "DOB:",
    defaultVal: "",
    placeholder: "e.g. MM/DD or MM/DD/YYYY",
  },
  {
    key: "pay_rate",
    label: "Pay Rate:",
    defaultVal: "",
    placeholder: "$50.00/Hour (W2)",
  },
  {
    key: "loaded_rate",
    label: "Loaded rate:",
    defaultVal: "",
    placeholder: "57.50",
    fromCandidate: (_c, job) => job?.pay_rate,
  },
  {
    key: "job_search_activity",
    label: "Current Job Search Activity:",
    defaultVal: "Actively Looking",
    options: ["Actively Looking", "Passively Looking", "Open to Offers", "Not Looking"],
  },
  {
    key: "location",
    label: "Location:",
    defaultVal: "",
    fromCandidate: (c) => c.location,
  },
  {
    key: "communication_skills",
    label: "Communication Skills:",
    defaultVal: "Excellent",
    options: ["Excellent", "Very Good", "Good", "Fair"],
  },
  {
    key: "availability_start",
    label: "Availability to start:",
    defaultVal: "Immediate",
    options: ["Immediate", "Within 1 week", "Within 2 weeks", "30 days notice"],
  },
  {
    key: "availability_interview",
    label: "Availability for a phone interview:",
    defaultVal: "24 hours notice",
    options: ["24 hours notice", "Same day", "48 hours notice", "Flexible"],
  },
];

const DEFAULT_FIELD_MAP = new Map<string, DefaultFieldDef>(
  DEFAULT_SUBMISSION_FIELDS.map((f) => [f.key, f]),
);

function getActiveTemplate(): DefaultFieldDef[] {
  try {
    const raw = localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (!raw) return DEFAULT_SUBMISSION_FIELDS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_SUBMISSION_FIELDS;
    }
    const resolved: DefaultFieldDef[] = [];
    for (const item of parsed) {
      if (!item || typeof item.key !== "string" || typeof item.label !== "string") continue;
      const base = DEFAULT_FIELD_MAP.get(item.key);
      resolved.push({
        key: item.key,
        label: item.label,
        defaultVal: typeof item.defaultVal === "string" ? item.defaultVal : (base?.defaultVal ?? ""),
        type: item.type === "textarea" ? "textarea" : "text",
        placeholder: typeof item.placeholder === "string" ? item.placeholder : base?.placeholder,
        options: Array.isArray(item.options) ? item.options : base?.options,
        fromCandidate: base?.fromCandidate,
      });
    }
    return resolved.length > 0 ? resolved : DEFAULT_SUBMISSION_FIELDS;
  } catch {
    return DEFAULT_SUBMISSION_FIELDS;
  }
}

function saveActiveTemplate(rows: SubmissionRowItem[]): void {
  try {
    const template: TemplateFieldConfig[] = rows.map((r) => {
      const base = DEFAULT_FIELD_MAP.get(r.key);
      return {
        key: r.key,
        label: r.label,
        defaultVal: base?.defaultVal ?? "",
        type: r.type === "textarea" ? "textarea" : "text",
        placeholder: base?.placeholder,
        options: base?.options,
      };
    });
    localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(template));
  } catch {
    // ignore storage quota errors
  }
}

function clearSavedTemplate(): void {
  try {
    localStorage.removeItem(TEMPLATE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function SubmissionDetailsDialog({ candidateId, open, onOpenChange }: Props) {
  const { data: candidate, isLoading } = useCandidate(open ? candidateId : undefined);
  const { data: job } = useJob(open && candidate?.job_id ? candidate.job_id : undefined);

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-full max-w-[700px] overflow-hidden p-0 flex flex-col">
        {isLoading || !candidate ? (
          <div className="flex h-64 items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <SubmissionDetailsBody key={candidate.id} candidate={candidate} job={job ?? null} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function isSkillsOrTechnologiesRow(key: string, label: string): boolean {
  const normKey = key.toLowerCase();
  const normLabel = label.trim().toLowerCase();
  if (normKey === "communication_skills" || normLabel.startsWith("communication skills")) {
    return false;
  }
  return (
    normKey === "skills" ||
    normKey === "technologies" ||
    normKey === "skills_technologies" ||
    normLabel === "skills" ||
    normLabel === "technologies" ||
    normLabel === "skills & technologies" ||
    normLabel === "skills and technologies"
  );
}

function formatLabelWithColon(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return "";
  return /[:=?]$/.test(trimmed) ? trimmed : `${trimmed}:`;
}

function parseSubmissionRows(candidate: Candidate, job?: Job | null): SubmissionRowItem[] {
  const savedByKey = new Map<string, { id?: string; value: string }>();
  const savedByLabel = new Map<string, { id?: string; value: string }>();

  if (candidate.submission_details) {
    try {
      const parsed = JSON.parse(candidate.submission_details);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item) continue;
          const key = (item.key || "").trim();
          const label = (item.label || "").trim();
          if (isSkillsOrTechnologiesRow(key, label)) continue;
          const value = typeof item.value === "string" ? item.value : "";
          if (key) savedByKey.set(key, { id: item.id, value });
          if (label) savedByLabel.set(label.toLowerCase(), { id: item.id, value });
        }
      } else if (typeof parsed === "object" && parsed !== null) {
        for (const [k, v] of Object.entries(parsed)) {
          if (isSkillsOrTechnologiesRow(k, "")) continue;
          if (typeof v === "string") {
            savedByKey.set(k, { value: v });
          }
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  const template = getActiveTemplate();
  return template.map((field, idx) => {
    const saved =
      savedByKey.get(field.key) ?? savedByLabel.get(field.label.trim().toLowerCase());
    const candVal = field.fromCandidate ? field.fromCandidate(candidate, job) : null;

    let val: string;
    if (saved) {
      val = saved.value.trim() ? saved.value : (candVal || saved.value);
    } else {
      val = candVal || field.defaultVal;
    }

    return {
      id: saved?.id || `field_${field.key}_${idx}`,
      key: field.key,
      label: field.label,
      value: val,
      type: field.type || (field.label.length > 70 ? "textarea" : "text"),
    };
  });
}

function SubmissionDetailsBody({
  candidate,
  job,
}: {
  candidate: Candidate;
  job: Job | null;
}) {
  const updateCandidate = useUpdateCandidate();
  const [rows, setRows] = useState<SubmissionRowItem[]>(() =>
    parseSubmissionRows(candidate, job),
  );
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [hasCopied, setHasCopied] = useState(false);
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const candidateRef = useRef(candidate);
  candidateRef.current = candidate;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const structureDirtyRef = useRef(false);
  const userEditedLoadedRateRef = useRef(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const debouncedRows = useDebounce(rows, 500);

  // Sync rows when switching candidates
  useEffect(() => {
    userEditedLoadedRateRef.current = false;
    structureDirtyRef.current = false;
    setRows(parseSubmissionRows(candidate, job));
    setDirty(false);
  }, [candidate.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prefill Loaded rate once the assigned job loads (if still empty and not edited)
  useEffect(() => {
    const jobPayRate = job?.pay_rate?.trim();
    if (!jobPayRate || userEditedLoadedRateRef.current) return;
    setRows((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        if (r.key === "loaded_rate" && !r.value.trim()) {
          changed = true;
          return { ...r, value: jobPayRate };
        }
        return r;
      });
      return changed ? next : prev;
    });
  }, [job?.id, job?.pay_rate]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const persistRows = useCallback(
    (rowsToPersist: SubmissionRowItem[], options?: { showToast?: boolean }) => {
      const cand = candidateRef.current;
      const prevRaw = cand.submission_details || "[]";
      const payloadRows = [...rowsToPersist];

      // Preserve existing skills row so CandidateSkillsSection and Pipeline stay intact
      if (cand.submission_details) {
        try {
          const parsed = JSON.parse(cand.submission_details);
          if (Array.isArray(parsed)) {
            const skillsRow = parsed.find((r: any) =>
              isSkillsOrTechnologiesRow(r.key || "", r.label || ""),
            );
            if (skillsRow) {
              payloadRows.push(skillsRow);
            }
          }
        } catch {
          // ignore
        }
      }

      const templateChanged = structureDirtyRef.current;
      if (templateChanged) {
        saveActiveTemplate(rowsToPersist);
        structureDirtyRef.current = false;
      }

      const nextRaw = JSON.stringify(payloadRows);
      if (prevRaw === nextRaw) {
        setDirty(false);
        if (templateChanged) {
          setSaveState("saved");
          if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
          savedTimerRef.current = setTimeout(() => setSaveState("idle"), 1800);
          if (options?.showToast) {
            toast.success("Template updated for all candidates");
          }
        }
        return;
      }

      const fieldPatch: Partial<CandidateInput> = {
        submission_details: nextRaw,
      };

      for (const row of rowsToPersist) {
        const key = row.key || "";
        const label = row.label || "";
        const val = (row.value || "").trim();

        if (isLegalNameRow(key, label)) {
          if (val && val !== (cand.name || "")) {
            fieldPatch.name = val;
          }
        } else if (isEmailRow(key, label)) {
          if (val !== (cand.email || "")) {
            fieldPatch.email = val || null;
          }
        } else if (isPhoneRow(key, label)) {
          if (val !== (cand.phone || "")) {
            fieldPatch.phone = val || null;
          }
        } else if (isLocationRow(key, label)) {
          if (val !== (cand.location || "")) {
            fieldPatch.location = val || null;
          }
        } else if (isLinkedinRow(key, label)) {
          if (val !== (cand.linkedin_url || "")) {
            fieldPatch.linkedin_url = val || null;
          }
        } else if (isCurrentTitleRow(key, label)) {
          if (val !== (cand.current_title || "")) {
            fieldPatch.current_title = val || null;
          }
        } else if (isCurrentCompanyRow(key, label)) {
          if (val !== (cand.current_company || "")) {
            fieldPatch.current_company = val || null;
          }
        }
      }

      setDirty(false);
      setSaveState("saving");
      updateCandidate.mutate(
        {
          id: cand.id,
          input: toCandidateInput(cand, fieldPatch),
        },
        {
          onSuccess: () => {
            setSaveState("saved");
            if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
            savedTimerRef.current = setTimeout(() => setSaveState("idle"), 1800);
            if (options?.showToast) {
              toast.success(
                templateChanged
                  ? "Saved & updated template for all candidates"
                  : "Candidate details saved",
              );
            }
          },
          onError: (err) => {
            setSaveState("idle");
            toast.error(errorMessage(err));
          },
        },
      );
    },
    [updateCandidate],
  );

  // Autosave on debounced changes
  useEffect(() => {
    if (!dirty) return;
    persistRows(debouncedRows);
  }, [debouncedRows, dirty, persistRows]);

  // Flush any un-debounced edits if the dialog closes right after typing/clicking
  useEffect(() => {
    return () => {
      if (dirtyRef.current || structureDirtyRef.current) {
        persistRows(rowsRef.current);
      }
    };
  }, [persistRows]);

  const updateRows = (
    fn: (prev: SubmissionRowItem[]) => SubmissionRowItem[],
    structural = false,
  ) => {
    if (structural) {
      structureDirtyRef.current = true;
    }
    setDirty(true);
    setRows(fn);
  };

  const handleValueChange = (id: string, key: string, value: string) => {
    if (key === "loaded_rate") {
      userEditedLoadedRateRef.current = true;
    }
    updateRows((prev) => prev.map((r) => (r.id === id ? { ...r, value } : r)));
  };

  const handleLabelChange = (id: string, label: string) => {
    updateRows(
      (prev) => prev.map((r) => (r.id === id ? { ...r, label } : r)),
      true,
    );
  };

  const handleAddRow = () => {
    const stamp = Date.now();
    const newId = `custom_${stamp}`;
    const newRow: SubmissionRowItem = {
      id: newId,
      key: `custom_${stamp}`,
      label: "New Field:",
      value: "",
      type: "text",
    };
    updateRows((prev) => [...prev, newRow], true);
    setEditingLabelId(newId);
  };

  const handleDeleteRow = (id: string) => {
    updateRows((prev) => prev.filter((r) => r.id !== id), true);
  };

  const handleMoveRow = (index: number, direction: "up" | "down") => {
    if (
      (direction === "up" && index === 0) ||
      (direction === "down" && index === rows.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    updateRows((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    }, true);
  };

  const handleConfirmReset = () => {
    setConfirmResetOpen(false);
    clearSavedTemplate();
    userEditedLoadedRateRef.current = false;
    structureDirtyRef.current = true;
    const defaults: SubmissionRowItem[] = DEFAULT_SUBMISSION_FIELDS.map((field, idx) => ({
      id: `field_${field.key}_${idx}`,
      key: field.key,
      label: field.label,
      value: field.fromCandidate
        ? field.fromCandidate(candidate, job) || field.defaultVal
        : field.defaultVal,
      type: field.type || (field.label.length > 70 ? "textarea" : "text"),
    }));
    setRows(defaults);
    setDirty(true);
    persistRows(defaults, { showToast: true });
  };

  const handleSaveClick = () => {
    persistRows(rowsRef.current, { showToast: true });
  };

  // Copy in clean non-table Label: Value format (both plain text and HTML)
  const handleCopyDetails = async () => {
    const lines = rows.map((r) => {
      const lbl = formatLabelWithColon(r.label);
      const val = (r.value || "").trim();
      return { lbl, val };
    });

    const plainText = lines
      .map(({ lbl, val }) => (val ? `${lbl} ${val}` : lbl))
      .join("\n");

    const htmlLines = lines
      .map(({ lbl, val }) => {
        const safeLbl = escapeHtml(lbl);
        const safeVal = val ? escapeHtml(val).replace(/\n/g, "<br/>") : "";
        return `<div><strong>${safeLbl}</strong>${safeVal ? ` ${safeVal}` : ""}</div>`;
      })
      .join("\n");

    const fullHtml = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 13px; color: #111827; line-height: 1.55;">\n${htmlLines}\n</div>`;

    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const htmlBlob = new Blob([fullHtml], { type: "text/html" });
        const textBlob = new Blob([plainText], { type: "text/plain" });
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": htmlBlob,
            "text/plain": textBlob,
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(plainText);
      }
      setHasCopied(true);
      toast.success("Candidate details copied to clipboard!");
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setHasCopied(false), 2000);
    } catch {
      toast.error("Failed to copy candidate details");
    }
  };

  const templateMetaMap = new Map(getActiveTemplate().map((f) => [f.key, f]));

  return (
    <>
      {/* Header bar — no candidate name shown */}
      <div className="flex items-center justify-between gap-3 border-b border-border bg-surface px-5 py-3 pr-11">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <IdentificationCard className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <DialogTitle className="text-[13.5px] font-semibold text-fg truncate">
              Candidate Details
            </DialogTitle>
            <p className="text-[11px] text-fg-subtle">
              Row additions &amp; deletions apply across all candidates when saved
            </p>
          </div>
        </div>

        {/* Action Controls: Autosave Badge + Save + Copy */}
        <div className="flex items-center gap-2 shrink-0">
          {saveState === "saving" && (
            <span className="flex items-center gap-1 text-[11px] text-fg-subtle">
              <CircleNotch className="h-3 w-3 animate-spin text-primary" />
              Saving…
            </span>
          )}
          {saveState === "saved" && (
            <span className="flex items-center gap-1 text-[11px] text-emerald-500 font-medium">
              <Check className="h-3 w-3" />
              Saved
            </span>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleSaveClick}
            className="h-7 gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
          >
            <FloppyDisk className="h-3.5 w-3.5" />
            Save
          </Button>

          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={handleCopyDetails}
            className="h-7 gap-1.5 px-3 text-xs shadow-sm font-medium cursor-pointer"
          >
            {hasCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {hasCopied ? "Copied!" : "Copy Details"}
          </Button>
        </div>
      </div>

      {/* Candidate Details Rows */}
      <div className="flex-1 overflow-y-auto p-3.5 bg-bg scrollbar-thin">
        <div className="rounded-lg border border-border bg-surface shadow-xs overflow-hidden">
          <div className="bg-surface-hover/60 px-3.5 py-1.5 border-b border-border text-[12px] font-semibold text-fg flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Sparkle className="h-3.5 w-3.5 text-primary" />
              <span>Candidate Details:</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="flex items-center gap-1 text-[10.5px] text-fg-subtle hover:text-fg transition-colors cursor-pointer"
                title="Reset rows to default Candidate Details template"
              >
                <ArrowCounterClockwise className="h-3 w-3" />
                <span>Reset Template</span>
              </button>
              <span className="text-border text-xs">|</span>
              <span className="text-[10.5px] text-fg-subtle">{rows.length} fields</span>
            </div>
          </div>

          <div className="divide-y divide-border">
            {rows.map((r, idx) => {
              const val = r.value || "";
              const fieldMeta =
                DEFAULT_FIELD_MAP.get(r.key) ?? templateMetaMap.get(r.key);
              const options = fieldMeta?.options;
              const placeholder = fieldMeta?.placeholder || "Enter details…";
              const isTextarea = r.type === "textarea" || val.includes("\n");
              const isEditingLabel = editingLabelId === r.id;

              return (
                <div
                  key={r.id}
                  className={`group relative flex items-center transition-colors hover:bg-surface-hover/30 ${
                    idx % 2 === 1 ? "bg-surface-hover/10" : ""
                  }`}
                >
                  {/* Left Column: Label (42% width) - Editable on click */}
                  <div className="w-[42%] shrink-0 p-2 sm:p-2.5 border-r border-border self-stretch flex items-center justify-between gap-1">
                    {isEditingLabel ? (
                      <div className="flex flex-1 items-center gap-1">
                        <textarea
                          rows={2}
                          value={r.label}
                          onChange={(e) => handleLabelChange(r.id, e.target.value)}
                          onBlur={() => setEditingLabelId(null)}
                          autoFocus
                          placeholder="Field label…"
                          className="w-full rounded border border-primary bg-surface px-1.5 py-0.5 text-[11px] font-medium text-fg outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingLabelId(null)}
                          className="rounded p-0.5 text-primary hover:bg-primary/10 cursor-pointer"
                          title="Done editing label"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        onClick={() => setEditingLabelId(r.id)}
                        className="group/lbl flex flex-1 items-center justify-between gap-1 cursor-pointer select-none rounded px-1 py-0.5 -mx-1 hover:bg-surface-hover/60"
                        title="Click to edit field label"
                      >
                        <p className="text-[11.5px] font-medium text-fg whitespace-pre-line leading-snug">
                          {r.label}
                        </p>
                        <PencilSimple className="h-2.5 w-2.5 text-fg-subtle/0 group-hover/lbl:text-fg-subtle shrink-0 transition-opacity" />
                      </div>
                    )}
                  </div>

                  {/* Right Column: Input / Presets (58% width) */}
                  <div className="w-[58%] min-w-0 p-1.5 sm:p-2 relative flex items-center gap-1.5">
                    <div className="flex-1 min-w-0 flex items-center gap-1">
                      {isTextarea ? (
                        <textarea
                          rows={2}
                          value={val}
                          onChange={(e) => handleValueChange(r.id, r.key, e.target.value)}
                          placeholder={placeholder}
                          className="w-full min-h-[32px] resize-y rounded-md border border-border bg-surface px-2 py-1 text-[11.5px] leading-relaxed text-fg placeholder:text-fg-subtle outline-none transition-colors hover:border-border-strong focus:border-primary focus:ring-2 focus:ring-primary/20"
                        />
                      ) : (
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => handleValueChange(r.id, r.key, e.target.value)}
                          placeholder={placeholder}
                          className="h-7.5 w-full min-w-0 rounded-md border border-border bg-surface px-2 text-[11.5px] text-fg placeholder:text-fg-subtle outline-none transition-colors hover:border-border-strong focus:border-primary focus:ring-2 focus:ring-primary/20"
                        />
                      )}

                      {options && options.length > 0 && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="flex h-7.5 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-fg-subtle hover:border-border-strong hover:bg-surface-hover hover:text-fg transition-colors cursor-pointer"
                              title="Choose preset option"
                            >
                              <CaretDown className="h-3 w-3" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-[160px]">
                            {options.map((opt) => (
                              <DropdownMenuItem
                                key={opt}
                                onClick={() => handleValueChange(r.id, r.key, opt)}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span>{opt}</span>
                                {val.trim() === opt && (
                                  <Check className="h-3 w-3 text-primary shrink-0" />
                                )}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>

                    {/* Row Order & Delete Tools */}
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveRow(idx, "up")}
                        className="p-0.5 rounded text-fg-subtle hover:text-fg hover:bg-surface-hover disabled:opacity-30 cursor-pointer disabled:cursor-default"
                        title="Move row up"
                      >
                        <CaretUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === rows.length - 1}
                        onClick={() => handleMoveRow(idx, "down")}
                        className="p-0.5 rounded text-fg-subtle hover:text-fg hover:bg-surface-hover disabled:opacity-30 cursor-pointer disabled:cursor-default"
                        title="Move row down"
                      >
                        <CaretDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(r.id)}
                        className="p-0.5 rounded text-red-500/70 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title="Delete this row"
                      >
                        <Trash className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Row Button at bottom */}
          <div className="p-2.5 bg-surface-hover/30 border-t border-border flex items-center justify-between">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddRow}
              className="h-7.5 gap-1.5 text-xs font-medium text-primary hover:text-primary hover:bg-primary/10 border-primary/30 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add New Row / Field
            </Button>
            <span className="text-[10.5px] text-fg-subtle">
              Autosaves · Copy outputs clean Label: Value lines
            </span>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title="Reset Candidate Details Template?"
        description="This restores the default 17 Candidate Details fields across all candidates and resets empty/default values for this candidate."
        confirmLabel="Reset Template"
        onConfirm={handleConfirmReset}
      />
    </>
  );
}
