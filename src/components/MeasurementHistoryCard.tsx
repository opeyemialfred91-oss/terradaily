import { useMemo, useState } from 'react';
import { Calendar, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { MeasurementLog, WellnessProfile } from '../types/telemetry';

type TimeWindow = '1M' | '3M' | '6M' | '12M';
type ChartMetric = 'weightKg' | 'bmi' | 'whr';

function windowMonthsCount(window: TimeWindow): number {
  switch (window) {
    case '1M':
      return 1;
    case '3M':
      return 3;
    case '6M':
      return 6;
    case '12M':
      return 12;
  }
}

function addMonthsIso(date: Date, monthsOffset: number): string {
  const copy = new Date(date);
  copy.setMonth(copy.getMonth() + monthsOffset);
  const y = copy.getFullYear();
  const m = String(copy.getMonth() + 1).padStart(2, '0');
  const d = String(copy.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function MeasurementHistoryCard({
  logs,
  currentProfile,
  todayKey,
  onAddLog,
  onDeleteLog,
}: {
  logs: MeasurementLog[];
  currentProfile: WellnessProfile;
  todayKey: string;
  onAddLog: (entry: Omit<MeasurementLog, 'logId' | 'ownerId'>) => void;
  onDeleteLog: (logId: string) => void;
}) {
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('12M');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('weightKg');
  const [showAddForm, setShowAddForm] = useState(false);

  const [dateKey, setDateKey] = useState(todayKey);
  const [weightKg, setWeightKg] = useState(
    currentProfile.weightKg > 0 ? String(currentProfile.weightKg) : ''
  );
  const [heightCm, setHeightCm] = useState(
    currentProfile.heightCm > 0 ? String(currentProfile.heightCm) : ''
  );
  const [waistCm, setWaistCm] = useState(
    currentProfile.waistCm > 0 ? String(currentProfile.waistCm) : ''
  );
  const [hipCm, setHipCm] = useState(
    currentProfile.hipCm > 0 ? String(currentProfile.hipCm) : ''
  );
  const [notes, setNotes] = useState('');

  const cutoffDateKey = useMemo(
    () => addMonthsIso(new Date(), -windowMonthsCount(timeWindow)),
    [timeWindow]
  );

  const filteredLogs = useMemo(() => {
    return [...logs]
      .filter((log) => log.dateKey >= cutoffDateKey)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [logs, cutoffDateKey]);

  const newestFirstLogs = useMemo(
    () => [...filteredLogs].sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    [filteredLogs]
  );

  const chartSeries = useMemo(() => {
    return filteredLogs
      .map((log) => ({
        dateKey: log.dateKey,
        value:
          chartMetric === 'weightKg'
            ? log.weightKg
            : chartMetric === 'bmi'
            ? log.bmi
            : log.whr,
      }))
      .filter((p) => p.value > 0);
  }, [filteredLogs, chartMetric]);

  const deltaSummary = useMemo(() => {
    if (chartSeries.length < 2) return null;
    const first = chartSeries[0];
    const last = chartSeries[chartSeries.length - 1];
    const diff = Math.round((last.value - first.value) * 100) / 100;
    return {
      first,
      last,
      diff,
    };
  }, [chartSeries]);

  const svgGeometry = useMemo(() => {
    if (chartSeries.length === 0) return null;
    const width = 560;
    const height = 148;
    const padX = 24;
    const padY = 18;
    const vals = chartSeries.map((p) => p.value);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const span = maxVal - minVal || 1;

    const coords = chartSeries.map((p, idx) => {
      const x =
        chartSeries.length === 1
          ? width / 2
          : padX + (idx / (chartSeries.length - 1)) * (width - padX * 2);
      const y =
        height - padY - ((p.value - minVal) / span) * (height - padY * 2);
      return { ...p, x, y };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`
        : '';

    return { width, height, coords, linePath, areaPath, minVal, maxVal };
  }, [chartSeries]);

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Number(weightKg) || 0;
    const h = Number(heightCm) || 0;
    const waist = Number(waistCm) || 0;
    const hip = Number(hipCm) || 0;
    if (w <= 0 && waist <= 0) return;

    const hM = h > 0 ? h / 100 : 0;
    const bmi = w > 0 && hM > 0 ? Math.round((w / (hM * hM)) * 10) / 10 : 0;
    const whr = waist > 0 && hip > 0 ? Math.round((waist / hip) * 100) / 100 : 0;

    onAddLog({
      dateKey: dateKey || todayKey,
      weightKg: w,
      heightCm: h,
      waistCm: waist,
      hipCm: hip,
      bmi,
      whr,
      notes: notes.trim(),
    });
    setNotes('');
    setShowAddForm(false);
  };

  const handleQuickSnapshot = () => {
    const w = currentProfile.weightKg;
    const h = currentProfile.heightCm;
    const waist = currentProfile.waistCm;
    const hip = currentProfile.hipCm;
    if (w <= 0 && waist <= 0) {
      setShowAddForm(true);
      return;
    }
    const hM = h > 0 ? h / 100 : 0;
    const bmi = w > 0 && hM > 0 ? Math.round((w / (hM * hM)) * 10) / 10 : 0;
    const whr = waist > 0 && hip > 0 ? Math.round((waist / hip) * 100) / 100 : 0;
    onAddLog({
      dateKey: todayKey,
      weightKg: w,
      heightCm: h,
      waistCm: waist,
      hipCm: hip,
      bmi,
      whr,
      notes: 'Snapshot from Body Calculator',
    });
  };

  const metricLabel =
    chartMetric === 'weightKg' ? 'Weight (kg)' : chartMetric === 'bmi' ? 'BMI' : 'Waist-to-Hip (WHR)';

  return (
    <section
      id="measurement-history"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-500" />
            <span>12-Month Body Measurement History</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Track dated Weight, Waist, Hip, BMI, and WHR snapshots for up to 12 months to see how far you have come.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Measurement history range"
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs"
          >
            {(['1M', '3M', '6M', '12M'] as TimeWindow[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setTimeWindow(w)}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  timeWindow === w
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleQuickSnapshot}
            className="min-h-[34px] px-3 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
          >
            Log Today&apos;s Snapshot
          </button>

          <button
            type="button"
            onClick={() => {
              setWeightKg(currentProfile.weightKg > 0 ? String(currentProfile.weightKg) : weightKg);
              setHeightCm(currentProfile.heightCm > 0 ? String(currentProfile.heightCm) : heightCm);
              setWaistCm(currentProfile.waistCm > 0 ? String(currentProfile.waistCm) : waistCm);
              setHipCm(currentProfile.hipCm > 0 ? String(currentProfile.hipCm) : hipCm);
              setShowAddForm((v) => !v);
            }}
            className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? 'Close' : 'Add Dated Entry'}</span>
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleSaveEntry}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Date</span>
              <input
                type="date"
                required
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Weight (kg)</span>
              <input
                type="number"
                min={20}
                max={300}
                step="0.1"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="e.g. 72.5"
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Height (cm)</span>
              <input
                type="number"
                min={90}
                max={240}
                step="0.5"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                placeholder="e.g. 175"
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Waist (cm)</span>
              <input
                type="number"
                min={40}
                max={200}
                step="0.5"
                value={waistCm}
                onChange={(e) => setWaistCm(e.target.value)}
                placeholder="e.g. 81"
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Hip (cm)</span>
              <input
                type="number"
                min={40}
                max={220}
                step="0.5"
                value={hipCm}
                onChange={(e) => setHipCm(e.target.value)}
                placeholder="e.g. 96"
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Notes</span>
              <input
                type="text"
                maxLength={120}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Morning check-in"
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="min-h-[36px] px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Save Measurement Record
            </button>
          </div>
        </form>
      )}

      {/* Chart metric selector & trend visualization */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-8 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {metricLabel} · Last {timeWindow}
            </span>
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-0.5 text-[11px]">
              {(
                [
                  { id: 'weightKg', label: 'Weight' },
                  { id: 'bmi', label: 'BMI' },
                  { id: 'whr', label: 'WHR' },
                ] as { id: ChartMetric; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMetric(m.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    chartMetric === m.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {svgGeometry && chartSeries.length > 0 ? (
            <div className="space-y-1.5">
              <svg
                viewBox={`0 0 ${svgGeometry.width} ${svgGeometry.height}`}
                className="w-full h-36 overflow-visible"
                role="img"
                aria-label={`${metricLabel} trend chart`}
              >
                {svgGeometry.areaPath && (
                  <path
                    d={svgGeometry.areaPath}
                    fill="currentColor"
                    className="text-emerald-500/12"
                  />
                )}
                {svgGeometry.coords.length > 1 && (
                  <path
                    d={svgGeometry.linePath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-emerald-500"
                  />
                )}
                {svgGeometry.coords.map((pt) => (
                  <g key={pt.dateKey}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4"
                      className="fill-emerald-500 stroke-white dark:stroke-slate-950"
                      strokeWidth="1.5"
                    />
                  </g>
                ))}
              </svg>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>{chartSeries[0].dateKey}: {chartSeries[0].value}</span>
                <span>
                  {chartSeries[chartSeries.length - 1].dateKey}:{' '}
                  {chartSeries[chartSeries.length - 1].value}
                </span>
              </div>
            </div>
          ) : (
            <div className="h-36 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 text-center px-4">
              Log your first dated measurement (or tap &quot;Log Today&apos;s Snapshot&quot; after entering body metrics) to plot your {timeWindow} curve.
            </div>
          )}
        </div>

        <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-3">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Logged Check-Ins ({timeWindow})
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {filteredLogs.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Since {cutoffDateKey}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Net {chartMetric === 'weightKg' ? 'Weight' : chartMetric.toUpperCase()} Change
            </div>
            {deltaSummary ? (
              <>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50 flex items-center gap-1.5">
                  <span>
                    {deltaSummary.diff > 0 ? `+${deltaSummary.diff}` : deltaSummary.diff}
                  </span>
                  {deltaSummary.diff <= 0 ? (
                    <TrendingDown className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <TrendingUp className="w-4 h-4 text-amber-500" />
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {deltaSummary.first.value} → {deltaSummary.last.value}
                </div>
              </>
            ) : (
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add at least 2 dated logs to measure progress delta.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dated Entries List */}
      {newestFirstLogs.length > 0 && (
        <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 px-3 font-medium">Weight</th>
                <th className="py-2 px-3 font-medium">Waist / Hip</th>
                <th className="py-2 px-3 font-medium">BMI</th>
                <th className="py-2 px-3 font-medium">WHR</th>
                <th className="py-2 px-3 font-medium">Notes</th>
                <th className="py-2 pl-2 text-right font-medium">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {newestFirstLogs.map((log) => (
                <tr key={log.logId} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="py-2 pr-3 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {log.dateKey}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {log.weightKg > 0 ? `${log.weightKg} kg` : '—'}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {log.waistCm > 0 ? `${log.waistCm} cm` : '—'} /{' '}
                    {log.hipCm > 0 ? `${log.hipCm} cm` : '—'}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {log.bmi > 0 ? log.bmi.toFixed(1) : '—'}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {log.whr > 0 ? log.whr.toFixed(2) : '—'}
                  </td>
                  <td className="py-2 px-3 text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
                    {log.notes || '—'}
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteLog(log.logId)}
                      aria-label={`Delete measurement on ${log.dateKey}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
