import { useMemo, useState } from 'react';
import { Minus, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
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

function formatAxisDate(dateKey: string, includeYear = false): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: '2-digit' } : {}),
  });
}

function formatRowDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatMetricValue(metric: ChartMetric, value: number): string {
  if (metric === 'bmi') return value.toFixed(1);
  if (metric === 'whr') return value.toFixed(2);
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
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
  const [selectedPointKey, setSelectedPointKey] = useState<string | null>(null);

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
    const seen = new Map<string, number>();
    return filteredLogs
      .map((log) => {
        const baseKey = log.logId || log.dateKey;
        const count = seen.get(baseKey) ?? 0;
        seen.set(baseKey, count + 1);
        const pointKey = count === 0 ? baseKey : `${baseKey}#${count}`;
        return {
          pointKey,
          dateKey: log.dateKey,
          value:
            chartMetric === 'weightKg'
              ? log.weightKg
              : chartMetric === 'bmi'
              ? log.bmi
              : log.whr,
        };
      })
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

  const spansMultipleYears = useMemo(() => {
    if (chartSeries.length < 2) return false;
    return (
      chartSeries[0].dateKey.slice(0, 4) !==
      chartSeries[chartSeries.length - 1].dateKey.slice(0, 4)
    );
  }, [chartSeries]);

  const svgGeometry = useMemo(() => {
    if (chartSeries.length === 0) return null;
    const width = 600;
    const height = 188;
    const padLeft = 48;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const vals = chartSeries.map((p) => p.value);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const rawSpan = rawMax - rawMin;
    const padVal =
      rawSpan > 0
        ? rawSpan * 0.14
        : chartMetric === 'whr'
        ? 0.04
        : chartMetric === 'bmi'
        ? 0.8
        : 1.5;

    const minVal = Math.max(0, rawMin - padVal);
    const maxVal = rawMax + padVal;
    const span = maxVal - minVal || 1;
    const midVal = (minVal + maxVal) / 2;

    const yFor = (val: number) =>
      padTop + plotH - ((val - minVal) / span) * plotH;

    const coords = chartSeries.map((p, idx) => {
      const x =
        chartSeries.length === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (chartSeries.length - 1)) * plotW;
      const y = yFor(p.value);
      return { ...p, x, y };
    });

    const linePath = coords
      .map(
        (c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`
      )
      .join(' ');
    const baselineY = padTop + plotH;
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';

    const gridLines = [
      { value: maxVal, y: yFor(maxVal) },
      { value: midVal, y: yFor(midVal) },
      { value: minVal, y: yFor(minVal) },
    ];

    const labelIndices: number[] = [];
    if (coords.length === 1) {
      labelIndices.push(0);
    } else if (coords.length === 2) {
      labelIndices.push(0, 1);
    } else {
      labelIndices.push(0, Math.floor((coords.length - 1) / 2), coords.length - 1);
    }

    const xLabels = labelIndices.map((idx, pos) => ({
      dateKey: coords[idx].dateKey,
      x: coords[idx].x,
      anchor:
        coords.length === 1
          ? ('middle' as const)
          : pos === 0
          ? ('start' as const)
          : pos === labelIndices.length - 1
          ? ('end' as const)
          : ('middle' as const),
    }));

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      baselineY,
      coords,
      linePath,
      areaPath,
      gridLines,
      xLabels,
    };
  }, [chartSeries, chartMetric]);

  const activePoint = useMemo(() => {
    if (!selectedPointKey) return null;
    return chartSeries.find((p) => p.pointKey === selectedPointKey) ?? null;
  }, [chartSeries, selectedPointKey]);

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
    chartMetric === 'weightKg'
      ? 'Weight'
      : chartMetric === 'bmi'
      ? 'BMI'
      : 'Waist-to-Hip (WHR)';

  const metricUnit = chartMetric === 'weightKg' ? ' kg' : '';
  const latestPoint =
    chartSeries.length > 0 ? chartSeries[chartSeries.length - 1] : null;
  const gradientId = `terra-measure-fill-${chartMetric}`;

  return (
    <section
      id="measurement-history"
      className="pt-8 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-6"
    >
      {/* Editorial Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
            Progress History
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
            Dated weight, waist, hip, BMI, and WHR snapshots across up to 12 months.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleQuickSnapshot}
            className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            Log Today&apos;s Snapshot
          </button>

          <button
            type="button"
            onClick={() => {
              setWeightKg(
                currentProfile.weightKg > 0
                  ? String(currentProfile.weightKg)
                  : weightKg
              );
              setHeightCm(
                currentProfile.heightCm > 0
                  ? String(currentProfile.heightCm)
                  : heightCm
              );
              setWaistCm(
                currentProfile.waistCm > 0
                  ? String(currentProfile.waistCm)
                  : waistCm
              );
              setHipCm(
                currentProfile.hipCm > 0 ? String(currentProfile.hipCm) : hipCm
              );
              setShowAddForm((v) => !v);
            }}
            className={`min-h-[44px] px-4 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
              showAddForm
                ? 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-transparent text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0]/70 dark:hover:bg-[#1E2C23]'
                : 'bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF]'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{showAddForm ? 'Close' : 'Add Dated Entry'}</span>
          </button>
        </div>
      </div>

      {/* Expandable Manual Entry Form */}
      {showAddForm && (
        <form
          onSubmit={handleSaveEntry}
          className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8]">
              Add a dated measurement
            </h3>
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
              Stored in metric (kg / cm)
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <label className="block space-y-1.5 col-span-2 sm:col-span-1">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Date
              </span>
              <input
                type="date"
                required
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] font-mono text-xs text-[#343B35] dark:text-[#F2F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Weight (kg)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={20}
                max={300}
                step="0.1"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="72.5"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] font-mono text-xs text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/50 dark:placeholder:text-[#A9B7AA]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Height (cm)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={90}
                max={240}
                step="0.5"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                placeholder="175"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] font-mono text-xs text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/50 dark:placeholder:text-[#A9B7AA]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Waist (cm)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={40}
                max={200}
                step="0.5"
                value={waistCm}
                onChange={(e) => setWaistCm(e.target.value)}
                placeholder="81"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] font-mono text-xs text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/50 dark:placeholder:text-[#A9B7AA]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Hip (cm)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={40}
                max={220}
                step="0.5"
                value={hipCm}
                onChange={(e) => setHipCm(e.target.value)}
                placeholder="96"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] font-mono text-xs text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/50 dark:placeholder:text-[#A9B7AA]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>
            <label className="block space-y-1.5 col-span-2 lg:col-span-1">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Notes
              </span>
              <input
                type="text"
                maxLength={120}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Morning check-in"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-xs text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/50 dark:placeholder:text-[#A9B7AA]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[48px] px-5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-offset-[#132018] dark:focus-visible:ring-[#91AD94]"
            >
              Save Measurement Record
            </button>
          </div>
        </form>
      )}

      {/* Calm Trend Canvas */}
      <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-6 space-y-5">
        {/* Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div
            role="group"
            aria-label="Chart metric"
            className="inline-flex p-1 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#ECEAE0]/70 dark:bg-[#1E2C23] self-start"
          >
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
                aria-pressed={chartMetric === m.id}
                onClick={() => {
                  setChartMetric(m.id);
                  setSelectedPointKey(null);
                }}
                className={`min-h-[44px] px-4 rounded-full text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                  chartMetric === m.id
                    ? 'bg-[#284B38] text-[#F6F5EF]'
                    : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Measurement history range"
            className="inline-flex p-1 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#ECEAE0]/70 dark:bg-[#1E2C23] self-start sm:self-auto"
          >
            {(['1M', '3M', '6M', '12M'] as TimeWindow[]).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={timeWindow === w}
                onClick={() => {
                  setTimeWindow(w);
                  setSelectedPointKey(null);
                }}
                className={`min-h-[44px] px-3.5 rounded-full text-xs font-mono font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                  timeWindow === w
                    ? 'bg-[#FAF9F5] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] border border-[#DEDCCF] dark:border-[#2A3F32]'
                    : 'border border-transparent text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        {/* Hairline Summary Readout */}
        <div className="grid grid-cols-3 divide-x divide-[#DEDCCF] dark:divide-[#24352B] py-3 border-y border-[#DEDCCF] dark:border-[#24352B]">
          <div className="pr-3 sm:pr-5">
            <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
              Latest {metricLabel}
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg sm:text-2xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
              {latestPoint
                ? `${formatMetricValue(chartMetric, latestPoint.value)}${metricUnit}`
                : '--'}
            </div>
          </div>

          <div className="px-3 sm:px-5">
            <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
              Net Change
            </div>
            {deltaSummary ? (
              <div
                className={`mt-1 font-mono tabular-nums text-lg sm:text-2xl font-medium flex items-center gap-1 ${
                  deltaSummary.diff < 0
                    ? 'text-[#284B38] dark:text-[#A8C2AA]'
                    : deltaSummary.diff > 0
                    ? 'text-[#7E622B] dark:text-[#DBC189]'
                    : 'text-[#525F54] dark:text-[#A9B7AA]'
                }`}
              >
                <span>
                  {deltaSummary.diff > 0
                    ? `+${deltaSummary.diff}`
                    : deltaSummary.diff}
                </span>
                {deltaSummary.diff < 0 ? (
                  <TrendingDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : deltaSummary.diff > 0 ? (
                  <TrendingUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Minus className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
              </div>
            ) : (
              <div className="mt-1 font-mono text-lg sm:text-2xl font-medium text-[#525F54] dark:text-[#A9B7AA]">
                --
              </div>
            )}
          </div>

          <div className="pl-3 sm:pl-5">
            <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
              Check-Ins
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg sm:text-2xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
              {filteredLogs.length}
            </div>
          </div>
        </div>

        {/* SVG Trend Chart */}
        {svgGeometry && chartSeries.length > 0 ? (
          <div className="space-y-2">
            <svg
              viewBox={`0 0 ${svgGeometry.width} ${svgGeometry.height}`}
              className="w-full h-44 sm:h-48 overflow-visible"
              role="img"
              aria-label={`${metricLabel} trend chart over the last ${timeWindow}`}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#78977B" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#78977B" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Minimal horizontal hairlines & Y ticks */}
              {svgGeometry.gridLines.map((line, i) => (
                <g key={i}>
                  <line
                    x1={svgGeometry.padLeft}
                    y1={line.y}
                    x2={svgGeometry.width - svgGeometry.padRight}
                    y2={line.y}
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray={i === 1 ? '3 4' : undefined}
                    className="text-[#DEDCCF] dark:text-[#24352B]"
                  />
                  <text
                    x={svgGeometry.padLeft - 8}
                    y={line.y + 3.5}
                    textAnchor="end"
                    className="fill-[#525F54] dark:fill-[#A9B7AA] font-mono text-[10px]"
                  >
                    {formatMetricValue(chartMetric, line.value)}
                  </text>
                </g>
              ))}

              {/* Soft sage gradient area */}
              {svgGeometry.areaPath && (
                <path d={svgGeometry.areaPath} fill={`url(#${gradientId})`} />
              )}

              {/* Primary forest / sage curve */}
              {svgGeometry.coords.length > 1 && (
                <path
                  d={svgGeometry.linePath}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-[#284B38] dark:text-[#91AD94]"
                />
              )}

              {/* X-axis date labels */}
              {svgGeometry.xLabels.map((lbl, idx) => (
                <text
                  key={`${lbl.dateKey}-${lbl.anchor}-${idx}`}
                  x={lbl.x}
                  y={svgGeometry.height - 8}
                  textAnchor={lbl.anchor}
                  className="fill-[#525F54] dark:fill-[#A9B7AA] font-mono text-[10px]"
                >
                  {formatAxisDate(lbl.dateKey, spansMultipleYears)}
                </text>
              ))}

              {/* Data point markers (tappable / focusable) */}
              {svgGeometry.coords.map((pt) => {
                const isSelected = selectedPointKey === pt.pointKey;
                return (
                  <g
                    key={pt.pointKey}
                    role="button"
                    tabIndex={0}
                    aria-label={`${formatRowDate(pt.dateKey)}: ${formatMetricValue(chartMetric, pt.value)}${metricUnit}`}
                    onClick={() =>
                      setSelectedPointKey((prev) =>
                        prev === pt.pointKey ? null : pt.pointKey
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedPointKey((prev) =>
                          prev === pt.pointKey ? null : pt.pointKey
                        );
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? '5.5' : '4'}
                      className={
                        isSelected
                          ? 'fill-[#284B38] dark:fill-[#F2F0E8] stroke-[#78977B] dark:stroke-[#91AD94]'
                          : 'fill-[#FAF9F5] dark:fill-[#132018] stroke-[#284B38] dark:stroke-[#91AD94]'
                      }
                      strokeWidth="2"
                    />
                  </g>
                );
              })}
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
              {activePoint ? (
                <span className="font-medium text-[#343B35] dark:text-[#F2F0E8]">
                  {formatRowDate(activePoint.dateKey)}
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">
                    {formatMetricValue(chartMetric, activePoint.value)}
                    {metricUnit}
                  </span>
                </span>
              ) : (
                <span>
                  {deltaSummary
                    ? `${formatMetricValue(chartMetric, deltaSummary.first.value)}${metricUnit} to ${formatMetricValue(chartMetric, deltaSummary.last.value)}${metricUnit}`
                    : `Since ${formatRowDate(cutoffDateKey)}`}
                </span>
              )}
              <span className="font-mono">
                {activePoint ? 'Tap point again to clear' : `Last ${timeWindow}`}
              </span>
            </div>
          </div>
        ) : (
          <div className="py-10 text-center text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] max-w-md mx-auto">
            Log your first dated measurement — or tap{' '}
            <span className="font-medium text-[#343B35] dark:text-[#F2F0E8]">
              Log Today&apos;s Snapshot
            </span>{' '}
            after saving your metrics — to plot your {timeWindow} curve.
          </div>
        )}
      </div>

      {/* Clean Hairline History List */}
      {newestFirstLogs.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
              Recorded Snapshots ({newestFirstLogs.length})
            </h3>
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
              Newest first
            </span>
          </div>

          <ul
            role="list"
            className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]"
          >
            {newestFirstLogs.map((log, idx) => (
              <li
                key={log.logId || `${log.dateKey}-${idx}`}
                className="py-3.5 flex items-start sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-3 sm:items-center">
                  <div className="sm:col-span-3 flex items-baseline justify-between sm:block gap-2">
                    <span className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] whitespace-nowrap">
                      {formatRowDate(log.dateKey)}
                    </span>
                    <span className="sm:hidden font-mono tabular-nums text-sm font-medium text-[#343B35] dark:text-[#F2F0E8]">
                      {log.weightKg > 0 ? `${log.weightKg} kg` : '—'}
                    </span>
                  </div>

                  <div className="hidden sm:block sm:col-span-2 font-mono tabular-nums text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] whitespace-nowrap">
                    {log.weightKg > 0 ? `${log.weightKg} kg` : '—'}
                  </div>

                  <div className="sm:col-span-3 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                    <span>
                      W {log.waistCm > 0 ? `${log.waistCm}` : '—'} / H{' '}
                      {log.hipCm > 0 ? `${log.hipCm} cm` : '—'}
                    </span>
                  </div>

                  <div className="sm:col-span-2 flex items-center gap-3 text-xs font-mono tabular-nums text-[#343B35] dark:text-[#F2F0E8] whitespace-nowrap">
                    <span>
                      <span className="text-[#525F54] dark:text-[#A9B7AA] font-sans mr-1">
                        BMI
                      </span>
                      {log.bmi > 0 ? log.bmi.toFixed(1) : '—'}
                    </span>
                    <span>
                      <span className="text-[#525F54] dark:text-[#A9B7AA] font-sans mr-1">
                        WHR
                      </span>
                      {log.whr > 0 ? log.whr.toFixed(2) : '—'}
                    </span>
                  </div>

                  {log.notes ? (
                    <div className="sm:col-span-2 text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                      {log.notes}
                    </div>
                  ) : (
                    <div className="hidden sm:block sm:col-span-2 text-xs text-[#525F54]/60 dark:text-[#A9B7AA]/60">
                      —
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteLog(log.logId)}
                  aria-label={`Delete measurement on ${log.dateKey}`}
                  className="shrink-0 min-h-[44px] min-w-[44px] -mr-2 rounded-full inline-flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9] hover:bg-[#ECEAE0]/70 dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
