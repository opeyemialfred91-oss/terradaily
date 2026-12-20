import { useEffect, useState } from 'react';
import { AlertCircle, Upload, X } from 'lucide-react';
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

const FIELD_CLASS =
  'w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#788479] dark:placeholder:text-[#869688] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] transition-colors';

const NUMERIC_FIELD_CLASS = `${FIELD_CLASS} font-mono tabular-nums`;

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isCustom = selectedExistingId === '__new__';
  const selectedApp = trackedApps.find((a) => a.appId === selectedExistingId);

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
          .filter(
            (item): item is Record<string, unknown> =>
              typeof item === 'object' && item !== null
          )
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
      const dataLines = lines[0]?.toLowerCase().includes('name')
        ? lines.slice(1)
        : lines;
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
        setImportError(
          'No valid CSV rows found. Expected: name,minutes,mobileMb,wifiMb'
        );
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
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0D1611]/55 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="log-usage-title"
              className="font-[family-name:var(--font-botanical)] text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]"
            >
              Log Phone Usage or Import Export
            </h2>
            <p className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
              Updates 24-hour analytics for{' '}
              <span className="font-mono tabular-nums text-[#343B35] dark:text-[#DDE3DC]">
                {selectedDate}
              </span>{' '}
              and syncs to cloud if signed in.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] hover:text-[#343B35] dark:hover:text-[#F2F0E8] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div
            role="tablist"
            aria-label="Usage logging mode"
            className="inline-flex w-full sm:w-auto p-1 rounded-full border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'session'}
              onClick={() => setMode('session')}
              className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                mode === 'session'
                  ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611] font-semibold'
                  : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
              }`}
            >
              Log App Session
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'import'}
              onClick={() => setMode('import')}
              className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                mode === 'import'
                  ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611] font-semibold'
                  : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
              }`}
            >
              Import JSON / CSV
            </button>
          </div>

          {mode === 'session' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const existing = trackedApps.find(
                  (a) => a.appId === selectedExistingId
                );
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
                <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                  Application
                </span>
                <div className="flex items-center gap-3">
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
                  <select
                    value={selectedExistingId}
                    onChange={(e) => setSelectedExistingId(e.target.value)}
                    className={`flex-1 ${FIELD_CLASS}`}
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#DEDCCF]/70 dark:border-[#24352B]">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                      App Name
                    </span>
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="e.g. Duolingo"
                      className={FIELD_CLASS}
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                      Category
                    </span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as AppCategory)}
                      className={FIELD_CLASS}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1.5 sm:col-span-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                      Package Name (optional)
                    </span>
                    <input
                      type="text"
                      value={customPkg}
                      onChange={(e) => setCustomPkg(e.target.value)}
                      placeholder="com.duolingo"
                      className={FIELD_CLASS}
                    />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                    Duration (min)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    className={NUMERIC_FIELD_CLASS}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                    Mobile FG (MB)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={foregroundMb}
                    onChange={(e) => setForegroundMb(e.target.value)}
                    className={NUMERIC_FIELD_CLASS}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                    Mobile BG (MB)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={backgroundMb}
                    onChange={(e) => setBackgroundMb(e.target.value)}
                    className={NUMERIC_FIELD_CLASS}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                    Wi-Fi (MB)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={wifiMb}
                    onChange={(e) => setWifiMb(e.target.value)}
                    className={NUMERIC_FIELD_CLASS}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                    Hour (0–23)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={hour}
                    onChange={(e) => setHour(e.target.value)}
                    className={NUMERIC_FIELD_CLASS}
                  />
                </label>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-[#DEDCCF]/70 dark:border-[#24352B]">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-[#343B35] dark:text-[#F2F0E8] text-xs font-medium hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Add Session to 24h Log
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                Import a CSV (
                <code className="font-mono text-[#343B35] dark:text-[#DDE3DC]">
                  name,minutes,mobileMb,wifiMb
                </code>
                ) or JSON array of app usage records exported from Android Digital
                Wellbeing or Screen Time tools.
              </p>

              <label className="min-h-[124px] flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border border-dashed border-[#C8C5B8] dark:border-[#2A3F32] bg-[#F6F5EF]/75 dark:bg-[#0D1611]/70 hover:border-[#284B38] dark:hover:border-[#91AD94] hover:bg-[#ECEAE0]/60 dark:hover:bg-[#1E2C23]/60 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-[#284B38] dark:focus-within:ring-[#91AD94]">
                <Upload
                  className="w-6 h-6 text-[#284B38] dark:text-[#91AD94]"
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                  Choose JSON or CSV file
                </span>
                <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                  Supported formats: .json, .csv
                </span>
                <input
                  type="file"
                  accept=".json,.csv"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                  }}
                />
              </label>

              {importError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#8F3F3F]/35 bg-[#8F3F3F]/8 px-3.5 py-2.5 text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9] flex items-start gap-2 leading-relaxed"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{importError}</span>
                </div>
              )}

              <div className="flex justify-end pt-3 border-t border-[#DEDCCF]/70 dark:border-[#24352B]">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-[#343B35] dark:text-[#F2F0E8] text-xs font-medium hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
