import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MedicalRecordsCard } from '../components/MedicalRecordsCard.tsx';
import {
  computeBmiWhrFluidTargetBand,
  summarizeDailyHydrationHomeostasis,
} from './fluidClassification.ts';
import { computeHealthAdvisorTelemetry } from './healthMetrics.ts';
import {
  computeMedicalFluidModifiers,
  DEFAULT_MEDICAL_RECORD,
  deriveEffectiveEgfr,
  hasMedicalRecordData,
  PRIMARY_MEDICAL_RECORD_ID,
  sanitizeMedicalRecordFields,
} from './medicalRecords.ts';
import {
  buildSanitizedMedicalRecordData,
  readMedicalRecordFromDoc,
} from '../services/medicalRecordSyncCore.ts';
import type {
  DailySnapshot,
  MedicalRecord,
  UserSettings,
  WaterLog,
  WellnessProfile,
} from '../types/telemetry.ts';

test('sanitizeMedicalRecordFields clamps lab numbers, enforces enums, and truncates strings', () => {
  const sanitized = sanitizeMedicalRecordFields(
    {
      recordId: 'primary',
      egfrMlMin: 2, // below min 5 -> clamped to 5
      kidneyStage: 'invalid_stage' as MedicalRecord['kidneyStage'],
      liverStatus: 'moderate_or_severe',
      glycemicStatus: 'diabetes',
      hba1cPct: 25, // above max 18 -> clamped to 18
      fluidRestrictionMl: 200, // below min 500 -> clamped to 500
      heartConditionFluidCaution: true,
      conditionsSummary: 'a'.repeat(300),
      medicationsSummary: 'Metformin',
      clinicalNotes: 'Monitor fluids daily',
      lastLabDate: 'bad-date',
    },
    'user_123'
  );

  assert.equal(sanitized.ownerId, 'user_123');
  assert.equal(sanitized.recordId, PRIMARY_MEDICAL_RECORD_ID);
  assert.equal(sanitized.egfrMlMin, 5);
  assert.equal(sanitized.kidneyStage, '');
  assert.equal(sanitized.liverStatus, 'moderate_or_severe');
  assert.equal(sanitized.glycemicStatus, 'diabetes');
  assert.equal(sanitized.hba1cPct, 18);
  assert.equal(sanitized.fluidRestrictionMl, 500);
  assert.equal(sanitized.heartConditionFluidCaution, true);
  assert.equal(sanitized.conditionsSummary.length, 160);
  assert.equal(sanitized.medicationsSummary, 'Metformin');
  assert.equal(sanitized.lastLabDate, '');
});

test('computeMedicalFluidModifiers derives renal/hepatic clearance and sugar multiplier accurately', () => {
  const empty = computeMedicalFluidModifiers(DEFAULT_MEDICAL_RECORD);
  assert.equal(empty.hasClinicalInputs, false);
  assert.equal(empty.renalClearanceFactor, 1);
  assert.equal(empty.alcoholClearanceFactor, 1);
  assert.equal(empty.caffeineClearanceFactor, 1);
  assert.equal(empty.sugarLoadMultiplier, 1);
  assert.equal(empty.dailyFluidCeilingMl, null);

  assert.equal(
    deriveEffectiveEgfr({ ...DEFAULT_MEDICAL_RECORD, kidneyStage: 'ckd_stage_3b' }),
    37
  );

  const reduced = computeMedicalFluidModifiers({
    ...DEFAULT_MEDICAL_RECORD,
    egfrMlMin: 45,
    liverStatus: 'moderate_or_severe',
    glycemicStatus: 'diabetes',
    hba1cPct: 7.4,
    fluidRestrictionMl: 1500,
    heartConditionFluidCaution: true,
  });

  assert.equal(reduced.hasClinicalInputs, true);
  assert.equal(reduced.effectiveEgfrMlMin, 45);
  assert.equal(reduced.renalClearanceFactor, 0.5);
  assert.ok(reduced.alcoholClearanceFactor < 0.4);
  assert.ok(reduced.caffeineClearanceFactor < 0.45);
  assert.ok(reduced.sugarLoadMultiplier > 1.45);
  assert.equal(reduced.dailyFluidCeilingMl, 1500);
  assert.equal(reduced.hasFluidCaution, true);
  assert.match(reduced.cautionSummary ?? '', /eGFR 45/);
  assert.match(reduced.cautionSummary ?? '', /clinician fluid cap 1\.50 L\/day/);
});

test('clinician fluidRestrictionMl strictly caps fluid target band and suppresses drink-more prompts', () => {
  const restrictedRecord: MedicalRecord = {
    ...DEFAULT_MEDICAL_RECORD,
    ownerId: 'user_123',
    egfrMlMin: 38,
    kidneyStage: 'ckd_stage_3b',
    fluidRestrictionMl: 1500,
    heartConditionFluidCaution: true,
  };

  const bandWithin = computeBmiWhrFluidTargetBand({
    totalRawL: 1.15,
    weightKg: 75,
    heightCm: 175,
    waistCm: 84,
    hipCm: 98,
    sex: 'male',
    medicalRecord: restrictedRecord,
  });
  assert.ok(bandWithin.maxL <= 1.5);
  assert.equal(bandWithin.status, 'optimal');
  assert.equal(bandWithin.statusLabel, 'Within limit');

  const bandExceeded = computeBmiWhrFluidTargetBand({
    totalRawL: 1.85,
    weightKg: 75,
    heightCm: 175,
    waistCm: 84,
    hipCm: 98,
    sex: 'male',
    medicalRecord: restrictedRecord,
  });
  assert.equal(bandExceeded.status, 'too_much');
  assert.equal(bandExceeded.statusLabel, 'Above doctor limit');

  const logs: WaterLog[] = [
    {
      logId: 'w1',
      ownerId: 'user_123',
      dateKey: '2026-12-26',
      amountMl: 1750,
      drinkLabel: 'Water',
      fluidCategory: 'plain_water',
      timeHHMM: '10:00',
      notes: '',
    },
  ];
  const homeostasis = summarizeDailyHydrationHomeostasis({
    logs,
    dailyGoalMl: 2500,
    currentHour: 16,
    medicalRecord: restrictedRecord,
  });
  assert.equal(homeostasis.homeostasisStatus, 'risk');
  assert.match(homeostasis.homeostasisSummary, /saved clinician daily limit of 1\.50 L/i);
  assert.doesNotMatch(homeostasis.riskReasons.join(' '), /grab a glass of water|needs more water/i);

  // Even when zero logs exist late in the day, strict medical cap suppresses "drink more water" alarm
  const emptyRestricted = summarizeDailyHydrationHomeostasis({
    logs: [],
    dailyGoalMl: 2500,
    currentHour: 16,
    medicalRecord: restrictedRecord,
  });
  assert.doesNotMatch(emptyRestricted.riskReasons.join(' '), /grab a glass of water|needs more water/i);
});

test('computeHealthAdvisorTelemetry clamps water goal to medical cap and surfaces medicalContext', () => {
  const snapshot: DailySnapshot = {
    dateKey: '2026-12-26',
    ownerId: 'user_123',
    totalSteps: 7200,
    distanceKm: 5.1,
    activeMinutes: 45,
    caloriesKcal: 260,
    avgHeartRate: 72,
    restingHeartRate: 64,
    totalScreenMinutes: 120,
    totalMobileDataMb: 420,
    totalWifiDataMb: 900,
    hourlySteps: Array(24).fill(300),
    hourlyScreenMinutes: Array(24).fill(5),
    hourlyMobileDataMb: Array(24).fill(15),
  };
  const profile: WellnessProfile = {
    profileId: 'default',
    ownerId: 'user_123',
    weightKg: 75,
    heightCm: 175,
    waistCm: 84,
    hipCm: 98,
    age: 34,
    sex: 'male',
    weatherCity: 'Lagos',
    weatherLat: 6.5,
    weatherLon: 3.3,
  };
  const settings: UserSettings = {
    uid: 'user_123',
    dailyStepGoal: 8000,
    dailyWaterGoalMl: 2500,
    dailyScreenLimitMin: 240,
    dailyDataCapMb: 2048,
    theme: 'light',
    deviceName: 'Pixel',
    nickname: 'Alex',
    phoneNumber: '',
    sensorAutoSync: true,
    birthday: '',
    bio: '',
    avatarColor: '#284B38',
    socialInstagram: '',
    socialX: '',
    socialStrava: '',
    socialWebsite: '',
    dailyAffirmation: '',
    dailyAffirmationDateKey: '',
    affirmationWidgetAllowed: false,
    lockScreenAffirmationAllowed: false,
  };
  const medicalRecord: MedicalRecord = {
    ...DEFAULT_MEDICAL_RECORD,
    ownerId: 'user_123',
    egfrMlMin: 48,
    fluidRestrictionMl: 1400,
  };

  const telemetry = computeHealthAdvisorTelemetry({
    preferredName: 'Alex',
    profile,
    snapshot,
    allSnapshots: { [snapshot.dateKey]: snapshot },
    appUsages: [],
    calorieLogs: [],
    waterLogs: [
      {
        logId: 'w1',
        ownerId: 'user_123',
        dateKey: '2026-12-26',
        amountMl: 1650,
        drinkLabel: 'Water',
        fluidCategory: 'plain_water',
        timeHHMM: '11:00',
        notes: '',
      },
    ],
    settings,
    liveHeartRate: null,
    continuousScreenMinutes: 0,
    medicalRecord,
  });

  assert.equal(telemetry.dailyWaterGoalMl, 1400);
  assert.equal(telemetry.medicalContext?.egfrMlMin, 48);
  assert.equal(telemetry.medicalContext?.effectiveEgfrMlMin, 48);
  assert.equal(telemetry.medicalContext?.fluidRestrictionMl, 1400);
  assert.ok(telemetry.flaggedMetrics.some((flag) => /saved clinician limit/i.test(flag)));
});

test('medicalRecordSyncCore builds exact 14-field Firestore payload and blocks cross-owner reads', () => {
  const payload = buildSanitizedMedicalRecordData(
    {
      egfrMlMin: 62,
      kidneyStage: 'ckd_stage_1_2',
      liverStatus: 'normal',
      glycemicStatus: 'prediabetes',
      hba1cPct: 6.0,
      fluidRestrictionMl: 1800,
      heartConditionFluidCaution: false,
      conditionsSummary: 'Mild CKD',
      medicationsSummary: 'None',
      clinicalNotes: 'Annual follow-up',
      lastLabDate: '2026-12-01',
    },
    'owner_abc',
    'SERVER_TS'
  );

  assert.deepEqual(Object.keys(payload).sort(), [
    'clinicalNotes',
    'conditionsSummary',
    'egfrMlMin',
    'fluidRestrictionMl',
    'glycemicStatus',
    'hba1cPct',
    'heartConditionFluidCaution',
    'kidneyStage',
    'lastLabDate',
    'liverStatus',
    'medicationsSummary',
    'ownerId',
    'recordId',
    'updatedAt',
  ]);
  assert.equal(hasMedicalRecordData(payload), true);

  assert.equal(
    readMedicalRecordFromDoc(payload as unknown as Record<string, unknown>, 'primary', 'other_user'),
    null
  );
  const owned = readMedicalRecordFromDoc(
    payload as unknown as Record<string, unknown>,
    'primary',
    'owner_abc'
  );
  assert.equal(owned?.egfrMlMin, 62);
  assert.equal(owned?.fluidRestrictionMl, 1800);
});

test('MedicalRecordsCard renders clinical inputs and active fluid modifier summary', () => {
  const html = renderToStaticMarkup(
    createElement(MedicalRecordsCard, {
      record: {
        ...DEFAULT_MEDICAL_RECORD,
        ownerId: 'user_123',
        egfrMlMin: 46,
        kidneyStage: 'ckd_stage_3a',
        glycemicStatus: 'diabetes',
        fluidRestrictionMl: 1600,
      },
      sageAuthState: 'verified',
      onSaveMedicalRecord: () => ({ ok: true, message: 'Saved' }),
      onClearMedicalRecord: () => ({ ok: true, message: 'Cleared' }),
    })
  );

  assert.match(html, /How your records tune fluid predictions/i);
  assert.match(html, /eGFR 46/);
  assert.match(html, /1\.60 L\/day/);
  assert.match(html, /Save Medical Record/i);
});
