import { useId } from 'react';
import { computeMedicalFluidModifiers } from '../lib/medicalRecords';
import type { MedicalRecord } from '../types/telemetry';

export type HydrationVesselShape = 'beaker' | 'male' | 'female';

const SVG_WIDTH = 64;
const SVG_HEIGHT = 112;
const FIGURE_TOP_Y = 3;
const FIGURE_BOTTOM_Y = 97;
const FIGURE_HEIGHT = FIGURE_BOTTOM_Y - FIGURE_TOP_Y;

/**
 * Maps the existing profile gender value (`wellnessProfile.sex`) to the
 * hydration vessel outline shape. Missing, non-binary, invalid, or unsupported
 * values always fall back to the original beaker.
 */
export function resolveHydrationVesselShape(
  gender?: string | null
): HydrationVesselShape {
  if (typeof gender !== 'string') return 'beaker';
  const normalized = gender.trim().toLowerCase();
  if (normalized === 'male') return 'male';
  if (normalized === 'female') return 'female';
  return 'beaker';
}

/**
 * Minimal, non-overlapping single-contour humanoid outlines inside the exact
 * 64x112 footprint of the original beaker (figure spans y=3..97 so the % label
 * stays legible right underneath without altering card dimensions).
 */
export const HYDRATION_VESSEL_PATHS: Record<'male' | 'female', string> = {
  // Simple understated male silhouette: slightly broader shoulders, straight torso & hips.
  male: [
    'M28 3',
    'C32.4 3 35.8 6.4 35.8 10.7',
    'C35.8 14 33.8 16.7 31.3 17.7',
    'L31.3 21.4',
    'L41.8 23.6',
    'C45.3 24.4 47.2 27 47.4 30.8',
    'L48.4 51.5',
    'C48.5 54 46.9 55.6 44.8 55.6',
    'C43 55.6 41.8 54.3 41.5 52.2',
    'L40.4 35.5',
    'L38.2 35.5',
    'L38.2 57.5',
    'L37.4 93.4',
    'C37.4 95.6 35.7 97 33.5 97',
    'C31.3 97 29.8 95.6 29.6 93.4',
    'L28.7 61.5',
    'L27.3 61.5',
    'L26.4 93.4',
    'C26.2 95.6 24.7 97 22.5 97',
    'C20.3 97 18.6 95.6 18.6 93.4',
    'L17.8 57.5',
    'L17.8 35.5',
    'L15.6 35.5',
    'L14.5 52.2',
    'C14.2 54.3 13 55.6 11.2 55.6',
    'C9.1 55.6 7.5 54 7.6 51.5',
    'L8.6 30.8',
    'C8.8 27 10.7 24.4 14.2 23.6',
    'L24.7 21.4',
    'L24.7 17.7',
    'C22.2 16.7 20.2 14 20.2 10.7',
    'C20.2 6.4 23.6 3 28 3',
    'Z',
  ].join(' '),
  // Simple understated female silhouette: softer shoulders, gently narrower waist, curved hips.
  // Inner arm edges stay cleanly outside the hip curves (no self-intersection).
  female: [
    'M28 3',
    'C32.1 3 35.3 6.2 35.3 10.4',
    'C35.3 13.7 33.4 16.4 31 17.5',
    'L31 21.2',
    'L39 23.6',
    'C42.1 24.6 43.9 27 44.5 30.6',
    'L48.4 51.2',
    'C48.8 53.5 47.4 55.2 45.5 55.3',
    'C43.8 55.4 42.5 54.2 42.1 52.2',
    'L39.6 36.2',
    'L37.4 36.2',
    'L35.4 45.6',
    'C35.1 47.6 35.8 50.6 37.8 54.8',
    'C39.2 57.7 39.2 61.5 38.4 65.2',
    'L35.8 93.4',
    'C35.6 95.6 34.1 97 32.1 97',
    'C30.2 97 29 95.6 28.9 93.4',
    'L28.6 63.5',
    'L27.4 63.5',
    'L27.1 93.4',
    'C27 95.6 25.8 97 23.9 97',
    'C21.9 97 20.4 95.6 20.2 93.4',
    'L17.6 65.2',
    'C16.8 61.5 16.8 57.7 18.2 54.8',
    'C20.2 50.6 20.9 47.6 20.6 45.6',
    'L18.6 36.2',
    'L16.4 36.2',
    'L13.9 52.2',
    'C13.5 54.2 12.2 55.4 10.5 55.3',
    'C8.6 55.2 7.2 53.5 7.6 51.2',
    'L11.5 30.6',
    'C12.1 27 13.9 24.6 17 23.6',
    'L25 21.2',
    'L25 17.5',
    'C22.6 16.4 20.7 13.7 20.7 10.4',
    'C20.7 6.2 23.9 3 28 3',
    'Z',
  ].join(' '),
};

export interface HydrationFluidComposition {
  totalFluidMl: number;
  alcoholGrams: number;
  sugarGrams: number;
  caffeineMg: number;
  medicalRecord?: MedicalRecord | null;
}

export type HydrationTintKind = 'water' | 'alcohol' | 'sugar' | 'caffeine' | 'mixed';

export interface HydrationFluidColorResult {
  isTinted: boolean;
  tintKind: HydrationTintKind;
  tintStrength: number;
  fillRgba: string | null;
  crestRgba: string | null;
  tintLabel: string;
}

const WATER_RGB = [75, 145, 184] as const; // #4B91B8 mineral water
const ALCOHOL_GOLD_RGB = [218, 165, 32] as const; // #DAA520 gold
const SUGAR_RED_RGB = [214, 69, 69] as const; // #D64545 red
const CAFFEINE_BROWN_RGB = [148, 92, 56] as const; // #945C38 espresso brown

/**
 * Predicts fluid color from estimated substance load (alcohol = gold, sugar = red,
 * caffeine = brown) diluted by total fluid/water volume so drinking more water
 * progressively clears the tint back toward pure mineral water blue.
 * Optional medical records adjust clearance & sensitivity (e.g. reduced eGFR slows filtration).
 */
export function resolveHydrationFluidColors(
  composition?: HydrationFluidComposition | null
): HydrationFluidColorResult {
  if (!composition || !Number.isFinite(composition.totalFluidMl) || composition.totalFluidMl <= 0) {
    return {
      isTinted: false,
      tintKind: 'water',
      tintStrength: 0,
      fillRgba: null,
      crestRgba: null,
      tintLabel: 'Pure water balance',
    };
  }

  const alcoholG = Math.max(0, Number.isFinite(composition.alcoholGrams) ? composition.alcoholGrams : 0);
  const sugarG = Math.max(0, Number.isFinite(composition.sugarGrams) ? composition.sugarGrams : 0);
  const caffeineMg = Math.max(0, Number.isFinite(composition.caffeineMg) ? composition.caffeineMg : 0);

  const modifiers = computeMedicalFluidModifiers(composition.medicalRecord);
  const alcoholScale = modifiers.hasClinicalInputs
    ? Math.min(2.2, 1 / Math.max(0.45, modifiers.alcoholClearanceFactor))
    : 1;
  const caffeineScale = modifiers.hasClinicalInputs
    ? Math.min(2.0, 1 / Math.max(0.45, modifiers.caffeineClearanceFactor))
    : 1;
  const sugarScale = modifiers.hasClinicalInputs ? modifiers.sugarLoadMultiplier : 1;

  const alcoholWeight = (alcoholG / 14) * 1.3 * alcoholScale;
  const sugarWeight = (sugarG / 25) * sugarScale;
  const caffeineWeight = (caffeineMg / 95) * caffeineScale;
  const totalWeight = alcoholWeight + sugarWeight + caffeineWeight;

  if (totalWeight <= 0.02) {
    return {
      isTinted: false,
      tintKind: 'water',
      tintStrength: 0,
      fillRgba: null,
      crestRgba: null,
      tintLabel: 'Pure water balance',
    };
  }

  const totalLiters = Math.max(0.25, composition.totalFluidMl / 1000);
  const concentration = totalWeight / totalLiters;
  const tintStrength = Math.round(Math.min(1, concentration * 0.28) * 1000) / 1000;

  if (tintStrength <= 0.03) {
    return {
      isTinted: false,
      tintKind: 'water',
      tintStrength: 0,
      fillRgba: null,
      crestRgba: null,
      tintLabel: 'Well diluted with water',
    };
  }

  // Blend substance hues by relative physiological load
  const rSub =
    (alcoholWeight * ALCOHOL_GOLD_RGB[0] +
      sugarWeight * SUGAR_RED_RGB[0] +
      caffeineWeight * CAFFEINE_BROWN_RGB[0]) /
    totalWeight;
  const gSub =
    (alcoholWeight * ALCOHOL_GOLD_RGB[1] +
      sugarWeight * SUGAR_RED_RGB[1] +
      caffeineWeight * CAFFEINE_BROWN_RGB[1]) /
    totalWeight;
  const bSub =
    (alcoholWeight * ALCOHOL_GOLD_RGB[2] +
      sugarWeight * SUGAR_RED_RGB[2] +
      caffeineWeight * CAFFEINE_BROWN_RGB[2]) /
    totalWeight;

  // Dilute substance color back toward mineral water blue according to concentration
  const r = Math.round(WATER_RGB[0] + (rSub - WATER_RGB[0]) * tintStrength);
  const g = Math.round(WATER_RGB[1] + (gSub - WATER_RGB[1]) * tintStrength);
  const b = Math.round(WATER_RGB[2] + (bSub - WATER_RGB[2]) * tintStrength);

  const crestR = Math.max(0, Math.round(r * 0.72));
  const crestG = Math.max(0, Math.round(g * 0.72));
  const crestB = Math.max(0, Math.round(b * 0.72));

  const activeLabels: Array<{ kind: Exclude<HydrationTintKind, 'water' | 'mixed'>; weight: number; label: string }> = [
    { kind: 'alcohol', weight: alcoholWeight, label: 'alcohol (gold)' },
    { kind: 'sugar', weight: sugarWeight, label: 'sugar (red)' },
    { kind: 'caffeine', weight: caffeineWeight, label: 'caffeine (brown)' },
  ];
  const significant = activeLabels
    .filter((entry) => entry.weight / totalWeight >= 0.2)
    .sort((a, b2) => b2.weight - a.weight);

  const tintKind: HydrationTintKind =
    significant.length === 1
      ? significant[0].kind
      : significant.length > 1
      ? 'mixed'
      : 'water';

  const baseLabel =
    significant.length > 0
      ? `Fluid tint reflects ${significant.map((s) => s.label).join(' + ')}`
      : 'Fluid tint diluted by water';
  const tintLabel =
    modifiers.hasClinicalInputs && modifiers.effectiveEgfrMlMin > 0 && modifiers.renalClearanceFactor < 0.99
      ? `${baseLabel} · adjusted for eGFR ${modifiers.effectiveEgfrMlMin}`
      : modifiers.hasClinicalInputs && modifiers.sugarLoadMultiplier > 1.05
      ? `${baseLabel} · adjusted for medical record`
      : baseLabel;

  return {
    isTinted: true,
    tintKind,
    tintStrength,
    fillRgba: `rgba(${r}, ${g}, ${b}, 0.72)`,
    crestRgba: `rgba(${crestR}, ${crestG}, ${crestB}, 0.85)`,
    tintLabel,
  };
}

interface HydrationVesselProps {
  waterRatio: number;
  waterPct: number;
  gender?: string | null;
  fluidComposition?: HydrationFluidComposition | null;
}

export function HydrationVessel({
  waterRatio,
  waterPct,
  gender,
  fluidComposition,
}: HydrationVesselProps) {
  const rawId = useId();
  const clipId = `hydration-vessel-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const shape = resolveHydrationVesselShape(gender);
  const safeRatio = Number.isFinite(waterRatio)
    ? Math.min(1, Math.max(0, waterRatio))
    : 0;
  const vesselFillPercent = Math.round(safeRatio * 100);
  const crestY =
    Math.round((FIGURE_BOTTOM_Y - FIGURE_HEIGHT * (vesselFillPercent / 100)) * 100) /
    100;
  const fluidColors = resolveHydrationFluidColors(fluidComposition);

  return (
    <div
      role="progressbar"
      aria-label={
        fluidColors.isTinted
          ? `Daily hydration progress · ${fluidColors.tintLabel}`
          : 'Daily hydration progress'
      }
      title={fluidColors.isTinted ? fluidColors.tintLabel : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, waterPct)}
      data-vessel-shape={shape}
      data-hydration-tint={fluidColors.tintKind}
      className="relative w-20 h-32 shrink-0 flex items-end justify-center pt-3"
    >
      {shape === 'beaker' ? (
        <div className="relative w-16 h-28 rounded-b-[22px] rounded-t-[10px] border border-[#2A688A]/30 dark:border-[#7BB8DA]/35 bg-[#F2F8FB]/75 dark:bg-[#0B1720]/70 overflow-hidden">
          {/* Rising fluid fill (compositor transform only; truly empty at 0) */}
          <div
            className={`absolute inset-x-0 bottom-0 h-full origin-bottom transition-[transform,background-color] duration-300 ease-out ${
              fluidColors.isTinted ? '' : 'bg-[#4B91B8]/65 dark:bg-[#5BA8D1]/55'
            }`}
            style={{
              transform: `scaleY(${safeRatio})`,
              ...(fluidColors.fillRgba ? { backgroundColor: fluidColors.fillRgba } : {}),
            }}
          />
          {/* Soft surface crest line */}
          {vesselFillPercent > 4 && vesselFillPercent < 98 && (
            <div
              className="absolute inset-x-0 bottom-0 h-full pointer-events-none"
              aria-hidden="true"
            >
              <div
                className={`absolute inset-x-0 h-[2px] ${
                  fluidColors.isTinted ? '' : 'bg-[#1F5E82]/50 dark:bg-[#B8E1F5]/70'
                }`}
                style={{
                  bottom: `${vesselFillPercent}%`,
                  ...(fluidColors.crestRgba ? { backgroundColor: fluidColors.crestRgba } : {}),
                }}
              />
            </div>
          )}
          {/* Subtle measurement ticks */}
          <div
            aria-hidden="true"
            className="absolute right-2 inset-y-4 flex flex-col justify-between pointer-events-none"
          >
            <span className="w-2.5 h-px bg-[#2A688A]/25 dark:bg-[#B8E1F5]/25" />
            <span className="w-1.5 h-px bg-[#2A688A]/20 dark:bg-[#B8E1F5]/20" />
            <span className="w-2.5 h-px bg-[#2A688A]/25 dark:bg-[#B8E1F5]/25" />
          </div>
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="w-16 h-28 overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <clipPath id={clipId}>
              <path d={HYDRATION_VESSEL_PATHS[shape]} />
            </clipPath>
          </defs>

          {/* Translucent vessel cavity with cool water-glass tint */}
          <path
            d={HYDRATION_VESSEL_PATHS[shape]}
            className="fill-[#F2F8FB]/75 dark:fill-[#0B1720]/70"
          />

          {/* Rising fluid fill & crest clipped to silhouette */}
          <g clipPath={`url(#${clipId})`}>
            <rect
              x={0}
              y={FIGURE_TOP_Y}
              width={SVG_WIDTH}
              height={FIGURE_HEIGHT}
              className={`transition-[transform,fill] duration-300 ease-out ${
                fluidColors.isTinted ? '' : 'fill-[#4B91B8]/65 dark:fill-[#5BA8D1]/55'
              }`}
              style={{
                transformBox: 'fill-box',
                transformOrigin: '50% 100%',
                transform: `scaleY(${safeRatio})`,
                ...(fluidColors.fillRgba ? { fill: fluidColors.fillRgba } : {}),
              }}
            />
            {vesselFillPercent > 4 && vesselFillPercent < 98 && (
              <line
                x1={0}
                y1={crestY}
                x2={SVG_WIDTH}
                y2={crestY}
                strokeWidth={2}
                className={
                  fluidColors.isTinted ? '' : 'stroke-[#1F5E82]/50 dark:stroke-[#B8E1F5]/70'
                }
                style={fluidColors.crestRgba ? { stroke: fluidColors.crestRgba } : undefined}
              />
            )}
          </g>

          {/* Subtle outline matching beaker border weight in water-glass blue */}
          <path
            d={HYDRATION_VESSEL_PATHS[shape]}
            fill="none"
            strokeWidth={1}
            strokeLinejoin="round"
            className="stroke-[#2A688A]/30 dark:stroke-[#7BB8DA]/35"
          />

          {/* Subtle measurement ticks preserved alongside the silhouette */}
          <line
            x1={52}
            y1={16}
            x2={61}
            y2={16}
            strokeWidth={1}
            className="stroke-[#2A688A]/25 dark:stroke-[#B8E1F5]/25"
          />
          <line
            x1={55}
            y1={50}
            x2={61}
            y2={50}
            strokeWidth={1}
            className="stroke-[#2A688A]/20 dark:stroke-[#B8E1F5]/20"
          />
          <line
            x1={52}
            y1={84}
            x2={61}
            y2={84}
            strokeWidth={1}
            className="stroke-[#2A688A]/25 dark:stroke-[#B8E1F5]/25"
          />
        </svg>
      )}
      <span className="absolute -bottom-1 inset-x-0 text-center font-mono text-[10px] font-medium text-[#1F5E82] dark:text-[#9FD0EB] tabular-nums">
        {waterPct}%
      </span>
    </div>
  );
}
