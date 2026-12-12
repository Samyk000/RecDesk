import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Sparkle } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { Input, Textarea } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { apiJobDiva } from "../../lib/api";
import { CONTRACT_TYPES, JOB_STATUSES, WORK_MODELS } from "../../lib/constants";
import { errorMessage, titleCase } from "../../lib/utils";
import { useCreateJob, useClients, useJob, useUpdateJob } from "../../hooks/useQueries";
import { ClientForm } from "../clients/ClientForm";
import type { Client, JobInput } from "../../types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId?: string;
  defaultClientId?: string;
}

const NEW_CLIENT = "__new__";

export function JobFormDialog({ open, onOpenChange, jobId, defaultClientId }: Props) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const clientsQuery = useClients();
  const jobQuery = useJob(jobId);
  const createJob = useCreateJob();
  const updateJob = useUpdateJob();
  const isEdit = !!jobId;
  const job = jobQuery.data;
  const [clientId, setClientId] = useState(defaultClientId ?? job?.client_id ?? "");
  const [workModel, setWorkModel] = useState(job?.work_model ?? "");
  const [contractType, setContractType] = useState(job?.contract_type ?? "");
  const [status, setStatus] = useState(job?.status ?? "active");
  const [refinedJd, setRefinedJd] = useState<string | null>(job?.refined_jd ?? null);
  const [clientFormOpen, setClientFormOpen] = useState(false);

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [parsingDiva, setParsingDiva] = useState(false);

  // Reset form fields when dialog opens
  useEffect(() => {
    if (open) {
      setClientId(defaultClientId ?? job?.client_id ?? "");
      setWorkModel(job?.work_model ?? "");
      setContractType(job?.contract_type ?? "");
      setStatus(job?.status ?? "active");
      setRefinedJd(job?.refined_jd ?? null);
      setPasteOpen(false);
      setPasteText("");
      const set = (id: string, val: string | null | undefined) => {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (el) el.value = val ?? "";
      };
      set("job-form-title", job?.title);
      set("job-form-jobid", job?.job_id);
      set("job-form-location", job?.location);
      set("job-form-billrate", job?.bill_rate);
      set("job-form-payrate", job?.pay_rate);
      set("job-form-joburl", job?.job_url);
      set("job-form-notes", job?.notes);
    }
  }, [open, job, defaultClientId]);

  async function handleExtractJobDiva(saveDirectly: boolean) {
    if (!pasteText.trim()) {
      toast.error("Paste JobDiva page text or extension payload first");
      return;
    }
    setParsingDiva(true);
    try {
      if (saveDirectly) {
        const res = await apiJobDiva.importText(pasteText);
        qc.invalidateQueries({ queryKey: ["jobs"] });
        qc.invalidateQueries({ queryKey: ["clients"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
        qc.invalidateQueries({ queryKey: ["globalSearch"] });
        toast.success(
          `${res.action === "created" ? "Imported" : "Updated"} #${res.job.job_id}`,
        );
        onOpenChange(false);
        navigate(`/jobs/${res.job.id}`);
        return;
      }

      const preview = await apiJobDiva.extractPreview(pasteText);
      const set = (id: string, val: string | null | undefined) => {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (el) el.value = val ?? "";
      };
      if (preview.job_id) set("job-form-jobid", preview.job_id);
      if (preview.title) set("job-form-title", preview.title);
      if (preview.location) set("job-form-location", preview.location);
      if (preview.bill_rate) set("job-form-billrate", preview.bill_rate);
      if (preview.pay_rate) set("job-form-payrate", preview.pay_rate);
      if (preview.job_url) set("job-form-joburl", preview.job_url);
      if (preview.work_model) setWorkModel(preview.work_model);
      if (preview.contract_type) setContractType(preview.contract_type);
      if (preview.status) setStatus(preview.status);

      if (preview.client_name && clientsQuery.data) {
        const matched = clientsQuery.data.find(
          (c) => c.name.trim().toLowerCase() === preview.client_name!.trim().toLowerCase(),
        );
        if (matched) setClientId(matched.id);
      }
      setPasteOpen(false);
      toast.success("Filled job fields from JobDiva");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setParsingDiva(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const input: JobInput = {
      client_id: clientId || "",
      job_id: (fd.get("job_id") as string) || "",
      title: (fd.get("title") as string) || "",
      location: (fd.get("location") as string) || null,
      work_model: workModel || null,
      contract_type: contractType || null,
      bill_rate: (fd.get("bill_rate") as string) || null,
      pay_rate: (fd.get("pay_rate") as string) || null,
      job_url: ((fd.get("job_url") as string) || "").trim() || null,
      status: status || "active",
      notes: (fd.get("notes") as string) || null,
      refined_jd: refinedJd,
      boolean_strings: isEdit ? (job?.boolean_strings ?? []) : [],
      candidate_pitch: isEdit ? (job?.candidate_pitch ?? null) : null,
      screening_questions: isEdit ? (job?.screening_questions ?? []) : [],
      closed_at: isEdit ? (job?.closed_at ?? null) : null,
    };

    if (!input.client_id) {
      toast.error("Please select a client");
      return;
    }
    if (!input.title?.trim()) {
      toast.error("Job title is required");
      return;
    }

    try {
      if (isEdit) {
        await updateJob.mutateAsync({ id: jobId!, input });
        toast.success("Job updated");
      } else {
        const created = await createJob.mutateAsync(input);
        toast.success("Job created");
        onOpenChange(false);
        navigate(`/jobs/${created.id}`);
        return;
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit job" : "New job"}</DialogTitle>
          <DialogDescription>
            {isEdit ? "Update the details for this position." : "Create a new position to start recruiting."}
          </DialogDescription>
        </DialogHeader>

        <form id="job-form" onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {!isEdit && (
            <div className="rounded-xl border border-border/80 bg-bg/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-fg flex items-center gap-1.5">
                  <Sparkle className="h-3.5 w-3.5 text-primary" weight="duotone" />
                  Paste from JobDiva
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs text-primary"
                  onClick={() => setPasteOpen((prev) => !prev)}
                >
                  {pasteOpen ? "Hide" : "Open"}
                </Button>
              </div>
              {pasteOpen && (
                <div className="mt-2.5 space-y-2">
                  <Textarea
                    rows={3}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Paste copied JobDiva page text or Chrome extension clipboard JSON…"
                    className="text-xs"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 text-xs"
                      disabled={parsingDiva}
                      onClick={() => handleExtractJobDiva(false)}
                    >
                      {parsingDiva ? "Extracting…" : "Fill Form"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      className="h-7 text-xs"
                      disabled={parsingDiva}
                      onClick={() => handleExtractJobDiva(true)}
                    >
                      {parsingDiva ? "Syncing…" : "Import & Save"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="job-form-client">Client</Label>
              <Select
                value={clientId}
                onValueChange={(v) => {
                  if (v === NEW_CLIENT) {
                    setClientFormOpen(true);
                  } else {
                    setClientId(v);
                  }
                }}
              >
                <SelectTrigger id="job-form-client" className="w-full min-w-0">
                  <SelectValue placeholder="Select client…" />
                </SelectTrigger>
                <SelectContent>
                  {clientsQuery.data?.map((c) => (
                    <SelectItem key={c.id} value={c.id} title={c.name}>
                      <span className="truncate block">{c.name}</span>
                    </SelectItem>
                  ))}
                  <SelectItem value={NEW_CLIENT} className="text-primary">
                    <span className="flex items-center gap-1.5">
                      <Plus className="h-3.5 w-3.5" />
                      New client…
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="job-form-jobid">Job ID</Label>
              <Input id="job-form-jobid" name="job_id" placeholder="REQ-12345" defaultValue={job?.job_id} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="job-form-title">Job title</Label>
            <Input
              id="job-form-title"
              name="title"
              placeholder="e.g. Senior Java Developer"
              defaultValue={job?.title}
              required
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="job-form-location">Location</Label>
              <Input id="job-form-location" name="location" placeholder="Boston, MA" defaultValue={job?.location ?? ""} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label>Work model</Label>
              <Select value={workModel} onValueChange={setWorkModel}>
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="Any" />
                </SelectTrigger>
                <SelectContent>
                  {WORK_MODELS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label>Engagement</Label>
              <Select value={contractType} onValueChange={setContractType}>
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue placeholder="Any" />
                </SelectTrigger>
                <SelectContent>
                  {CONTRACT_TYPES.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="job-form-billrate">Bill rate</Label>
              <Input id="job-form-billrate" name="bill_rate" placeholder="e.g. $120/hr" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="job-form-payrate">Pay rate</Label>
              <Input id="job-form-payrate" name="pay_rate" placeholder="e.g. $90/hr" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JOB_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {titleCase(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="job-form-joburl">Job URL</Label>
              <Input
                id="job-form-joburl"
                name="job_url"
                placeholder="https://www1.jobdiva.com/..."
                defaultValue={job?.job_url ?? ""}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="job-form-notes">Notes</Label>
            <Textarea
              id="job-form-notes"
              name="notes"
              rows={3}
              placeholder="Anything important to remember about this role…"
              defaultValue={job?.notes ?? ""}
            />
          </div>
        </form>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="job-form" variant="primary" disabled={createJob.isPending || updateJob.isPending}>
            {isEdit ? "Save changes" : "Create job"}
          </Button>
        </DialogFooter>
      </DialogContent>

      <ClientForm
        open={clientFormOpen}
        onOpenChange={setClientFormOpen}
        onCreated={(c: Client) => setClientId(c.id)}
      />
    </Dialog>
  );
}