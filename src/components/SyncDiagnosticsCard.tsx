import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileWarning,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  clearSyncDiagnostics,
  formatSyncDiagnosticsReport,
  getSyncDiagnostics,
  subscribeSyncDiagnostics,
  type SyncDiagnosticEntry,
} from '../services/syncDiagnostics';

interface SyncDiagnosticsCardProps {
  defaultOpen?: boolean;
  hasActiveError?: boolean;
}

function formatShortTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to textarea copy for iOS Home Screen PWA contexts
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function SyncDiagnosticsCard({
  defaultOpen = false,
  hasActiveError = false,
}: SyncDiagnosticsCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [entries, setEntries] = useState<SyncDiagnosticEntry[]>(() => getSyncDiagnostics());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setEntries(getSyncDiagnostics());
    return subscribeSyncDiagnostics((next) => {
      setEntries(next);
    });
  }, []);

  const latest = entries[0] ?? null;

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const handleCopy = async () => {
    const report = formatSyncDiagnosticsReport(entries);
    const ok = await copyTextSafely(report);
    if (ok) {
      setCopied(true);
      showFeedback('Copied privacy-safe logs to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      showFeedback('Copy unavailable on this browser. Try Export Logs.');
    }
  };

  const handleExport = async () => {
    const report = formatSyncDiagnosticsReport(entries);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `terra-daily-sync-diagnostics-${dateStamp}.json`;

    try {
      const blob = new Blob([report], { type: 'application/json' });
      const file =
        typeof File !== 'undefined'
          ? new File([blob], filename, { type: 'application/json' })
          : null;

      if (
        file &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: 'Terra Daily Sync Diagnostics',
          files: [file],
        });
        showFeedback('Shared diagnostic log file.');
        return;
      }

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      showFeedback('Exported diagnostic log file.');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      const ok = await copyTextSafely(report);
      showFeedback(
        ok
          ? 'Copied logs to clipboard instead.'
          : 'Unable to export right now. Try Copy Logs.'
      );
    }
  };

  const handleClear = () => {
    clearSyncDiagnostics();
    setCopied(false);
    showFeedback('Cleared local sync logs.');
  };

  return (
    <section
      aria-label="Sync diagnostics and log export"
      className={`rounded-xl border backdrop-blur-md overflow-hidden transition-colors ${
        hasActiveError || entries.length > 0
          ? 'border-amber-500/40 bg-white/92 dark:bg-[#0D1F15]/88'
          : 'border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84'
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-4 py-3.5 sm:px-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              hasActiveError || entries.length > 0
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {hasActiveError || entries.length > 0 ? (
              <FileWarning className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sync Diagnostics &amp; Export Logs
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
              {latest
                ? `${entries.length} logged · Latest: ${latest.errorCode} (${latest.operationStage})`
                : 'No recent sync errors logged on this device'}
            </div>
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="px-4 pb-4 sm:px-5 sm:pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Privacy-safe log — UIDs, emails, and tokens are stripped automatically.</span>
            {feedback && (
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                {feedback}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Logs' : 'Copy Logs'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Logs</span>
            </button>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-500/10 hover:border-rose-500/35 hover:text-rose-700 dark:hover:text-rose-300 text-slate-600 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {entries.length === 0 ? (
            <div className="p-3.5 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              No sync errors have been captured yet. When a Retry Sync warning appears, its error code and operation stage will appear here automatically.
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 space-y-1.5 text-[11px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                      {entry.errorCode} · {entry.operationStage}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {formatShortTimestamp(entry.timestamp)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-slate-600 dark:text-slate-300">
                    <span>src: {entry.source}</span>
                    <span>op: {entry.operationType}</span>
                    {entry.path && <span>path: {entry.path}</span>}
                    {typeof entry.retryAttempt === 'number' && (
                      <span>retry: {entry.retryAttempt}</span>
                    )}
                    {typeof entry.pendingStepCount === 'number' && (
                      <span>steps: {entry.pendingStepCount}</span>
                    )}
                    {typeof entry.isOnline === 'boolean' && (
                      <span>{entry.isOnline ? 'online' : 'offline'}</span>
                    )}
                    {entry.dateKey && <span>date: {entry.dateKey}</span>}
                    {typeof entry.emailVerified === 'boolean' && (
                      <span>verified: {String(entry.emailVerified)}</span>
                    )}
                  </div>
                  {entry.errorMessage && (
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                      {entry.errorMessage}
                    </p>
                  )}
                  {entry.details && (
                    <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 break-words">
                      {entry.details}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
