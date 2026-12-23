import { FormEvent, useMemo, useRef, useState } from 'react';
import {
  Check,
  Moon,
  Pencil,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateShort } from '../lib/formatters';
import {
  buildSleepLogDraft,
  createDraftFromSleepLog,
  formatSleepMinutes,
  getSleepDurationSourceLabel,
  getSleepSourceLabel,
  SleepFormDraft,
} from '../lib/sleepFormUtils';
import {
  computeCircularBedtimeStats,
  computeElapsedMinutes,
  computeSleepEfficiencyPct,
  computeSleepStageTotals,
  DEFAULT_MANUAL_SLEEP_EFFICIENCY_FACTOR,
  estimateSleepDurationFromBedWake,
  SLEEP_MAX_AWAKENINGS_COUNT,
  SLEEP_MAX_NOTES_LENGTH,
} from '../lib/sleepUtils';
import { sortSleepLogsDeterministically } from '../services/stage12SyncCore';
import type { SleepLogSyncStatus } from '../services/cloudSync';
import type { SleepLog } from '../types/telemetry';

export interface SleepDeleteResult {
  status: 'deleted_cloud' | 'pending' | 'failed';
  message: string;
}

interface SleepTrackingCardProps {
  selectedDate: string;
  sleepLogs: SleepLog[];
  sleepSyncStates: Record<string, SleepLogSyncStatus>;
  isOnline?: boolean;
  sageAuthState?: 'verified' | 'signin' | 'unverified';
  onAddSleepLog: (
    entry: Omit<SleepLog, 'sleepId' | 'ownerId'>
  ) => { ok: true } | { ok: false; error: string };
  onUpdateSleepLog: (
    entry: SleepLog
  ) => { ok: true } | { ok: false; error: string };
  onDeleteSleepLog: (sleepId: string) => void | Promise<SleepDeleteResult>;
  onRetrySleepLogSync?: (sleepId: string) => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/70 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]';

const QUALITY_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Okay',
  4: 'Good',
  5: 'Restful',
};

function makeDefaultDraft(dateKey: string, isNap: boolean): SleepFormDraft {
  return {
    dateKey,
    bedtimeHHMM: isNap ? '13:30' : '23:00',
    wakeTimeHHMM: isNap ? '14:15' : '07:00',
    durationMode: 'estimate',
    manualHours: isNap ? '0' : '7',
    manualMinutes: isNap ? '40' : '12',
    isNap,
    qualityRating: null,
    awakeningsCount: '',
    notes: '',
    source: 'manual',
  };
}

export function SleepTrackingCard({
  selectedDate,
  sleepLogs,
  sleepSyncStates,
  isOnline = true,
  sageAuthState = 'verified',
  onAddSleepLog,
  onUpdateSleepLog,
  onDeleteSleepLog,
  onRetrySleepLogSync,
}: SleepTrackingCardProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [addDraft, setAddDraft] = useState<SleepFormDraft>(() =>
    makeDefaultDraft(selectedDate, false)
  );
  const [addError, setAddError] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const [filterMode, setFilterMode] = useState<'all' | 'selected'>('all');
  const [editingSleepId, setEditingSleepId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<SleepFormDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const deleteFeedbackSeqRef = useRef(0);

  const sortedLogs = useMemo(
    () => sortSleepLogsDeterministically(sleepLogs),
    [sleepLogs]
  );

  const selectedDayLogs = useMemo(
    () => sortedLogs.filter((l) => l.dateKey === selectedDate),
    [sortedLogs, selectedDate]
  );

  const visibleLogs = filterMode === 'selected' ? selectedDayLogs : sortedLogs;

  const selectedDaySummary = useMemo(() => {
    const overnight = selectedDayLogs.filter((l) => !l.isNap);
    const naps = selectedDayLogs.filter((l) => l.isNap);
    const totalSleepMin = selectedDayLogs.reduce(
      (sum, l) => sum + l.durationMinutes,
      0
    );
    const totalBedMin = selectedDayLogs.reduce(
      (sum, l) => sum + l.timeInBedMinutes,
      0
    );
    const efficiencyPct =
      totalBedMin > 0
        ? computeSleepEfficiencyPct(totalSleepMin, totalBedMin)
        : null;
    return {
      count: selectedDayLogs.length,
      overnightMin: overnight.reduce((s, l) => s + l.durationMinutes, 0),
      napMin: naps.reduce((s, l) => s + l.durationMinutes, 0),
      totalSleepMin,
      totalBedMin,
      efficiencyPct,
    };
  }, [selectedDayLogs]);

  const recentOvernightStats = useMemo(() => {
    const overnight = sortedLogs.filter((l) => !l.isNap).slice(0, 7);
    if (overnight.length === 0) return null;
    const avgDurationMin = Math.round(
      overnight.reduce((sum, l) => sum + l.durationMinutes, 0) / overnight.length
    );
    const bedtimeStats = computeCircularBedtimeStats(
      overnight.map((l) => l.bedtimeHHMM)
    );
    return {
      nights: overnight.length,
      avgDurationMin,
      avgBedtimeHHMM: bedtimeStats?.meanHHMM ?? null,
    };
  }, [sortedLogs]);

  const previewTimeInBed = (draft: SleepFormDraft) =>
    computeElapsedMinutes(draft.bedtimeHHMM, draft.wakeTimeHHMM);

  const previewEstimate = (draft: SleepFormDraft) => {
    const elapsed = previewTimeInBed(draft);
    if (elapsed === null || elapsed < 1) return null;
    return estimateSleepDurationFromBedWake(elapsed);
  };

  const openAddForm = () => {
    setAddDraft(makeDefaultDraft(selectedDate, false));
    setAddError(null);
    setFeedbackNotice(null);
    setShowAddForm(true);
  };

  const handleToggleAddType = (isNap: boolean) => {
    setAddDraft((prev) => ({
      ...prev,
      isNap,
      bedtimeHHMM: isNap ? '13:30' : '23:00',
      wakeTimeHHMM: isNap ? '14:15' : '07:00',
      manualHours: isNap ? '0' : '7',
      manualMinutes: isNap ? '40' : '12',
    }));
    setAddError(null);
  };

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    const built = buildSleepLogDraft({
      draft: addDraft,
      sleepId: 'slp_preview',
      ownerId: 'preview-owner',
    });
    if (!built.ok) {
      setAddError(built.error);
      return;
    }
    const { sleepId: _id, ownerId: _owner, ...entry } = built.record;
    const result = onAddSleepLog(entry);
    if (!result.ok) {
      setAddError(result.error);
      return;
    }
    setAddError(null);
    setShowAddForm(false);
    setFeedbackNotice(
      !isOnline
        ? 'Sleep record saved on this device. It will sync when you reconnect.'
        : sageAuthState === 'signin'
        ? 'Sleep record saved on this device. Sign in to sync across devices.'
        : sageAuthState === 'unverified'
        ? 'Sleep record saved on this device. Verify your email to sync to the cloud.'
        : 'Sleep record saved.'
    );
  };

  const startEdit = (log: SleepLog) => {
    setEditingSleepId(log.sleepId);
    setEditDraft(createDraftFromSleepLog(log));
    setEditError(null);
    setConfirmDeleteId(null);
  };

  const handleEditSubmit = (e: FormEvent, original: SleepLog) => {
    e.preventDefault();
    if (!editDraft) return;
    const built = buildSleepLogDraft({
      draft: editDraft,
      sleepId: original.sleepId,
      ownerId: original.ownerId,
    });
    if (!built.ok) {
      setEditError(built.error);
      return;
    }
    const result = onUpdateSleepLog(built.record);
    if (!result.ok) {
      setEditError(result.error);
      return;
    }
    setEditingSleepId(null);
    setEditDraft(null);
    setEditError(null);
    setFeedbackNotice(
      !isOnline
        ? 'Update saved on this device. It will sync when you reconnect.'
        : 'Sleep record updated.'
    );
  };

  const renderSyncBadge = (sleepId: string) => {
    const sync = sleepSyncStates[sleepId];
    if (!sync) return null;
    if (sync.state === 'synced') {
      return (
        <span className="text-[11px] font-medium text-[#284B38] dark:text-[#A8C2AA] shrink-0 whitespace-nowrap">
          Synced
        </span>
      );
    }
    if (sync.state === 'pending') {
      return (
        <span
          className="text-[11px] font-medium text-[#7E622B] dark:text-[#DBC189] shrink-0 whitespace-nowrap"
          title={sync.error}
        >
          Sync pending
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8F3F3F] dark:text-[#E2A9A9] shrink-0"
        title={sync.error}
      >
        <span>Sync failed</span>
        {onRetrySleepLogSync && (
          <button
            type="button"
            onClick={() => onRetrySleepLogSync(sleepId)}
            className="min-h-[44px] px-2 inline-flex items-center underline font-semibold hover:text-[#6E2D2D] dark:hover:text-[#F0CACA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F3F3F] rounded-full"
          >
            Retry
          </button>
        )}
      </span>
    );
  };

  const renderDraftFields = (
    draft: SleepFormDraft,
    setDraft: (updater: (prev: SleepFormDraft) => SleepFormDraft) => void,
    isEdit: boolean
  ) => {
    const elapsed = previewTimeInBed(draft);
    const est = previewEstimate(draft);
    const isWearable = draft.source && draft.source !== 'manual';

    return (
      <div className="space-y-4">
        {/* Type toggle */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Sleep entry type">
          <button
            type="button"
            onClick={() =>
              isEdit
                ? setDraft((prev) => ({ ...prev, isNap: false }))
                : handleToggleAddType(false)
            }
            aria-pressed={!draft.isNap}
            className={`min-h-[44px] px-4 py-2 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${FOCUS_RING} ${
              !draft.isNap
                ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            Overnight sleep
          </button>
          <button
            type="button"
            onClick={() =>
              isEdit
                ? setDraft((prev) => ({ ...prev, isNap: true }))
                : handleToggleAddType(true)
            }
            aria-pressed={draft.isNap}
            className={`min-h-[44px] px-4 py-2 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${FOCUS_RING} ${
              draft.isNap
                ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            Nap
          </button>
        </div>

        {/* Date, Bedtime, Wake time */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] mb-1">
              {draft.isNap ? 'Nap date' : 'Wake-up date'}
            </label>
            <input
              type="date"
              required
              value={draft.dateKey}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, dateKey: e.target.value }))
              }
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] mb-1">
              Bedtime
            </label>
            <input
              type="time"
              required
              value={draft.bedtimeHHMM}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, bedtimeHHMM: e.target.value }))
              }
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] mb-1">
              Wake-up time
            </label>
            <input
              type="time"
              required
              value={draft.wakeTimeHHMM}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, wakeTimeHHMM: e.target.value }))
              }
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
          {draft.isNap
            ? 'Naps are saved under the date the nap took place.'
            : 'Overnight sleep is saved under the date you woke up.'}
          {elapsed !== null && elapsed > 0
            ? ` · Time in bed: ${formatSleepMinutes(elapsed)}`
            : elapsed === 0
            ? ' · Bedtime and wake-up time cannot be identical.'
            : ''}
        </p>

        {/* Duration mode */}
        <div className="space-y-2.5">
          <div className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
            Sleep duration
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sleep duration mode">
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({ ...prev, durationMode: 'estimate' }))
              }
              aria-pressed={draft.durationMode === 'estimate'}
              className={`min-h-[44px] px-3.5 py-2 rounded-full border text-xs font-medium transition-colors ${FOCUS_RING} ${
                draft.durationMode === 'estimate'
                  ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                  : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
              }`}
            >
              Estimate from bed/wake
            </button>
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => {
                  const estMin = previewEstimate(prev)?.durationMinutes;
                  return {
                    ...prev,
                    durationMode: 'manual',
                    manualHours:
                      prev.manualHours || (estMin ? String(Math.floor(estMin / 60)) : '7'),
                    manualMinutes:
                      prev.manualMinutes || (estMin ? String(estMin % 60) : '0'),
                  };
                })
              }
              aria-pressed={draft.durationMode === 'manual'}
              className={`min-h-[44px] px-3.5 py-2 rounded-full border text-xs font-medium transition-colors ${FOCUS_RING} ${
                draft.durationMode === 'manual'
                  ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                  : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
              }`}
            >
              Enter my own duration
            </button>
          </div>

          {draft.durationMode === 'estimate' ? (
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#0D1611] px-3 py-2.5">
              {est
                ? `Estimated asleep: ${formatSleepMinutes(est.durationMinutes)} (${Math.round(
                    DEFAULT_MANUAL_SLEEP_EFFICIENCY_FACTOR * 100
                  )}% of ${formatSleepMinutes(est.timeInBedMinutes)} in bed). Tagged honestly as estimated.`
                : 'Choose valid bedtime and wake-up times to calculate an estimate.'}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 max-w-xs">
              <div>
                <label className="block text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] mb-1">
                  Hours asleep
                </label>
                <input
                  type="number"
                  min={0}
                  max={24}
                  step={1}
                  inputMode="numeric"
                  value={draft.manualHours}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, manualHours: e.target.value }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] mb-1">
                  Minutes
                </label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  step={1}
                  inputMode="numeric"
                  value={draft.manualMinutes}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, manualMinutes: e.target.value }))
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          )}
          {isWearable && draft.source && (
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              Original source preserved: {getSleepSourceLabel(draft.source)}.
            </p>
          )}
        </div>

        {/* Quality rating (optional) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
              Sleep quality (optional)
            </span>
            {draft.qualityRating !== null && (
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({ ...prev, qualityRating: null }))
                }
                className="text-xs text-[#525F54] dark:text-[#A9B7AA] underline min-h-[44px] px-2 inline-flex items-center"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sleep quality rating">
            {[1, 2, 3, 4, 5].map((rating) => {
              const active = draft.qualityRating === rating;
              return (
                <button
                  key={rating}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      qualityRating: prev.qualityRating === rating ? null : rating,
                    }))
                  }
                  aria-pressed={active}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${FOCUS_RING} ${
                    active
                      ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                      : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
                  }`}
                >
                  {rating} · {QUALITY_LABELS[rating]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Awakenings & Notes (optional) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] mb-1">
              Awakenings (optional)
            </label>
            <input
              type="number"
              min={0}
              max={SLEEP_MAX_AWAKENINGS_COUNT}
              step={1}
              inputMode="numeric"
              placeholder="e.g. 1"
              value={draft.awakeningsCount}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  awakeningsCount: e.target.value,
                }))
              }
              className={INPUT_CLASS}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] mb-1">
              Notes (optional · {draft.notes.length}/{SLEEP_MAX_NOTES_LENGTH})
            </label>
            <input
              type="text"
              maxLength={SLEEP_MAX_NOTES_LENGTH}
              placeholder="How rested did you feel?"
              value={draft.notes}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, notes: e.target.value }))
              }
              className={INPUT_CLASS}
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Summary Header Card */}
      <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-[#1E2A22] dark:text-[#F2F0E8] tracking-tight">
              Sleep Tracking
            </h2>
            <p className="text-sm text-[#525F54] dark:text-[#A9B7AA]">
              Log overnight sleep and naps for {formatDateShort(selectedDate)} or past dates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => (showAddForm ? setShowAddForm(false) : openAddForm())}
            className={`min-h-[44px] px-4 py-2 rounded-full text-sm font-medium inline-flex items-center gap-2 transition-colors ${FOCUS_RING} ${
              showAddForm
                ? 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F1EFE6] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]'
                : 'bg-[#284B38] hover:bg-[#1F3B2C] text-[#F6F5EF] dark:bg-[#78977B] dark:hover:bg-[#6A8A6D] dark:text-[#0D1611]'
            }`}
          >
            {showAddForm ? (
              <>
                <X className="w-4 h-4" aria-hidden="true" />
                Close form
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" aria-hidden="true" />
                Log sleep
              </>
            )}
          </button>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-4">
            <div className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
              {formatDateShort(selectedDate)} total
            </div>
            <div className="mt-1 text-2xl font-semibold text-[#1E2A22] dark:text-[#F2F0E8] tabular-nums">
              {selectedDaySummary.count > 0
                ? formatSleepMinutes(selectedDaySummary.totalSleepMin)
                : 'No sleep logged'}
            </div>
            {selectedDaySummary.count > 0 && (
              <div className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                Night{' '}
                {selectedDaySummary.overnightMin > 0
                  ? formatSleepMinutes(selectedDaySummary.overnightMin)
                  : '—'}{' '}
                · Nap{' '}
                {selectedDaySummary.napMin > 0
                  ? formatSleepMinutes(selectedDaySummary.napMin)
                  : '—'}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-4">
            <div className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
              Time in bed & efficiency
            </div>
            <div className="mt-1 text-2xl font-semibold text-[#1E2A22] dark:text-[#F2F0E8] tabular-nums">
              {selectedDaySummary.count > 0
                ? formatSleepMinutes(selectedDaySummary.totalBedMin)
                : '—'}
            </div>
            <div className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
              {selectedDaySummary.efficiencyPct !== null
                ? `${selectedDaySummary.efficiencyPct}% efficiency`
                : 'Logged sessions only'}
            </div>
          </div>

          <div className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-4">
            <div className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
              {recentOvernightStats
                ? `Avg of ${recentOvernightStats.nights} recent overnight session${recentOvernightStats.nights === 1 ? '' : 's'}`
                : 'Recent overnight avg'}
            </div>
            <div className="mt-1 text-2xl font-semibold text-[#1E2A22] dark:text-[#F2F0E8] tabular-nums">
              {recentOvernightStats
                ? formatSleepMinutes(recentOvernightStats.avgDurationMin)
                : '—'}
            </div>
            <div className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
              {recentOvernightStats?.avgBedtimeHHMM
                ? `Up to 7 latest logged overnight · Avg bedtime ${recentOvernightStats.avgBedtimeHHMM}`
                : 'Log overnight sleep to see session averages'}
            </div>
          </div>
        </div>

        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
          Naps count toward your daily sleep total and are excluded from overnight duration and bedtime averages.
        </p>

        {/* Status banner */}
        {(!isOnline || sageAuthState !== 'verified') && (
          <p className="text-xs text-[#7E622B] dark:text-[#DBC189]">
            {!isOnline
              ? 'Offline mode — sleep records stay saved on this device and sync automatically when connectivity returns.'
              : sageAuthState === 'signin'
              ? 'Sleep records stay saved on this device. Sign in to sync them across devices.'
              : 'Verify your email to sync sleep records to the cloud database.'}
          </p>
        )}

        {feedbackNotice && (
          <div
            role="status"
            className="rounded-xl border border-[#284B38]/25 bg-[#284B38]/8 dark:border-[#78977B]/35 dark:bg-[#78977B]/12 px-3.5 py-2.5 text-xs font-medium text-[#284B38] dark:text-[#C8DFCA] flex items-center justify-between gap-2"
          >
            <span>{feedbackNotice}</span>
            <button
              type="button"
              onClick={() => setFeedbackNotice(null)}
              aria-label="Dismiss notice"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full hover:bg-[#284B38]/10"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Add form */}
        {showAddForm && (
          <form
            onSubmit={handleAddSubmit}
            className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-4 sm:p-5 space-y-4"
          >
            <div className="text-sm font-semibold text-[#1E2A22] dark:text-[#F2F0E8]">
              Add sleep record
            </div>

            {renderDraftFields(
              addDraft,
              (updater) => setAddDraft((prev) => updater(prev)),
              false
            )}

            {addError && (
              <p
                role="alert"
                className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9]"
              >
                {addError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                className={`min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3B2C] text-[#F6F5EF] dark:bg-[#78977B] dark:hover:bg-[#6A8A6D] dark:text-[#0D1611] text-sm font-medium inline-flex items-center gap-2 transition-colors ${FOCUS_RING}`}
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                Save sleep record
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setAddError(null);
                }}
                className={`min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B] transition-colors ${FOCUS_RING}`}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Sleep History List */}
      <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#1E2A22] dark:text-[#F2F0E8]">
              Sleep History
            </h3>
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              {sortedLogs.length} record{sortedLogs.length === 1 ? '' : 's'} stored
            </p>
          </div>

          <div className="flex gap-2" role="group" aria-label="Filter sleep history">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              aria-pressed={filterMode === 'all'}
              className={`min-h-[44px] px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${FOCUS_RING} ${
                filterMode === 'all'
                  ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                  : 'border-[#DEDCCF] dark:border-[#2A3F32] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
              }`}
            >
              All ({sortedLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('selected')}
              aria-pressed={filterMode === 'selected'}
              className={`min-h-[44px] px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${FOCUS_RING} ${
                filterMode === 'selected'
                  ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                  : 'border-[#DEDCCF] dark:border-[#2A3F32] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
              }`}
            >
              {formatDateShort(selectedDate)} ({selectedDayLogs.length})
            </button>
          </div>
        </div>

        {visibleLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF]/60 dark:bg-[#0D1611]/60 p-8 text-center space-y-2">
            <Moon
              className="w-7 h-7 mx-auto text-[#525F54]/70 dark:text-[#A9B7AA]/70"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-[#1E2A22] dark:text-[#F2F0E8]">
              {filterMode === 'selected'
                ? `No sleep recorded for ${formatDateShort(selectedDate)}`
                : 'No sleep records yet'}
            </p>
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              Tap &ldquo;Log sleep&rdquo; to record last night or a daytime nap.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {visibleLogs.map((log) => {
              const isEditing = editingSleepId === log.sleepId && editDraft !== null;
              const isConfirmingDelete = confirmDeleteId === log.sleepId;
              const eff = computeSleepEfficiencyPct(
                log.durationMinutes,
                log.timeInBedMinutes
              );
              const stageTotals = computeSleepStageTotals(log.stages);

              if (isEditing && editDraft) {
                return (
                  <li
                    key={log.sleepId}
                    className="rounded-xl border border-[#284B38]/40 dark:border-[#78977B]/50 bg-[#F6F5EF] dark:bg-[#0D1611] p-4"
                  >
                    <form
                      onSubmit={(e) => handleEditSubmit(e, log)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingSleepId(null);
                          setEditDraft(null);
                          setEditError(null);
                        }
                      }}
                      className="space-y-4"
                    >
                      <div className="text-sm font-semibold text-[#1E2A22] dark:text-[#F2F0E8]">
                        Edit sleep record
                      </div>
                      {renderDraftFields(
                        editDraft,
                        (updater) =>
                          setEditDraft((prev) => (prev ? updater(prev) : prev)),
                        true
                      )}
                      {editError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9]"
                        >
                          {editError}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className={`min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3B2C] text-[#F6F5EF] dark:bg-[#78977B] dark:hover:bg-[#6A8A6D] dark:text-[#0D1611] text-xs font-medium inline-flex items-center gap-1.5 ${FOCUS_RING}`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Save changes
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSleepId(null);
                            setEditDraft(null);
                            setEditError(null);
                          }}
                          className={`min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] ${FOCUS_RING}`}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  </li>
                );
              }

              return (
                <li
                  key={log.sleepId}
                  className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#1E2A22] dark:text-[#F2F0E8] tabular-nums">
                          {formatSleepMinutes(log.durationMinutes)}
                        </span>
                        <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                          {log.isNap ? 'Nap' : 'Overnight'} · {formatDateShort(log.dateKey)}
                        </span>
                        {renderSyncBadge(log.sleepId)}
                      </div>
                      <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                        {log.bedtimeHHMM} → {log.wakeTimeHHMM} · {formatSleepMinutes(log.timeInBedMinutes)} in bed
                        {eff !== null ? ` · ${eff}% efficiency` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const seq = ++deleteFeedbackSeqRef.current;
                              setConfirmDeleteId(null);
                              const maybePromise = onDeleteSleepLog(log.sleepId);
                              if (
                                maybePromise &&
                                typeof (maybePromise as Promise<SleepDeleteResult>).then ===
                                  'function'
                              ) {
                                if (!isOnline) {
                                  setFeedbackNotice(
                                    'Deleted on this device while offline. Cloud deletion is pending reconnection.'
                                  );
                                } else if (sageAuthState === 'signin') {
                                  setFeedbackNotice(
                                    'Sleep record deleted on this device. Sign in to sync across devices.'
                                  );
                                } else if (sageAuthState === 'unverified') {
                                  setFeedbackNotice(
                                    'Sleep record deleted on this device. Verify your email to sync this deletion.'
                                  );
                                } else {
                                  setFeedbackNotice(
                                    'Deleted on this device — confirming cloud deletion…'
                                  );
                                }
                                void (maybePromise as Promise<SleepDeleteResult>).then(
                                  (res) => {
                                    if (deleteFeedbackSeqRef.current !== seq) return;
                                    setFeedbackNotice(res.message);
                                  }
                                );
                              } else {
                                setFeedbackNotice(
                                  !isOnline
                                    ? 'Deleted on this device while offline. Cloud deletion is pending reconnection.'
                                    : sageAuthState === 'signin'
                                    ? 'Sleep record deleted on this device. Sign in to sync across devices.'
                                    : sageAuthState === 'unverified'
                                    ? 'Sleep record deleted on this device. Verify your email to sync this deletion.'
                                    : 'Deletion requested — pending cloud confirmation.'
                                );
                              }
                            }}
                            className={`min-h-[44px] px-3 rounded-full bg-[#8F3F3F] text-white text-xs font-medium hover:bg-[#763232] ${FOCUS_RING}`}
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className={`min-h-[44px] px-3 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] ${FOCUS_RING}`}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(log)}
                            aria-label={`Edit sleep record from ${formatDateShort(log.dateKey)}`}
                            className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#E9E6DA] dark:hover:bg-[#1B2B21] ${FOCUS_RING}`}
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(log.sleepId)}
                            aria-label={`Delete sleep record from ${formatDateShort(log.dateKey)}`}
                            className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-[#8F3F3F] dark:text-[#E2A9A9] hover:bg-[#8F3F3F]/10 ${FOCUS_RING}`}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Honest provenance & optional metadata */}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    <span>
                      {getSleepSourceLabel(log.source)} ·{' '}
                      {getSleepDurationSourceLabel(log.durationSource)}
                    </span>
                    {typeof log.qualityRating === 'number' && (
                      <span>
                        Quality: {log.qualityRating}/5 ({QUALITY_LABELS[log.qualityRating] ?? ''})
                      </span>
                    )}
                    {typeof log.awakeningsCount === 'number' && (
                      <span>
                        Awakenings: {log.awakeningsCount}
                      </span>
                    )}
                  </div>

                  {stageTotals.hasStages && log.stages && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                      {typeof log.stages.deepMin === 'number' && (
                        <span>Deep {formatSleepMinutes(log.stages.deepMin)}</span>
                      )}
                      {typeof log.stages.remMin === 'number' && (
                        <span>REM {formatSleepMinutes(log.stages.remMin)}</span>
                      )}
                      {typeof log.stages.lightMin === 'number' && (
                        <span>Light {formatSleepMinutes(log.stages.lightMin)}</span>
                      )}
                      {typeof log.stages.awakeMin === 'number' && (
                        <span>Awake {formatSleepMinutes(log.stages.awakeMin)}</span>
                      )}
                    </div>
                  )}

                  {log.notes && (
                    <p className="text-xs text-[#343B35] dark:text-[#D5DDD5] whitespace-pre-wrap">
                      {log.notes}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
