import { useId } from 'react';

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

interface HydrationVesselProps {
  waterRatio: number;
  waterPct: number;
  gender?: string | null;
}

export function HydrationVessel({
  waterRatio,
  waterPct,
  gender,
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

  return (
    <div
      role="progressbar"
      aria-label="Daily hydration progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, waterPct)}
      data-vessel-shape={shape}
      className="relative w-20 h-32 shrink-0 flex items-end justify-center pt-3"
    >
      {shape === 'beaker' ? (
        <div className="relative w-16 h-28 rounded-b-[22px] rounded-t-[10px] border border-[#2A688A]/30 dark:border-[#7BB8DA]/35 bg-[#F2F8FB]/75 dark:bg-[#0B1720]/70 overflow-hidden">
          {/* Rising water fill (compositor transform only; truly empty at 0) */}
          <div
            className="absolute inset-x-0 bottom-0 h-full bg-[#4B91B8]/65 dark:bg-[#5BA8D1]/55 origin-bottom transition-transform duration-300 ease-out"
            style={{ transform: `scaleY(${safeRatio})` }}
          />
          {/* Soft surface crest line */}
          {vesselFillPercent > 4 && vesselFillPercent < 98 && (
            <div
              className="absolute inset-x-0 bottom-0 h-full pointer-events-none"
              aria-hidden="true"
            >
              <div
                className="absolute inset-x-0 h-[2px] bg-[#1F5E82]/50 dark:bg-[#B8E1F5]/70"
                style={{ bottom: `${vesselFillPercent}%` }}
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

          {/* Rising water fill & crest clipped to silhouette */}
          <g clipPath={`url(#${clipId})`}>
            <rect
              x={0}
              y={FIGURE_TOP_Y}
              width={SVG_WIDTH}
              height={FIGURE_HEIGHT}
              className="fill-[#4B91B8]/65 dark:fill-[#5BA8D1]/55 transition-transform duration-300 ease-out"
              style={{
                transformBox: 'fill-box',
                transformOrigin: '50% 100%',
                transform: `scaleY(${safeRatio})`,
              }}
            />
            {vesselFillPercent > 4 && vesselFillPercent < 98 && (
              <line
                x1={0}
                y1={crestY}
                x2={SVG_WIDTH}
                y2={crestY}
                strokeWidth={2}
                className="stroke-[#1F5E82]/50 dark:stroke-[#B8E1F5]/70"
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
