import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { GlobalSearch } from "../common/GlobalSearch";
import { JobFormDialog } from "../jobs/JobFormDialog";
import { TooltipProvider } from "../ui/tooltip";
import { ErrorBoundary } from "../common/ErrorBoundary";
import { apiJobs } from "../../lib/api";
import { cn, titleCase } from "../../lib/utils";
import type { JobDivaSyncProgressEvent, JobDivaSyncResult } from "../../types";

import { useCandidateDrawer } from "../../store/candidateDrawer";
import { DetailDrawer } from "../common/DetailDrawer";
import { CandidateDetailPanel } from "../candidates/CandidateDetailPanel";

export function AppLayout() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [jobFormOpen, setJobFormOpen] = useState(false);
  const { candidateId: drawerCandidateId, closeCandidateDrawer } = useCandidateDrawer();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const syncToastIdRef = useRef<string | number | null>(null);
  const isDashboard = location.pathname === "/";

  // Live feedback & query invalidation when Chrome extension syncs from JobDiva
  useEffect(() => {
    const unlistenProgress = listen<JobDivaSyncProgressEvent>(
      "jobdiva-sync-progress",
      (evt) => {
        const { stage, message } = evt.payload;
        if (stage === "done" || stage === "error") return;
        if (syncToastIdRef.current) {
          toast.loading(message, { id: syncToastIdRef.current });
        } else {
          syncToastIdRef.current = toast.loading(message);
        }
      },
    );

    const unlistenSynced = listen<JobDivaSyncResult>("jobdiva-synced", (evt) => {
      const res = evt.payload;
      qc.invalidateQueries({ queryKey: ["jobs"] });
      qc.invalidateQueries({ queryKey: ["job", res.job.id] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["globalSearch"] });

      const verb =
        res.action === "created"
          ? "Imported"
          : res.action === "unchanged"
            ? "Up to date"
            : "Updated status";
      const label = `${verb} #${res.job.job_id} — ${res.job.title} (${titleCase(res.job.status)})`;
      const toastId = syncToastIdRef.current ?? undefined;
      syncToastIdRef.current = null;

      toast.success(label, {
        id: toastId,
        duration: 6000,
        action: {
          label: "Open Job",
          onClick: () => navigate(`/jobs/${res.job.id}`),
        },
      });

      if (res.warnings?.length) {
        toast.warning(res.warnings[0]);
      }
    });

    return () => {
      unlistenProgress.then((fn) => fn());
      unlistenSynced.then((fn) => fn());
    };
  }, [qc, navigate]);

  // Automatically close candidate drawer on page navigation
  useEffect(() => {
    closeCandidateDrawer();
  }, [location.pathname, closeCandidateDrawer]);

  useEffect(() => {
    apiJobs
      .getStaleHeldCount()
      .then((count) => {
        if (count > 0) {
          toast.info(
            `${count} inactive job${count > 1 ? "s were" : " was"} automatically moved to On Hold (14+ days untouched).`,
            {
              action: {
                label: "View Jobs",
                onClick: () => navigate("/jobs?status=on_hold"),
              },
              duration: 7000,
            }
          );
        }
      })
      .catch(() => {});
  }, [navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setJobFormOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-full overflow-hidden bg-bg">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header onSearch={() => setSearchOpen(true)} />
          <main
            className={cn(
              "min-h-0 flex-1",
              isDashboard ? "overflow-hidden" : "overflow-y-auto scrollbar-thin"
            )}
          >
            <div key={location.pathname} className="h-full animate-fade-in">
              <ErrorBoundary key={location.pathname} fallbackTitle="Error loading this page">
                <Outlet />
              </ErrorBoundary>
            </div>
          </main>
        </div>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      {jobFormOpen && <JobFormDialog open={jobFormOpen} onOpenChange={setJobFormOpen} />}
      {drawerCandidateId && (
        <DetailDrawer onClose={closeCandidateDrawer}>
          <CandidateDetailPanel
            candidateId={drawerCandidateId}
            onClose={closeCandidateDrawer}
          />
        </DetailDrawer>
      )}
    </TooltipProvider>
  );
}