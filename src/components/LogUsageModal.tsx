import { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { AppCategory, TrackedAppConfig } from '../types/telemetry';
import { AppLogo } from './AppLogo';

interface LogUsageModalProps {
  trackedApps: TrackedAppConfig[];
  selectedDate: string;
  onClose: () => void;
  onLogAppSession: (payload: {
    appId: string;
    name: string;
    packageName: string;
    category: AppCategory;
    minutes: number;
    foregroundMb: number;
    backgroundMb: number;
    wifiMb: number;
    hour: number;
  }) => void;
  onImportEntries: (
    entries: {
      name: string;
      category?: AppCategory;
      minutes: number;
      mobileMb: number;
      wifiMb?: number;
    }[]
  ) => void;
}

const CATEGORIES: AppCategory[] = [
  'Social',
  'Productivity',
  'Streaming',
  'Messaging',
  'Navigation',
  'Fitness',
  'Gaming',
  'Utilities',
];

export function LogUsageModal({
  trackedApps,
  selectedDate,
  onClose,
  onLogAppSession,
  onImportEntries,
}: LogUsageModalProps) {
  const [mode, setMode] = useState<'session' | 'import'>('session');
  const [selectedExistingId, setSelectedExistingId] = useState<string>(
    trackedApps[0]?.appId ?? '__new__'
  );
  const [customName, setCustomName] = useState('');
  const [customPkg, setCustomPkg] = useState('');
  const [category, setCategory] = useState<AppCategory>('Productivity');
  const [minutes, setMinutes] = useState('25');
  const [foregroundMb, setForegroundMb] = useState('48');
  const [backgroundMb, setBackgroundMb] = useState('6');
  const [wifiMb, setWifiMb] = useState('120');
  const [hour, setHour] = useState(String(new Date().getHours()));
  const [importError, setImportError] = useState<string | null>(null);

  const isCustom = selectedExistingId === '__new__';

  const handleFileUpload = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(text) as unknown;
        if (!Array.isArray(parsed)) {
          setImportError('JSON file must contain an array of app usage records.');
          return;
        }
        const rows = parsed
          .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
          .map((item) => ({
            name: String(item.name ?? item.appName ?? 'Imported App'),
            minutes: Math.max(0, Number(item.minutes ?? item.screenMinutes ?? 0)),
            mobileMb: Math.max(0, Number(item.mobileMb ?? item.dataMb ?? 0)),
            wifiMb: Math.max(0, Number(item.wifiMb ?? 0)),
          }))
          .filter((r) => r.name.length > 0);
        if (rows.length === 0) {
          setImportError('No valid app rows found in JSON file.');
          return;
        }
        onImportEntries(rows);
        onClose();
        return;
      }

      // CSV format: name,minutes,mobileMb,wifiMb
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const dataLines =
        lines[0]?.toLowerCase().includes('name') ? lines.slice(1) : lines;
      const rows = dataLines
        .map((line) => {
          const [name, mins, mobile, wifi] = line.split(',').map((s) => s.trim());
          return {
            name: name || 'App',
            minutes: Math.max(0, Number(mins) || 0),
            mobileMb: Math.max(0, Number(mobile) || 0),
            wifiMb: Math.max(0, Number(wifi) || 0),
          };
        })
        .filter((r) => r.name.length > 0);

      if (rows.length === 0) {
        setImportError('No valid CSV rows found. Expected: name,minutes,mobileMb,wifiMb');
        return;
      }
      onImportEntries(rows);
      onClose();
    } catch {
      setImportError('Unable to parse file. Provide valid JSON or CSV.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-usage-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1F15] p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="log-usage-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-slate-50"
            >
              Log Phone Usage or Import Export
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Updates 24-hour analytics for {selectedDate} and syncs to cloud if signed in.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setMode('session')}
            className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium ${
              mode === 'session'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Log App Session
          </button>
          <button
            type="button"
            onClick={() => setMode('import')}
            className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium ${
              mode === 'import'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Import JSON / CSV
          </button>
        </div>

        {mode === 'session' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const existing = trackedApps.find((a) => a.appId === selectedExistingId);
              const cleanName = isCustom
                ? customName.trim() || 'Custom App'
                : existing?.name ?? 'App';
              const cleanId = isCustom
                ? cleanName
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '_')
                    .replace(/^_|_$/g, '') || `app_${Date.now()}`
                : existing?.appId ?? 'app';

              onLogAppSession({
                appId: cleanId,
                name: cleanName,
                packageName: isCustom
                  ? customPkg.trim() || `com.app.${cleanId}`
                  : existing?.packageName ?? `com.app.${cleanId}`,
                category: isCustom ? category : existing?.category ?? 'Utilities',
                minutes: Math.max(1, Number(minutes) || 0),
                foregroundMb: Math.max(0, Number(foregroundMb) || 0),
                backgroundMb: Math.max(0, Number(backgroundMb) || 0),
                wifiMb: Math.max(0, Number(wifiMb) || 0),
                hour: Math.min(23, Math.max(0, Number(hour) || 0)),
              });
              onClose();
            }}
            className="space-y-4"
          >
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Application
              </span>
              <div className="flex items-center gap-2.5">
                {(() => {
                  const selectedApp = trackedApps.find(
                    (a) => a.appId === selectedExistingId
                  );
                  return (
                    <AppLogo
                      appId={isCustom ? undefined : selectedApp?.appId}
                      name={
                        isCustom
                          ? customName.trim() || 'New App'
                          : selectedApp?.name ?? 'App'
                      }
                      packageName={
                        isCustom
                          ? customPkg.trim() || undefined
                          : selectedApp?.packageName
                      }
                      accentColor={selectedApp?.accentColor}
                      size="md"
                    />
                  );
                })()}
                <select
                  value={selectedExistingId}
                  onChange={(e) => setSelectedExistingId(e.target.value)}
                  className="flex-1 min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {trackedApps.map((app) => (
                    <option key={app.appId} value={app.appId}>
                      {app.name} ({app.category})
                    </option>
                  ))}
                  <option value="__new__">+ Add New Phone App</option>
                </select>
              </div>
            </label>

            {isCustom && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    App Name
                  </span>
                  <input
                    type="text"
                    required
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. Duolingo"
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category
                  </span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AppCategory)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Package Name (optional)
                  </span>
                  <input
                    type="text"
                    value={customPkg}
                    onChange={(e) => setCustomPkg(e.target.value)}
                    placeholder="com.duolingo"
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Duration (min)
                </span>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mobile FG (MB)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={foregroundMb}
                  onChange={(e) => setForegroundMb(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mobile BG (MB)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={backgroundMb}
                  onChange={(e) => setBackgroundMb(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Wi-Fi (MB)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={wifiMb}
                  onChange={(e) => setWifiMb(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Hour (0–23)
                </span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={hour}
                  onChange={(e) => setHour(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                Add Session to 24h Log
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Import a CSV (<code className="font-mono">name,minutes,mobileMb,wifiMb</code>) or JSON array of app usage records exported from Android Digital Wellbeing or Screen Time tools.
            </p>
            <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer transition-colors">
              <Upload className="w-6 h-6 text-emerald-500" />
              <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Choose JSON or CSV file
              </span>
              <input
                type="file"
                accept=".json,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileUpload(f);
                }}
              />
            </label>
            {importError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {importError}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
