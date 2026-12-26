import { useId } from 'react';
import type { CalorieGoalMode } from '../types/telemetry';
import {
  HYDRATION_VESSEL_PATHS,
  resolveHydrationVesselShape,
} from './HydrationVessel';

const SVG_WIDTH = 64;
const SVG_HEIGHT = 112;
const FIGURE_TOP_Y = 3;
const FIGURE_BOTTOM_Y = 97;
const FIGURE_HEIGHT = FIGURE_BOTTOM_Y - FIGURE_TOP_Y;

export const CALORIE_SCALE_MIN = -1500;
export const CALORIE_SCALE_MAX = 1500;

export type CalorieEnergyBand = 'empty' | 'low' | 'balanced' | 'high';

export interface CalorieEnergyVisualState {
  band: CalorieEnergyBand;
  label: string;
  shortLabel: string;
  fillRatio: number;
  fillClass: string;
  crestClass: string;
  textClass: string;
}

/**
 * Maps net calories (intake minus total burn) onto a warm energy scale
 * calibrated by the user's calorie target focus (maintain, reduce, or increase).
 */
export function resolveCalorieEnergyState(
  netCalories: number,
  hasData: boolean,
  goalMode: CalorieGoalMode = ''
): CalorieEnergyVisualState {
  if (!hasData || !Number.isFinite(netCalories)) {
    return {
      band: 'empty',
      label: 'No energy data yet',
      shortLabel: '—',
      fillRatio: 0,
      fillClass: 'bg-[#9A8B7A]/30 fill-[#9A8B7A]/30',
      crestClass: 'bg-[#6E6050]/30 stroke-[#6E6050]/30',
      textClass: 'text-[#525F54] dark:text-[#A9B7AA]',
    };
  }

  const clamped = Math.max(
    CALORIE_SCALE_MIN,
    Math.min(CALORIE_SCALE_MAX, netCalories)
  );
  // Keep a small visible floor so a deep deficit still shows low energy inside the vessel.
  const fillRatio = Math.max(
    0.08,
    Math.min(
      1,
      (clamped - CALORIE_SCALE_MIN) / (CALORIE_SCALE_MAX - CALORIE_SCALE_MIN)
    )
  );

  const lowStyle = {
    fillClass:
      'bg-red-600/65 dark:bg-red-500/60 fill-red-600/65 dark:fill-red-500/60',
    crestClass:
      'bg-red-800/55 dark:bg-red-200/70 stroke-red-800/55 dark:stroke-red-200/70',
    textClass: 'text-red-700 dark:text-red-300',
  };

  const highStyle = {
    fillClass:
      'bg-orange-600/70 dark:bg-orange-500/60 fill-orange-600/70 dark:fill-orange-500/60',
    crestClass:
      'bg-orange-800/55 dark:bg-orange-200/70 stroke-orange-800/55 dark:stroke-orange-200/70',
    textClass: 'text-orange-700 dark:text-orange-300',
  };

  const balancedStyle = {
    fillClass:
      'bg-amber-500/70 dark:bg-amber-400/60 fill-amber-500/70 dark:fill-amber-400/60',
    crestClass:
      'bg-amber-700/55 dark:bg-amber-200/70 stroke-amber-700/55 dark:stroke-amber-200/70',
    textClass: 'text-amber-700 dark:text-amber-300',
  };

  if (goalMode === 'reduce') {
    if (netCalories < -800) {
      return {
        band: 'low',
        label: 'Deep deficit (too low)',
        shortLabel: 'Too Low',
        fillRatio,
        ...lowStyle,
      };
    }
    if (netCalories > 100) {
      return {
        band: 'high',
        label: 'Above cut goal (surplus)',
        shortLabel: 'Surplus',
        fillRatio,
        ...highStyle,
      };
    }
    return {
      band: 'balanced',
      label:
        netCalories <= -100
          ? 'On target (steady deficit)'
          : 'Near cut target',
      shortLabel: 'On Target',
      fillRatio,
      ...balancedStyle,
    };
  }

  if (goalMode === 'increase') {
    if (netCalories < 50) {
      return {
        band: 'low',
        label: 'Below surplus goal',
        shortLabel: 'Too Low',
        fillRatio,
        ...lowStyle,
      };
    }
    if (netCalories > 750) {
      return {
        band: 'high',
        label: 'Very high surplus',
        shortLabel: 'Very High',
        fillRatio,
        ...highStyle,
      };
    }
    return {
      band: 'balanced',
      label: 'On target (healthy surplus)',
      shortLabel: 'On Target',
      fillRatio,
      ...balancedStyle,
    };
  }

  if (netCalories < -300) {
    return {
      band: 'low',
      label: 'Low energy (deficit)',
      shortLabel: 'Low',
      fillRatio,
      ...lowStyle,
    };
  }

  if (netCalories > 300) {
    return {
      band: 'high',
      label: 'High energy (surplus)',
      shortLabel: 'High',
      fillRatio,
      ...highStyle,
    };
  }

  return {
    band: 'balanced',
    label: 'Balanced energy',
    shortLabel: 'Balanced',
    fillRatio,
    ...balancedStyle,
  };
}

export function formatNetCaloriesValue(netCalories: number): string {
  const rounded = Math.round(Number.isFinite(netCalories) ? netCalories : 0);
  if (rounded > 0) return `+${rounded.toLocaleString()}`;
  return rounded.toLocaleString();
}

interface CalorieEnergyVesselProps {
  netCalories: number;
  hasData: boolean;
  gender?: string | null;
  goalMode?: CalorieGoalMode;
}

export function CalorieEnergyVessel({
  netCalories,
  hasData,
  gender,
  goalMode = '',
}: CalorieEnergyVesselProps) {
  const rawId = useId();
  const clipId = `calorie-vessel-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const shape = resolveHydrationVesselShape(gender);
  const state = resolveCalorieEnergyState(netCalories, hasData, goalMode);
  const fillPercent = Math.round(state.fillRatio * 100);
  const crestY =
    Math.round((FIGURE_BOTTOM_Y - FIGURE_HEIGHT * (fillPercent / 100)) * 100) /
    100;
  const formattedNet = formatNetCaloriesValue(netCalories);
  const valueText = hasData
    ? `${formattedNet} net kcal · ${state.label}`
    : state.label;

  return (
    <div
      role="meter"
      aria-label="Daily net calorie energy level"
      aria-valuemin={CALORIE_SCALE_MIN}
      aria-valuemax={CALORIE_SCALE_MAX}
      aria-valuenow={Math.max(
        CALORIE_SCALE_MIN,
        Math.min(CALORIE_SCALE_MAX, Math.round(netCalories))
      )}
      aria-valuetext={valueText}
      data-vessel-shape={shape}
      data-energy-band={state.band}
      className="relative w-20 h-32 shrink-0 flex items-end justify-center pt-3"
    >
      {shape === 'beaker' ? (
        <div className="relative w-16 h-28 rounded-b-[22px] rounded-t-[10px] border border-[#9A6A38]/30 dark:border-[#D9A76A]/35 bg-[#FBF7F1]/75 dark:bg-[#19140E]/65 overflow-hidden">
          <div
            className={`absolute inset-x-0 bottom-0 h-full origin-bottom transition-transform duration-300 ease-out ${state.fillClass}`}
            style={{ transform: `scaleY(${state.fillRatio})` }}
          />
          {hasData && fillPercent > 4 && fillPercent < 98 && (
            <div
              className="absolute inset-x-0 bottom-0 h-full pointer-events-none"
              aria-hidden="true"
            >
              <div
                className={`absolute inset-x-0 h-[2px] ${state.crestClass}`}
                style={{ bottom: `${fillPercent}%` }}
              />
            </div>
          )}
          <div
            aria-hidden="true"
            className="absolute right-2 inset-y-4 flex flex-col justify-between pointer-events-none"
          >
            <span className="w-2.5 h-px bg-[#9A6A38]/25 dark:bg-[#E7C9A2]/25" />
            <span className="w-1.5 h-px bg-[#9A6A38]/20 dark:bg-[#E7C9A2]/20" />
            <span className="w-2.5 h-px bg-[#9A6A38]/25 dark:bg-[#E7C9A2]/25" />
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

          <path
            d={HYDRATION_VESSEL_PATHS[shape]}
            className="fill-[#FBF7F1]/75 dark:fill-[#19140E]/65"
          />

          <g clipPath={`url(#${clipId})`}>
            <rect
              x={0}
              y={FIGURE_TOP_Y}
              width={SVG_WIDTH}
              height={FIGURE_HEIGHT}
              className={`transition-transform duration-300 ease-out ${state.fillClass}`}
              style={{
                transformBox: 'fill-box',
                transformOrigin: '50% 100%',
                transform: `scaleY(${state.fillRatio})`,
              }}
            />
            {hasData && fillPercent > 4 && fillPercent < 98 && (
              <line
                x1={0}
                y1={crestY}
                x2={SVG_WIDTH}
                y2={crestY}
                strokeWidth={2}
                className={state.crestClass}
              />
            )}
          </g>

          <path
            d={HYDRATION_VESSEL_PATHS[shape]}
            fill="none"
            strokeWidth={1}
            strokeLinejoin="round"
            className="stroke-[#9A6A38]/30 dark:stroke-[#D9A76A]/35"
          />

          <line
            x1={52}
            y1={16}
            x2={61}
            y2={16}
            strokeWidth={1}
            className="stroke-[#9A6A38]/25 dark:stroke-[#E7C9A2]/25"
          />
          <line
            x1={55}
            y1={50}
            x2={61}
            y2={50}
            strokeWidth={1}
            className="stroke-[#9A6A38]/20 dark:stroke-[#E7C9A2]/20"
          />
          <line
            x1={52}
            y1={84}
            x2={61}
            y2={84}
            strokeWidth={1}
            className="stroke-[#9A6A38]/25 dark:stroke-[#E7C9A2]/25"
          />
        </svg>
      )}
      <span
        className={`absolute -bottom-1 inset-x-0 text-center font-mono text-[10px] font-medium tabular-nums ${state.textClass}`}
      >
        {state.shortLabel}
      </span>
    </div>
  );
}
