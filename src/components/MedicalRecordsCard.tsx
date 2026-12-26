import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  HeartPulse,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  computeMedicalFluidModifiers,
  DEFAULT_MEDICAL_RECORD,
  hasMedicalRecordData,
  MEDICAL_RECORD_LIMITS,
  PRIMARY_MEDICAL_RECORD_ID,
  sanitizeMedicalRecordFields,
} from '../lib/medicalRecords';
import type {
  GlycemicStatus,
  KidneyStage,
  LiverStatus,
  MedicalRecord,
} from '../types/telemetry';

export interface MedicalRecordActionResult {
  ok: boolean;
  message: string;
}

interface MedicalRecordsCardProps {
  record: MedicalRecord;
  sageAuthState?: 'verified' | 'signin' | 'unverified';
  onSaveMedicalRecord: (
    next: MedicalRecord
  ) => Promise<MedicalRecordActionResult> | MedicalRecordActionResult;
  onClearMedicalRecord: () => Promise<MedicalRecordActionResult> | MedicalRecordActionResult;
  onRequireSignIn?: () => void;
  onRequireEmailVerification?: () => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]';

const KIDNEY_STAGE_OPTIONS: { value: KidneyStage; label: string }[] = [
  { value: '', label: 'Not specified' },
  { value: 'normal', label: 'Normal kidney function (eGFR ≥ 90)' },
  { value: 'ckd_stage_1_2', label: 'Mild / Stage 1–2 (eGFR 60–89)' },
  { value: 'ckd_stage_3a', label: 'Moderate / Stage 3a (eGFR 45–59)' },
  { value: 'ckd_stage_3b', label: 'Moderate / Stage 3b (eGFR 30–44)' },
  { value: 'ckd_stage_4_5', label: 'Severe / Stage 4–5 (eGFR < 30)' },
];

const LIVER_STATUS_OPTIONS: { value: LiverStatus; label: string }[] = [
  { value: '', label: 'Not specified' },
  { value: 'normal', label: 'Normal liver clearance' },
  { value: 'mild_impairment', label: 'Mild liver impairment' },
  { value: 'moderate_or_severe', label: 'Moderate or severe liver impairment' },
];

const GLYCEMIC_OPTIONS: { value: GlycemicStatus; label: string }[] = [
  { value: '', label: 'Not specified' },
  { value: 'normal', label: 'Normal blood sugar regulation' },
  { value: 'prediabetes', label: 'Prediabetes / mild insulin resistance' },
  { value: 'diabetes', label: 'Diabetes (type 1 or type 2)' },
];

export function MedicalRecordsCard({
  record,
  sageAuthState = 'verified',
  onSaveMedicalRecord,
  onClearMedicalRecord,
  onRequireSignIn,
  onRequireEmailVerification,
}: MedicalRecordsCardProps) {
  const [egfrInput, setEgfrInput] = useState(
    record.egfrMlMin > 0 ? String(record.egfrMlMin) : ''
  );
  const [kidneyStage, setKidneyStage] = useState<KidneyStage>(record.kidneyStage);
  const [liverStatus, setLiverStatus] = useState<LiverStatus>(record.liverStatus);
  const [glycemicStatus, setGlycemicStatus] = useState<GlycemicStatus>(
    record.glycemicStatus
  );
  const [hba1cInput, setHba1cInput] = useState(
    record.hba1cPct > 0 ? String(record.hba1cPct) : ''
  );
  const [fluidCapInput, setFluidCapInput] = useState(
    record.fluidRestrictionMl > 0 ? String(record.fluidRestrictionMl) : ''
  );
  const [heartCaution, setHeartCaution] = useState<boolean>(
    Boolean(record.heartConditionFluidCaution)
  );
  const [lastLabDate, setLastLabDate] = useState(record.lastLabDate);
  const [conditionsSummary, setConditionsSummary] = useState(
    record.conditionsSummary
  );
  const [medicationsSummary, setMedicationsSummary] = useState(
    record.medicationsSummary
  );
  const [clinicalNotes, setClinicalNotes] = useState(record.clinicalNotes);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setEgfrInput(record.egfrMlMin > 0 ? String(record.egfrMlMin) : '');
    setKidneyStage(record.kidneyStage);
    setLiverStatus(record.liverStatus);
    setGlycemicStatus(record.glycemicStatus);
    setHba1cInput(record.hba1cPct > 0 ? String(record.hba1cPct) : '');
    setFluidCapInput(
      record.fluidRestrictionMl > 0 ? String(record.fluidRestrictionMl) : ''
    );
    setHeartCaution(Boolean(record.heartConditionFluidCaution));
    setLastLabDate(record.lastLabDate);
    setConditionsSummary(record.conditionsSummary);
    setMedicationsSummary(record.medicationsSummary);
    setClinicalNotes(record.clinicalNotes);
  }, [record]);

  const draftRecord = useMemo<MedicalRecord>(() => {
    const parsedEgfr = Number(egfrInput.trim());
    const parsedHbA1c = Number(hba1cInput.trim());
    const parsedCap = Number(fluidCapInput.trim());
    return sanitizeMedicalRecordFields(
      {
        recordId: record.recordId || PRIMARY_MEDICAL_RECORD_ID,
        egfrMlMin: Number.isFinite(parsedEgfr) && parsedEgfr > 0 ? parsedEgfr : 0,
        kidneyStage,
        liverStatus,
        glycemicStatus,
        hba1cPct: Number.isFinite(parsedHbA1c) && parsedHbA1c > 0 ? parsedHbA1c : 0,
        fluidRestrictionMl: Number.isFinite(parsedCap) && parsedCap > 0 ? parsedCap : 0,
        heartConditionFluidCaution: heartCaution,
        conditionsSummary,
        medicationsSummary,
        clinicalNotes,
        lastLabDate,
      },
      record.ownerId || 'local-device'
    );
  }, [
    record.recordId,
    record.ownerId,
    egfrInput,
    kidneyStage,
    liverStatus,
    glycemicStatus,
    hba1cInput,
    fluidCapInput,
    heartCaution,
    conditionsSummary,
    medicationsSummary,
    clinicalNotes,
    lastLabDate,
  ]);

  const previewModifiers = useMemo(
    () => computeMedicalFluidModifiers(draftRecord),
    [draftRecord]
  );

  const hasSavedData = useMemo(() => hasMedicalRecordData(record), [record]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (egfrInput.trim() !== '') {
      const val = Number(egfrInput.trim());
      if (
        !Number.isFinite(val) ||
        val < MEDICAL_RECORD_LIMITS.minEgfr ||
        val > MEDICAL_RECORD_LIMITS.maxEgfr
      ) {
        setFeedback({
          kind: 'error',
          text: `Enter a kidney filtration rate (eGFR) between ${MEDICAL_RECORD_LIMITS.minEgfr} and ${MEDICAL_RECORD_LIMITS.maxEgfr} mL/min/1.73m², or leave blank.`,
        });
        return;
      }
    }

    if (hba1cInput.trim() !== '') {
      const val = Number(hba1cInput.trim());
      if (
        !Number.isFinite(val) ||
        val < MEDICAL_RECORD_LIMITS.minHbA1c ||
        val > MEDICAL_RECORD_LIMITS.maxHbA1c
      ) {
        setFeedback({
          kind: 'error',
          text: `Enter an HbA1c percentage between ${MEDICAL_RECORD_LIMITS.minHbA1c}% and ${MEDICAL_RECORD_LIMITS.maxHbA1c}%, or leave blank.`,
        });
        return;
      }
    }

    if (fluidCapInput.trim() !== '') {
      const val = Number(fluidCapInput.trim());
      if (
        !Number.isFinite(val) ||
        val < MEDICAL_RECORD_LIMITS.minFluidRestrictionMl ||
        val > MEDICAL_RECORD_LIMITS.maxFluidRestrictionMl
      ) {
        setFeedback({
          kind: 'error',
          text: `Enter a clinician fluid limit between ${MEDICAL_RECORD_LIMITS.minFluidRestrictionMl} and ${MEDICAL_RECORD_LIMITS.maxFluidRestrictionMl.toLocaleString()} ml/day, or leave blank.`,
        });
        return;
      }
    }

    setSaving(true);
    try {
      const res = await onSaveMedicalRecord(draftRecord);
      setFeedback({
        kind: res.ok ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await onClearMedicalRecord();
      if (res.ok) {
        setEgfrInput('');
        setKidneyStage(DEFAULT_MEDICAL_RECORD.kidneyStage);
        setLiverStatus(DEFAULT_MEDICAL_RECORD.liverStatus);
        setGlycemicStatus(DEFAULT_MEDICAL_RECORD.glycemicStatus);
        setHba1cInput('');
        setFluidCapInput('');
        setHeartCaution(false);
        setLastLabDate('');
        setConditionsSummary('');
        setMedicationsSummary('');
        setClinicalNotes('');
      }
      setFeedback({
        kind: res.ok ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Physiological Integration Summary */}
      <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#284B38] dark:text-[#91AD94]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Private owner-only clinical context</span>
            </div>
            <h3 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
              How your records tune fluid predictions
            </h3>
            <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed max-w-2xl">
              Optional lab values such as kidney filtration rate (eGFR), liver clearance, glycemic sensitivity, or a doctor-prescribed daily fluid ceiling adjust Terra Daily&apos;s substance retention colors and hydration safety limits.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Activity
              className="w-4 h-4 mt-0.5 shrink-0 text-[#284B38] dark:text-[#91AD94]"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {previewModifiers.hasClinicalInputs
                  ? 'Active fluid concentration modifiers'
                  : 'Standard hydration baseline active'}
              </div>
              <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                {previewModifiers.cautionSummary ??
                  'No medical adjustments saved yet — Home fluid colors and daily water ranges use standard general-adult clearance assumptions.'}
              </p>
            </div>
          </div>

          {previewModifiers.dailyFluidCeilingMl !== null && (
            <div className="shrink-0 font-mono tabular-nums text-xs font-semibold text-[#1F5E82] dark:text-[#9FD0EB]">
              Max {(previewModifiers.dailyFluidCeilingMl / 1000).toFixed(2)} L/day
            </div>
          )}
        </div>

        {sageAuthState !== 'verified' && (
          <div className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F2F0E6] dark:bg-[#17261D] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              {sageAuthState === 'signin'
                ? 'Saved on this device. Sign in and verify your email if you want encrypted cloud backup.'
                : 'Saved on this device. Verify your email in Settings to sync medical records to your account.'}
            </p>
            {sageAuthState === 'signin' && onRequireSignIn ? (
              <button
                type="button"
                onClick={onRequireSignIn}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#284B38] text-[#F6F5EF] text-xs font-semibold ${FOCUS_RING}`}
              >
                Sign in
              </button>
            ) : sageAuthState === 'unverified' && onRequireEmailVerification ? (
              <button
                type="button"
                onClick={onRequireEmailVerification}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#284B38] text-[#F6F5EF] text-xs font-semibold ${FOCUS_RING}`}
              >
                Verify email
              </button>
            ) : null}
          </div>
        )}
      </section>

      {/* Structured Clinical Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* eGFR */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Kidney filtration rate · eGFR (mL/min/1.73m²)
            </span>
            <input
              type="number"
              min={MEDICAL_RECORD_LIMITS.minEgfr}
              max={MEDICAL_RECORD_LIMITS.maxEgfr}
              step={1}
              inputMode="numeric"
              placeholder="e.g. 92 (leave blank if unknown)"
              value={egfrInput}
              onChange={(e) => setEgfrInput(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] block">
              Reference: ≥ 90 normal; lower filtration slows predicted alcohol &amp; caffeine clearance in your fluid figure.
            </span>
          </label>

          {/* Kidney Stage */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Kidney function stage (if eGFR number isn&apos;t handy)
            </span>
            <select
              value={kidneyStage}
              onChange={(e) => setKidneyStage(e.target.value as KidneyStage)}
              className={INPUT_CLASS}
            >
              {KIDNEY_STAGE_OPTIONS.map((opt) => (
                <option key={opt.value || 'none'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] block">
              Exact eGFR takes precedence whenever both are entered.
            </span>
          </label>

          {/* Clinician Daily Fluid Restriction */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Clinician daily fluid limit (ml/day, optional)
            </span>
            <input
              type="number"
              min={MEDICAL_RECORD_LIMITS.minFluidRestrictionMl}
              max={MEDICAL_RECORD_LIMITS.maxFluidRestrictionMl}
              step={50}
              inputMode="numeric"
              placeholder="e.g. 1500 (leave blank if none)"
              value={fluidCapInput}
              onChange={(e) => setFluidCapInput(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] block">
              When set, Terra Daily strictly caps your daily hydration ceiling and disables &ldquo;drink more water&rdquo; nudges above your limit.
            </span>
          </label>

          {/* Heart / Fluid-Overload Caution */}
          <div className="space-y-1.5 flex flex-col justify-between">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Fluid-retention &amp; heart caution
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={heartCaution}
              onClick={() => setHeartCaution((v) => !v)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${FOCUS_RING} ${
                heartCaution
                  ? 'border-[#284B38] dark:border-[#91AD94] bg-[#284B38]/10 dark:bg-[#91AD94]/15 text-[#284B38] dark:text-[#F2F0E8]'
                  : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]'
              }`}
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium">
                <HeartPulse className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {heartCaution
                    ? 'Fluid-overload caution active'
                    : 'Enable fluid-overload caution'}
                </span>
              </span>
              <span className="font-mono text-[11px] uppercase tracking-wider">
                {heartCaution ? 'ON' : 'OFF'}
              </span>
            </button>
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] block">
              Useful for heart failure or edema guidance where high fluid pushes should be avoided.
            </span>
          </div>

          {/* Glycemic status */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Blood sugar / glycemic profile
            </span>
            <select
              value={glycemicStatus}
              onChange={(e) => setGlycemicStatus(e.target.value as GlycemicStatus)}
              className={INPUT_CLASS}
            >
              {GLYCEMIC_OPTIONS.map((opt) => (
                <option key={opt.value || 'none'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] block">
              Heightens liquid-sugar sensitivity (red tint) and earlier sweet-drink notices.
            </span>
          </label>

          {/* HbA1c */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Latest HbA1c (%, optional)
            </span>
            <input
              type="number"
              min={MEDICAL_RECORD_LIMITS.minHbA1c}
              max={MEDICAL_RECORD_LIMITS.maxHbA1c}
              step={0.1}
              inputMode="decimal"
              placeholder="e.g. 5.6"
              value={hba1cInput}
              onChange={(e) => setHba1cInput(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] block">
              Values ≥ 5.7% or ≥ 6.5% automatically scale glycemic fluid impact.
            </span>
          </label>

          {/* Liver Status */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Liver clearance status
            </span>
            <select
              value={liverStatus}
              onChange={(e) => setLiverStatus(e.target.value as LiverStatus)}
              className={INPUT_CLASS}
            >
              {LIVER_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value || 'none'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] block">
              Informs slower predicted metabolism for alcohol and caffeine in your daily fluid balance.
            </span>
          </label>

          {/* Last Lab Date */}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Date of lab test (optional)
            </span>
            <input
              type="date"
              value={lastLabDate}
              onChange={(e) => setLastLabDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Diagnosed conditions (optional, max 160 chars)
            </span>
            <input
              type="text"
              maxLength={MEDICAL_RECORD_LIMITS.maxConditionsLen}
              placeholder="e.g. Mild CKD stage 3a, hypertension"
              value={conditionsSummary}
              onChange={(e) => setConditionsSummary(e.target.value)}
              className={INPUT_CLASS}
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
              Current medications or diuretics (optional, max 160 chars)
            </span>
            <input
              type="text"
              maxLength={MEDICAL_RECORD_LIMITS.maxMedicationsLen}
              placeholder="e.g. Metformin, morning diuretic"
              value={medicationsSummary}
              onChange={(e) => setMedicationsSummary(e.target.value)}
              className={INPUT_CLASS}
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] block">
            Additional doctor guidance or notes (optional, max 240 chars)
          </span>
          <textarea
            rows={2}
            maxLength={MEDICAL_RECORD_LIMITS.maxNotesLen}
            placeholder="e.g. Cardiologist advised keeping fluids under 1.5 L/day and limiting caffeine after noon."
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
            className="w-full px-3 py-2.5 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
          />
        </label>

        {feedback && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
              feedback.kind === 'success'
                ? 'border-[#284B38]/30 bg-[#284B38]/10 text-[#284B38] dark:border-[#91AD94]/35 dark:bg-[#91AD94]/15 dark:text-[#C8DEC7]'
                : 'border-[#8F3F3F]/35 bg-[#8F3F3F]/10 text-[#8F3F3F] dark:border-[#E2A9A9]/35 dark:bg-[#8F3F3F]/20 dark:text-[#E2A9A9]'
            }`}
          >
            {feedback.kind === 'success' ? (
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
            Informational only — always follow your clinician&apos;s fluid and medication advice first.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasSavedData && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClear()}
                className={`min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9] hover:bg-[#8F3F3F]/8 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${FOCUS_RING}`}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear record</span>
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className={`min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors disabled:opacity-50 ${FOCUS_RING}`}
            >
              {saving ? 'Saving…' : 'Save Medical Record'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
