import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowsClockwise,
  CheckCircle,
  Copy,
  DownloadSimple,
  Key,
  Lightning,
  Plug,
  Robot,
  Sparkle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { apiAi, apiJobDiva } from "../../lib/api";
import { errorMessage, cn } from "../../lib/utils";
import { getSavedJobDivaBrowser, setSavedJobDivaBrowser } from "../jobs/BrowserPickerDialog";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import type {
  AiConnectionTestResult,
  AiProviderKind,
  AiSettingsPatch,
  AiSettingsView,
  BrowserOption,
  OllamaPullProgress,
  OllamaStatus,
} from "../../types";

const PROVIDERS: { value: AiProviderKind; label: string }[] = [
  { value: "ollama", label: "Ollama" },
  { value: "groq", label: "Groq" },
  { value: "openai", label: "OpenAI" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "custom", label: "Custom" },
];

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function AiSettingsSection() {
  const [tab, setTab] = useState<"ai" | "bridge">("ai");
  const [settings, setSettings] = useState<AiSettingsView | null>(null);
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const [pullProgress, setPullProgress] = useState<OllamaPullProgress | null>(null);
  const [pulling, setPulling] = useState(false);
  const [waking, setWaking] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null);
  const [customPullTag, setCustomPullTag] = useState("");
  const [saving, setSaving] = useState(false);
  const [browsers, setBrowsers] = useState<BrowserOption[]>([]);
  const [selectedBrowser, setSelectedBrowser] = useState<string>(
    () => getSavedJobDivaBrowser() ?? "__ask__",
  );

  const [keyDraft, setKeyDraft] = useState("");
  const [modelDraft, setModelDraft] = useState("");
  const [urlDraft, setUrlDraft] = useState("");

  function syncDraftsFromSettings(s: AiSettingsView, provider: AiProviderKind) {
    setKeyDraft("");
    if (provider === "ollama") {
      setUrlDraft(s.ollama_url);
      setModelDraft(s.ollama_model);
    } else if (provider === "openai") {
      setUrlDraft("https://api.openai.com/v1");
      setModelDraft(s.openai_model);
    } else if (provider === "groq") {
      setUrlDraft("https://api.groq.com/openai/v1");
      setModelDraft(s.groq_model);
    } else if (provider === "openrouter") {
      setUrlDraft("https://openrouter.ai/api/v1");
      setModelDraft(s.openrouter_model);
    } else {
      setUrlDraft(s.custom_base_url);
      setModelDraft(s.custom_model);
    }
  }

  async function loadOllamaModels(autoWakeIfSleeping: boolean) {
    try {
      const ol = await apiAi.ollamaStatus();
      setOllama(ol);
      if (ol.state === "sleeping" && ol.installed_binary && autoWakeIfSleeping) {
        const woke = await apiAi.ollamaWake();
        setOllama(woke);
      }
    } catch {
      // ignore initial status probe errors
    }
  }

  useEffect(() => {
    (async () => {
      try {
        const s = await apiAi.getSettings();
        setSettings(s);
        syncDraftsFromSettings(s, s.active_provider);
        await loadOllamaModels(s.active_provider === "ollama" && s.ollama_auto_wake);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    })();

    apiJobDiva.detectBrowsers().then(setBrowsers).catch(() => {});

    const unlisten = listen<OllamaPullProgress>("ollama-pull-progress", (evt) => {
      setPullProgress(evt.payload);
      if (evt.payload.done) {
        setPulling(false);
        apiAi.ollamaStatus().then(setOllama).catch(() => {});
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  async function applySave(patch: AiSettingsPatch, quiet = false) {
    setSaving(true);
    try {
      const updated = await apiAi.saveSettings(patch);
      setSettings(updated);
      setTestResult(null);
      if (!quiet) toast.success("AI settings saved");
      return updated;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleProviderSwitch(next: AiProviderKind) {
    if (!settings) return;
    const updated = await applySave({ active_provider: next }, true);
    if (updated) {
      syncDraftsFromSettings(updated, next);
      if (next === "ollama") {
        loadOllamaModels(updated.ollama_auto_wake);
      }
    }
  }

  async function handleSaveProviderFields() {
    if (!settings) return;
    const p = settings.active_provider;
    const patch: AiSettingsPatch = {};
    if (p === "ollama") {
      patch.ollama_url = urlDraft;
      patch.ollama_model = modelDraft;
    } else if (p === "openai") {
      patch.openai_model = modelDraft;
      if (keyDraft.trim()) patch.openai_api_key = keyDraft.trim();
    } else if (p === "groq") {
      patch.groq_model = modelDraft;
      if (keyDraft.trim()) patch.groq_api_key = keyDraft.trim();
    } else if (p === "openrouter") {
      patch.openrouter_model = modelDraft;
      if (keyDraft.trim()) patch.openrouter_api_key = keyDraft.trim();
    } else {
      patch.custom_base_url = urlDraft;
      patch.custom_model = modelDraft;
      if (keyDraft.trim()) patch.custom_api_key = keyDraft.trim();
    }
    const updated = await applySave(patch);
    if (updated) setKeyDraft("");
  }

  async function handleClearKey() {
    if (!settings) return;
    const p = settings.active_provider;
    const patch: AiSettingsPatch =
      p === "openai"
        ? { openai_api_key: "" }
        : p === "groq"
          ? { groq_api_key: "" }
          : p === "openrouter"
            ? { openrouter_api_key: "" }
            : p === "custom"
              ? { custom_api_key: "" }
              : {};
    await applySave(patch);
    setKeyDraft("");
  }

  async function handleWakeOllama() {
    setWaking(true);
    try {
      const status = await apiAi.ollamaWake();
      setOllama(status);
      toast.success("Ollama awake — installed models loaded");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setWaking(false);
    }
  }

  async function handlePullModel(tag: string) {
    const clean = tag.trim();
    if (!clean || pulling) return;
    setPulling(true);
    setPullProgress({
      model: clean,
      status: "Starting download...",
      completed: 0,
      total: 0,
      percent: 0,
      done: false,
    });
    try {
      await apiAi.ollamaPullModel(clean);
      const updated = await applySave({ ollama_model: clean }, true);
      if (updated) setModelDraft(clean);
      toast.success(`Model ${clean} ready`);
      setCustomPullTag("");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPulling(false);
    }
  }

  async function handleCancelPull() {
    await apiAi.ollamaCancelPull();
    setPulling(false);
    setPullProgress(null);
  }

  async function handleTestConnection() {
    await handleSaveProviderFields();
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiAi.testConnection();
      setTestResult(res);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    } catch (e) {
      const msg = errorMessage(e);
      setTestResult({
        ok: false,
        provider: settings?.active_provider ?? "ollama",
        model: modelDraft,
        latency_ms: 0,
        message: msg,
      });
      toast.error(msg);
    } finally {
      setTesting(false);
    }
  }

  if (!settings) {
    return (
      <div className="flex flex-col">
        <h2 className="mb-2.5 px-1 text-[13px] font-semibold text-fg">
          AI &amp; JobDiva Bridge
        </h2>
        <section className="flex flex-1 items-center justify-center rounded-2xl border border-border/80 bg-surface p-6 shadow-raise text-xs text-fg-subtle">
          Loading AI configuration…
        </section>
      </div>
    );
  }

  const p = settings.active_provider;
  const savedMaskedKey =
    p === "openai"
      ? settings.openai_key_masked
      : p === "groq"
        ? settings.groq_key_masked
        : p === "openrouter"
          ? settings.openrouter_key_masked
          : p === "custom"
            ? settings.custom_key_masked
            : "";

  const installedModels = ollama?.models ?? [];

  return (
    <div className="flex flex-col">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <h2 className="text-[13px] font-semibold text-fg">
          AI &amp; JobDiva Bridge
        </h2>
        <div className="inline-flex items-center rounded-lg bg-surface-hover/80 p-0.5 text-[11.5px]">
          <button
            type="button"
            onClick={() => setTab("ai")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              tab === "ai" ? "bg-surface text-fg shadow-2xs" : "text-fg-muted hover:text-fg",
            )}
          >
            AI Engine
          </button>
          <button
            type="button"
            onClick={() => setTab("bridge")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              tab === "bridge" ? "bg-surface text-fg shadow-2xs" : "text-fg-muted hover:text-fg",
            )}
          >
            Extension Bridge
          </button>
        </div>
      </div>

      <section className="flex flex-1 flex-col rounded-2xl border border-border/80 bg-surface shadow-raise divide-y divide-border/60 overflow-hidden">
        {tab === "ai" ? (
          <>
            {/* Compact Header Row */}
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-fg flex items-center gap-1.5">
                  <Sparkle className="h-3.5 w-3.5 text-primary" weight="duotone" />
                  AI Provider Engine
                </p>
                <p className="text-[11.5px] text-fg-subtle truncate">
                  Local Ollama or cloud models configured for RecDesk AI features
                </p>
              </div>
              <Switch
                checked={settings.ai_enabled}
                onCheckedChange={(checked) => applySave({ ai_enabled: checked }, true)}
              />
            </div>

            {/* Active Provider Body */}
            <div className="flex flex-1 flex-col justify-between gap-3 p-4">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {PROVIDERS.map((prov) => {
                    const active = p === prov.value;
                    return (
                      <button
                        key={prov.value}
                        type="button"
                        onClick={() => handleProviderSwitch(prov.value)}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer border",
                          active
                            ? "border-primary bg-primary text-primary-fg shadow-2xs"
                            : "border-border bg-surface-hover/40 text-fg-muted hover:text-fg hover:bg-surface-hover",
                        )}
                      >
                        {prov.label}
                      </button>
                    );
                  })}
                </div>

                {p === "ollama" ? (
                  <div className="space-y-2.5 rounded-xl border border-border/70 bg-bg/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            "h-2 w-2 rounded-full shrink-0",
                            ollama?.state === "ready"
                              ? "bg-emerald-500"
                              : ollama?.state === "sleeping"
                                ? "bg-amber-500"
                                : "bg-red-500",
                          )}
                        />
                        <span className="text-xs font-medium text-fg truncate">
                          {ollama?.state === "ready"
                            ? `Ready · ${installedModels.length} model${installedModels.length === 1 ? "" : "s"} detected`
                            : ollama?.message ?? "Checking Ollama..."}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {ollama?.state !== "ready" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 px-2 text-[11px]"
                            onClick={handleWakeOllama}
                            disabled={waking}
                          >
                            <Lightning className="h-3 w-3 text-amber-500 mr-1" />
                            {waking ? "Waking..." : "Wake"}
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-fg-muted"
                          onClick={() => loadOllamaModels(false)}
                          title="Refresh installed Ollama models"
                        >
                          <ArrowsClockwise className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {/* Installed Ollama Models Dropdown */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-fg-muted">
                          Downloaded Model
                        </Label>
                        {installedModels.length > 0 ? (
                          <Select
                            value={
                              installedModels.some((m) => m.name === modelDraft)
                                ? modelDraft
                                : "__custom__"
                            }
                            onValueChange={(val) => {
                              if (val !== "__custom__") {
                                setModelDraft(val);
                                applySave({ ollama_model: val }, true);
                              }
                            }}
                          >
                            <SelectTrigger className="h-8 text-xs font-mono">
                              <SelectValue placeholder="Choose installed model…" />
                            </SelectTrigger>
                            <SelectContent>
                              {installedModels.map((m) => (
                                <SelectItem key={m.name} value={m.name}>
                                  <span className="flex items-center justify-between gap-2">
                                    <span className="font-mono">{m.name}</span>
                                    {m.size > 0 && (
                                      <span className="text-[10px] text-fg-subtle">
                                        {formatBytes(m.size)}
                                      </span>
                                    )}
                                  </span>
                                </SelectItem>
                              ))}
                              {!installedModels.some((m) => m.name === modelDraft) && modelDraft && (
                                <SelectItem value="__custom__">{modelDraft} (not pulled)</SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={modelDraft}
                            onChange={(e) => setModelDraft(e.target.value)}
                            placeholder="Wake Ollama or pull tag…"
                            className="h-8 text-xs font-mono"
                          />
                        )}
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] text-fg-muted">Unload Idle RAM</Label>
                        <Select
                          value={settings.ollama_keep_alive}
                          onValueChange={(v) => applySave({ ollama_keep_alive: v }, true)}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Immediately (0s)</SelectItem>
                            <SelectItem value="5m">After 5 min</SelectItem>
                            <SelectItem value="15m">After 15 min</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Optional Compact Pull New Model Row */}
                    <div className="flex items-center gap-2">
                      <Input
                        value={customPullTag}
                        onChange={(e) => setCustomPullTag(e.target.value)}
                        placeholder="Pull new model tag (e.g. qwen3:1.7b)…"
                        className="h-7.5 text-xs flex-1"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-7.5 px-2.5 text-xs shrink-0"
                        disabled={pulling || !customPullTag.trim()}
                        onClick={() => handlePullModel(customPullTag)}
                      >
                        <DownloadSimple className="h-3.5 w-3.5 mr-1" />
                        Pull
                      </Button>
                    </div>

                    {pullProgress && (
                      <div className="rounded-lg border border-primary/30 bg-primary/5 p-2 space-y-1">
                        <div className="flex items-center justify-between text-[10.5px]">
                          <span className="font-medium text-fg truncate">
                            {pullProgress.model}: {pullProgress.status}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {pullProgress.total > 0 && (
                              <span className="text-fg-subtle tabular-nums">
                                {pullProgress.percent.toFixed(0)}%
                              </span>
                            )}
                            {pulling && (
                              <button
                                type="button"
                                onClick={handleCancelPull}
                                className="text-fg-subtle hover:text-red-500 cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-active">
                          <div
                            className="h-full bg-primary transition-all duration-150"
                            style={{ width: `${Math.max(4, pullProgress.percent)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-fg-muted">
                        Auto-wake Ollama automatically when syncing
                      </span>
                      <Switch
                        checked={settings.ollama_auto_wake}
                        onCheckedChange={(v) => applySave({ ollama_auto_wake: v }, true)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 rounded-xl border border-border/70 bg-bg/50 p-3">
                    {p === "custom" && (
                      <div className="space-y-1">
                        <Label className="text-[11px] text-fg-muted">Base URL</Label>
                        <Input
                          value={urlDraft}
                          onChange={(e) => setUrlDraft(e.target.value)}
                          placeholder="https://api.together.xyz/v1"
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label className="text-[11px] text-fg-muted flex items-center gap-1">
                            <Key className="h-3 w-3" /> API Key
                          </Label>
                          {savedMaskedKey && (
                            <button
                              type="button"
                              onClick={handleClearKey}
                              className="text-[10px] text-red-500 hover:underline cursor-pointer"
                            >
                              Clear ({savedMaskedKey})
                            </button>
                          )}
                        </div>
                        <Input
                          type="password"
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder={savedMaskedKey ? "Replace key…" : "Paste API key…"}
                          className="h-8 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] text-fg-muted">Model ID</Label>
                        <Input
                          value={modelDraft}
                          onChange={(e) => setModelDraft(e.target.value)}
                          placeholder={
                            p === "groq"
                              ? "llama-3.3-70b-versatile"
                              : p === "openai"
                                ? "gpt-4o-mini"
                                : "openai/gpt-4o-mini"
                          }
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 text-xs"
                    onClick={handleSaveProviderFields}
                    disabled={saving}
                  >
                    {saving ? "Saving…" : "Save"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={handleTestConnection}
                    disabled={testing}
                  >
                    <Robot className="h-3.5 w-3.5 mr-1" />
                    {testing ? "Testing…" : "Test Connection"}
                  </Button>
                </div>
                {testResult && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-[11px] font-medium",
                      testResult.ok ? "text-emerald-600 dark:text-emerald-400" : "text-red-500",
                    )}
                  >
                    {testResult.ok ? (
                      <CheckCircle className="h-3.5 w-3.5 shrink-0" weight="fill" />
                    ) : (
                      <WarningCircle className="h-3.5 w-3.5 shrink-0" weight="fill" />
                    )}
                    <span className="truncate max-w-[175px]">{testResult.message}</span>
                  </span>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Bridge Tab */}
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-fg flex items-center gap-1.5">
                  <Plug className="h-3.5 w-3.5 text-primary" weight="duotone" />
                  Loopback Listener
                </p>
                <p className="text-[11.5px] text-fg-subtle font-mono">
                  http://127.0.0.1:{settings.bridge_port}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Active
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-3.5 p-4">
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-[11.5px] text-fg-muted">
                    Bridge Token (paste once in Chrome Extension Options)
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={settings.bridge_token}
                      className="h-8 text-xs font-mono bg-bg/60"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8 shrink-0 text-xs"
                      onClick={async () => {
                        await navigator.clipboard.writeText(settings.bridge_token);
                        toast.success("Bridge token copied");
                      }}
                    >
                      <Copy className="h-3.5 w-3.5 mr-1" />
                      Copy
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs text-fg-subtle shrink-0"
                      onClick={() => applySave({ regenerate_token: true })}
                    >
                      New
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11.5px] text-fg-muted">
                    Browser for &ldquo;Open in JobDiva&rdquo; links
                  </Label>
                  <Select
                    value={selectedBrowser}
                    onValueChange={(v) => {
                      setSelectedBrowser(v);
                      if (v === "__ask__") {
                        localStorage.removeItem("recdesk_jobdiva_browser");
                      } else {
                        setSavedJobDivaBrowser(v);
                      }
                      toast.success("Browser preference updated");
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__ask__">Ask on first click</SelectItem>
                      {browsers.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="rounded-xl border border-border/70 bg-bg/50 px-3 py-2.5 text-[11.5px] text-fg-muted space-y-1">
                  <p className="font-medium text-fg">Status-Only Re-Sync Protection</p>
                  <p>
                    New jobs import title, client, status, location, work model, engagement, pay/bill rates, and job URL. Existing RecDesk jobs keep your manual edits untouched — re-fetching only updates Status if it changed.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-bg/50 px-3 py-2 text-[11px] text-fg-muted">
                Load <code className="font-mono text-fg">recdesk-jobdiva-extension</code> via{" "}
                <code className="font-mono text-fg">chrome://extensions</code> (Developer mode → Load unpacked).
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
