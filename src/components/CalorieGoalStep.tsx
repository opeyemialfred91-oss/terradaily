import { Check } from 'lucide-react';
import type { CalorieGoalMode } from '../types/telemetry';

export const CALORIE_GOAL_OPTIONS: {
  id: Exclude<CalorieGoalMode, ''>;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'maintain',
    title: 'Maintain current balance',
    subtitle: 'Keep daily calorie intake and movement steady around your baseline',
  },
  {
    id: 'reduce',
    title: 'Reduce daily net surplus',
    subtitle: 'Aim for a gentle calorie deficit to lean down safely',
  },
  {
    id: 'increase',
    title: 'Increase daily net surplus',
    subtitle: 'Build healthy extra fuel to support strength and weight gain',
  },
];

export function CalorieGoalFigureIcon({
  mode,
  active,
}: {
  mode: Exclude<CalorieGoalMode, ''>;
  active: boolean;
}) {
  const strokeTone = active
    ? 'stroke-[#F6F5EF] dark:stroke-[#0D1611]'
    : 'stroke-[#284B38] dark:stroke-[#A8C2AA]';
  const fillTone = active
    ? 'fill-[#F6F5EF]/22 dark:fill-[#0D1611]/20'
    : 'fill-[#284B38]/12 dark:fill-[#A8C2AA]/14';

  if (mode === 'maintain') {
    // Balanced middle-sized figure silhouette
    return (
      <svg
        viewBox="0 0 40 40"
        className="w-8 h-8"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          cx="20"
          cy="9"
          r="3.6"
          strokeWidth="1.9"
          className={`${strokeTone} ${fillTone}`}
        />
        <path
          d="M12.5 16.5C12.5 14.8 14.1 14 17 14h6c2.9 0 4.5.8 4.5 2.5v7.5h-2.4v10.5h-3.6V25h-3v9.5h-3.6V24h-2.4v-7.5Z"
          strokeWidth="1.9"
          strokeLinejoin="round"
          className={`${strokeTone} ${fillTone}`}
        />
      </svg>
    );
  }

  if (mode === 'reduce') {
    // Slim tapered figure silhouette
    return (
      <svg
        viewBox="0 0 40 40"
        className="w-8 h-8"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          cx="20"
          cy="8.5"
          r="3.2"
          strokeWidth="1.9"
          className={`${strokeTone} ${fillTone}`}
        />
        <path
          d="M15.2 15.8c0-1.4 1.3-2.2 3.3-2.2h3c2 0 3.3.8 3.3 2.2l-1.4 6.5.9 12.2h-2.9l-1-9.2h-.8l-1 9.2h-2.9l.9-12.2-1.4-6.5Z"
          strokeWidth="1.9"
          strokeLinejoin="round"
          className={`${strokeTone} ${fillTone}`}
        />
      </svg>
    );
  }

  // Strong flexed bicep arm silhouette
  return (
    <svg
      viewBox="0 0 40 40"
      className="w-8 h-8"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M9 29.5h15.5c4.2 0 7-2.6 7-6.4 0-3-2-5.4-4.9-5.8 0-3.4-2.8-5.8-6.4-5.8-2.9 0-5.4 1.8-6.2 4.3-.4 1.2-1.3 2-2.6 2.1L14.8 11c.5-1.1-.1-2.4-1.3-2.8-1.1-.4-2.3.1-2.8 1.2l-4.2 9.2c-1.4 3.2-.6 6.8 1.8 9.2.6.6 1.5 1.7 2.7 1.7Z"
        strokeWidth="1.9"
        strokeLinejoin="round"
        strokeLinecap="round"
        className={`${strokeTone} ${fillTone}`}
      />
      <path
        d="M16.5 21.5c1.8-2.4 5.4-2.5 7.4-.3"
        fill="none"
        strokeWidth="1.7"
        strokeLinecap="round"
        className={strokeTone}
      />
    </svg>
  );
}

interface CalorieGoalStepProps {
  value: CalorieGoalMode;
  onChange: (next: CalorieGoalMode) => void;
}

export function CalorieGoalStep({ value, onChange }: CalorieGoalStepProps) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] text-balance leading-snug">
          What would you like Terra Daily to help you achieve with your daily calories?
        </h2>
        <p className="mt-1.5 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
          Choose your focus so Terra Daily can judge whether your daily calorie balance is on target, low, or high.
        </p>
      </div>

      <div
        className="grid grid-cols-1 gap-3"
        role="radiogroup"
        aria-label="Daily calorie goal"
      >
        {CALORIE_GOAL_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              className={`group w-full min-h-[80px] text-left p-4 rounded-2xl border flex items-center justify-between gap-3.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                active
                  ? 'border-[#284B38] dark:border-[#78977B] bg-[#E6EFE6]/85 dark:bg-[#1E3125]/85'
                  : 'border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 hover:border-[#78977B] dark:hover:border-[#78977B]'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 transition-colors ${
                    active
                      ? 'bg-[#284B38] dark:bg-[#78977B] border-[#284B38] dark:border-[#78977B]'
                      : 'bg-[#ECEAE0] dark:bg-[#1E2C23] border-[#DEDCCF] dark:border-[#2A3F32]'
                  }`}
                >
                  <CalorieGoalFigureIcon mode={opt.id} active={active} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-semibold text-[#343B35] dark:text-[#F2F0E8] leading-snug">
                    {opt.title}
                  </div>
                  <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug mt-0.5">
                    {opt.subtitle}
                  </div>
                </div>
              </div>

              <div
                aria-hidden="true"
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                  active
                    ? 'bg-[#284B38] dark:bg-[#78977B] border-[#284B38] dark:border-[#78977B] text-[#F6F5EF] dark:text-[#0D1611]'
                    : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] group-hover:border-[#78977B]'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5" />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
