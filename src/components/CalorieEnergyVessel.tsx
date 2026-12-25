import { useId } from 'react';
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
 * Maps net calories (intake minus total burn) onto a calm, understated
 * botanical color & fill-level scale inside the shared vessel silhouette.
 */
export function resolveCalorieEnergyState(
  netCalories: number,
  hasData: boolean
): CalorieEnergyVisualState {
  if (!hasData || !Number.isFinite(netCalories)) {
    return {
      band: 'empty',
      label: 'No energy data yet',
      shortLabel: '—',
      fillRatio: 0,
      fillClass: 'bg-[#78977B]/35 fill-[#78977B]/35',
      crestClass: 'bg-[#284B38]/30 stroke-[#284B38]/30',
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

  if (netCalories < -300) {
    return {
      band: 'low',
      label: 'Low energy (deficit)',
      shortLabel: 'Low',
      fillRatio,
      fillClass:
        'bg-amber-600/55 dark:bg-amber-400/50 fill-amber-600/55 dark:fill-amber-400/50',
      crestClass:
        'bg-amber-800/45 dark:bg-amber-200/60 stroke-amber-800/45 dark:stroke-amber-200/60',
      textClass: 'text-amber-800 dark:text-amber-300',
    };
  }

  if (netCalories > 300) {
    return {
      band: 'high',
      label: 'High energy (surplus)',
      shortLabel: 'High',
      fillRatio,
      fillClass:
        'bg-[#C46B48]/60 dark:bg-[#D9825B]/55 fill-[#C46B48]/60 dark:fill-[#D9825B]/55',
      crestClass:
        'bg-[#8F4429]/50 dark:bg-[#F0B093]/65 stroke-[#8F4429]/50 dark:stroke-[#F0B093]/65',
      textClass: 'text-[#9A4B2E] dark:text-[#E7A283]',
    };
  }

  return {
    band: 'balanced',
    label: 'Balanced energy',
    shortLabel: 'Balanced',
    fillRatio,
    fillClass:
      'bg-[#78977B]/65 dark:bg-[#78977B]/55 fill-[#78977B]/65 dark:fill-[#78977B]/55',
    crestClass:
      'bg-[#284B38]/40 dark:bg-[#C8DEC7]/60 stroke-[#284B38]/40 dark:stroke-[#C8DEC7]/60',
    textClass: 'text-[#284B38] dark:text-[#A8C2AA]',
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
}

export function CalorieEnergyVessel({
  netCalories,
  hasData,
  gender,
}: CalorieEnergyVesselProps) {
  const rawId = useId();
  const clipId = `calorie-vessel-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const shape = resolveHydrationVesselShape(gender);
  const state = resolveCalorieEnergyState(netCalories, hasData);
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
        <div className="relative w-16 h-28 rounded-b-[22px] rounded-t-[10px] border border-[#284B38]/25 dark:border-[#91AD94]/35 bg-[#F6F5EF]/65 dark:bg-[#0C1510]/65 overflow-hidden">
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
            <span className="w-2.5 h-px bg-[#284B38]/25 dark:bg-[#D5DFD4]/25" />
            <span className="w-1.5 h-px bg-[#284B38]/20 dark:bg-[#D5DFD4]/20" />
            <span className="w-2.5 h-px bg-[#284B38]/25 dark:bg-[#D5DFD4]/25" />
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
            className="fill-[#F6F5EF]/65 dark:fill-[#0C1510]/65"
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
            className="stroke-[#284B38]/25 dark:stroke-[#91AD94]/35"
          />

          <line
            x1={52}
            y1={16}
            x2={61}
            y2={16}
            strokeWidth={1}
            className="stroke-[#284B38]/25 dark:stroke-[#D5DFD4]/25"
          />
          <line
            x1={55}
            y1={50}
            x2={61}
            y2={50}
            strokeWidth={1}
            className="stroke-[#284B38]/20 dark:stroke-[#D5DFD4]/20"
          />
          <line
            x1={52}
            y1={84}
            x2={61}
            y2={84}
            strokeWidth={1}
            className="stroke-[#284B38]/25 dark:stroke-[#D5DFD4]/25"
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
