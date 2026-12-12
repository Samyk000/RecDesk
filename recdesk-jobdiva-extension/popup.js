const el = (id) => document.getElementById(id);

let hiringManager = "";
let activeBridge = { port: 47831, token: "" };
let bridgeConnected = false;
let existingJob = null;
let isSyncing = false;

function mapStatusToValue(raw) {
  const s = (raw || "").toLowerCase();
  if (s.includes("covered") || s.includes("focus")) return "";
  if (s.includes("hold")) return "on_hold";
  if (s.includes("close") || s.includes("fill") || s.includes("cancel")) return "closed";
  if (s.includes("open") || s.includes("active")) return "active";
  return "";
}

function mapWorkModelToValue(raw) {
  const s = (raw || "").toLowerCase();
  if (s.includes("hybrid")) return "Hybrid";
  if (s.includes("remote")) return "Remote";
  if (s.includes("onsite") || s.includes("on-site")) return "Onsite";
  return "";
}

function mapContractToValue(raw) {
  const s = (raw || "").toLowerCase();
  if (s.includes("right to hire") || s.includes("contract-to-hire") || s.includes("contract to hire")) {
    return "Contract-to-Hire";
  }
  if (s.includes("perm") || s.includes("direct") || s.includes("full")) return "Permanent";
  if (s.includes("contract") || s.includes("w2") || s.includes("c2c")) return "Contract";
  return "";
}

function showBanner(msg, kind) {
  const b = el("status-banner");
  b.textContent = msg;
  b.className = `status-banner show ${kind || ""}`;
}

function computeDiffs(recJob) {
  if (!recJob) return [];
  const diffs = [];
  const formStatus = el("f-status").value;
  if (formStatus && formStatus !== recJob.status) {
    diffs.push(`Status (${recJob.status} → ${formStatus})`);
  }
  const formUrl = el("f-joburl").value.trim();
  if (!(recJob.job_url || "").trim() && formUrl) {
    diffs.push("Attach Job URL");
  }
  return diffs;
}

function renderSyncState() {
  if (isSyncing) return;
  const bar = el("sync-bar");
  const badge = el("sync-badge");
  const detail = el("sync-detail");
  const btnPrimary = el("btn-primary");

  if (!bridgeConnected) {
    bar.className = "sync-bar new";
    badge.textContent = "Offline mode";
    detail.textContent = "Copy payload to paste in RecDesk";
    btnPrimary.textContent = "Copy for RecDesk";
    btnPrimary.disabled = false;
    return;
  }

  if (!existingJob) {
    bar.className = "sync-bar new";
    badge.textContent = "Not in RecDesk";
    detail.textContent = "Ready to import requisition fields";
    btnPrimary.textContent = "Import Job";
    btnPrimary.disabled = false;
    return;
  }

  const diffs = computeDiffs(existingJob);
  if (diffs.length > 0) {
    bar.className = "sync-bar diff";
    badge.textContent = "Update detected";
    detail.textContent = diffs.join(", ");
    btnPrimary.textContent = diffs.includes("Attach Job URL") && diffs.length === 1
      ? "Save Job URL"
      : "Update Status";
    btnPrimary.disabled = false;
  } else {
    bar.className = "sync-bar synced";
    badge.textContent = "Synced ✓";
    detail.textContent = `#${existingJob.job_id} (${existingJob.status}) · Manual edits protected`;
    btnPrimary.textContent = "Synced ✓";
    btnPrimary.disabled = true;
  }
}

async function checkBridgeHealth() {
  const stored = await chrome.storage.local.get({ bridgePort: 47831, bridgeToken: "" });
  activeBridge = { port: Number(stored.bridgePort) || 47831, token: stored.bridgeToken || "" };

  const dot = el("conn-dot");
  const txt = el("conn-text");

  if (!activeBridge.token) {
    dot.className = "dot warn";
    txt.textContent = "Set Bridge Token";
    bridgeConnected = false;
    renderSyncState();
    return;
  }

  try {
    const resp = await fetch(`http://127.0.0.1:${activeBridge.port}/health`, {
      headers: { "X-RecDesk-Token": activeBridge.token },
    });
    if (resp.status === 401) {
      dot.className = "dot err";
      txt.textContent = "Invalid Token";
      bridgeConnected = false;
      renderSyncState();
      return;
    }
    const data = await resp.json();
    if (resp.ok && data.ok) {
      dot.className = "dot ok";
      txt.textContent = "RecDesk Connected";
      bridgeConnected = true;
      await refreshLookup();
      return;
    }
  } catch {
    // RecDesk desktop app is closed or unreachable
  }

  dot.className = "dot warn";
  txt.textContent = "RecDesk Closed";
  bridgeConnected = false;
  renderSyncState();
}

async function refreshLookup() {
  const jid = el("f-jobid").value.trim();
  if (!bridgeConnected || !jid) {
    existingJob = null;
    renderSyncState();
    return;
  }
  try {
    const resp = await fetch(
      `http://127.0.0.1:${activeBridge.port}/jobdiva/lookup?job_id=${encodeURIComponent(jid)}`,
      { headers: { "X-RecDesk-Token": activeBridge.token } },
    );
    if (resp.ok) {
      const data = await resp.json();
      existingJob = data.exists ? data.job : null;
    }
  } catch {
    existingJob = null;
  }
  renderSyncState();
}

function mergeFrames(frames) {
  const merged = {
    ui_mode: "classic",
    job_id: "",
    title: "",
    client_name: "",
    hiring_manager: "",
    location: "",
    work_model: "",
    contract_type: "",
    bill_rate: "",
    pay_rate: "",
    status: "",
  };
  for (const f of frames) {
    if (!f) continue;
    for (const k of [
      "job_id",
      "title",
      "client_name",
      "hiring_manager",
      "location",
      "work_model",
      "contract_type",
      "bill_rate",
      "pay_rate",
      "status",
    ]) {
      if (!merged[k] && f[k]) merged[k] = f[k];
    }
  }
  return merged;
}

async function scanActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) {
      el("ui-badge").textContent = "No active tab";
      return;
    }

    const tabUrl = tab.url && /^https?:\/\//i.test(tab.url) ? tab.url.trim() : "";

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: ["content.js"],
    });
    const frames = (results || []).map((r) => r.result);
    const data = mergeFrames(frames);

    hiringManager = data.hiring_manager || "";
    el("ui-badge").textContent = "JobDiva Classic UI";

    el("f-jobid").value = data.job_id || "";
    el("f-title").value = data.title || "";
    el("f-client").value = data.client_name || "";
    el("f-location").value = data.location || "";
    el("f-payrate").value = data.pay_rate || "";
    el("f-billrate").value = data.bill_rate || "";
    el("f-status").value = mapStatusToValue(data.status);
    el("f-workmodel").value = mapWorkModelToValue(data.work_model);
    el("f-contract").value = mapContractToValue(data.contract_type);
    el("f-joburl").value = tabUrl;

    await refreshLookup();
  } catch (err) {
    el("ui-badge").textContent = "Cannot scan this page";
    showBanner(`Scan error: ${err?.message || err}`, "err");
  }
}

function buildPayload() {
  return {
    ui_mode: "classic",
    job_id: el("f-jobid").value.trim() || null,
    title: el("f-title").value.trim() || null,
    client_name: el("f-client").value.trim() || null,
    hiring_manager: hiringManager || null,
    location: el("f-location").value.trim() || null,
    work_model: el("f-workmodel").value || null,
    contract_type: el("f-contract").value || null,
    bill_rate: el("f-billrate").value.trim() || null,
    pay_rate: el("f-payrate").value.trim() || null,
    status: el("f-status").value || null,
    job_url: el("f-joburl").value.trim() || null,
  };
}

async function syncToRecDesk() {
  const payload = buildPayload();

  if (!bridgeConnected) {
    await navigator.clipboard.writeText(JSON.stringify(payload));
    showBanner(
      "RecDesk isn't connected — copied payload to clipboard! Open RecDesk → New Job → Paste from JobDiva.",
      "ok",
    );
    return;
  }

  isSyncing = true;
  el("btn-primary").disabled = true;
  showBanner("Syncing fields to RecDesk…", "");

  try {
    const resp = await fetch(`http://127.0.0.1:${activeBridge.port}/jobdiva/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-RecDesk-Token": activeBridge.token,
      },
      body: JSON.stringify(payload),
    });
    const res = await resp.json();
    if (!resp.ok) {
      throw new Error(res.error || `HTTP ${resp.status}`);
    }
    existingJob = res.job;
    const msg =
      res.action === "created"
        ? `Imported #${res.job.job_id} (${res.job.status}) in RecDesk!`
        : res.action === "unchanged"
          ? `#${res.job.job_id} is already up to date (${res.job.status}).`
          : `Updated #${res.job.job_id} (${res.job.status}) in RecDesk!`;
    showBanner(msg, "ok");
  } catch (err) {
    showBanner(`Sync failed: ${err?.message || err}`, "err");
  } finally {
    isSyncing = false;
    renderSyncState();
  }
}

el("btn-primary").addEventListener("click", syncToRecDesk);
el("btn-copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText(JSON.stringify(buildPayload()));
  showBanner("Copied JobDiva payload to clipboard.", "ok");
});
el("open-options").addEventListener("click", () => chrome.runtime.openOptionsPage());

for (const id of ["f-status", "f-contract", "f-payrate", "f-billrate", "f-location", "f-workmodel", "f-title", "f-joburl"]) {
  el(id).addEventListener("input", renderSyncState);
  el(id).addEventListener("change", renderSyncState);
}
el("f-jobid").addEventListener("change", refreshLookup);

(async () => {
  await scanActiveTab();
  await checkBridgeHealth();
})();
