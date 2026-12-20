import {
  AlarmClock,
  Bell,
  CloudRain,
  Coffee,
  HeartPulse,
  Target,
  X,
} from 'lucide-react';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import { AppNotificationItem } from '../types/telemetry';

interface NotificationCenterBannerProps {
  notifications: AppNotificationItem[];
  onDismiss: (id: string) => void;
  onSnoozeAlarm: (id: string, taskId?: string) => void;
  onResetRestBreak: (id: string) => void;
  onOpenHealthAdvisor?: (id: string) => void;
  onOpenGoals?: (id: string) => void;
  onAskSageAboutGoals?: (id: string) => void;
}

export function NotificationCenterBanner({
  notifications,
  onDismiss,
  onSnoozeAlarm,
  onResetRestBreak,
  onOpenHealthAdvisor,
  onOpenGoals,
  onAskSageAboutGoals,
}: NotificationCenterBannerProps) {
  if (notifications.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 space-y-2.5"
    >
      {notifications.map((item) => {
        const isAlarm = item.kind === 'alarm';
        const isRest = item.kind === 'rest';
        const isHealth = item.kind === 'health';
        const isGoal = item.kind === 'goal';
        return (
          <div
            key={item.id}
            role="alert"
            className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] shadow-xs ${
              isAlarm
                ? 'border-[#78977B]/50 dark:border-[#78977B]/40'
                : isRest
                ? 'border-[#B6985A]/50 dark:border-[#B6985A]/40'
                : isHealth
                ? 'border-[#B87B7B]/55 dark:border-[#B87B7B]/40'
                : isGoal
                ? 'border-[#6E8E85]/50 dark:border-[#6E8E85]/40'
                : 'border-[#DEDCCF] dark:border-[#24352B]'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`mt-0.5 shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                  isAlarm
                    ? 'bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                    : isRest
                    ? 'bg-[#F3ECE0] dark:bg-[#2B2519] text-[#7E622B] dark:text-[#DBC189]'
                    : isHealth
                    ? 'bg-[#F4E8E8] dark:bg-[#2D1F1F] text-[#8F3F3F] dark:text-[#E2A9A9]'
                    : isGoal
                    ? 'bg-[#E6EEEC] dark:bg-[#1C2C28] text-[#2E544B] dark:text-[#9FC2B8]'
                    : 'bg-[#ECEAE0] dark:bg-[#1C2922] text-[#4A5E6A] dark:text-[#A9C0CE]'
                }`}
              >
                {isAlarm ? (
                  <AlarmClock className="w-4 h-4" />
                ) : isRest ? (
                  <Coffee className="w-4 h-4" />
                ) : isHealth ? (
                  <HeartPulse className="w-4 h-4" />
                ) : isGoal ? (
                  <Target className="w-4 h-4" />
                ) : item.title.toLowerCase().includes('umbrella') ||
                  item.title.toLowerCase().includes('storm') ? (
                  <CloudRain className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0 pt-0.5">
                <div className="text-sm font-semibold leading-snug">
                  {item.title}{' '}
                  <span className="font-mono text-xs font-normal text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                    · {item.timestamp}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                  {item.message}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
              {isAlarm && (
                <button
                  type="button"
                  onClick={() => onSnoozeAlarm(item.id, item.taskId)}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Snooze 5m
                </button>
              )}
              {isRest && (
                <button
                  type="button"
                  onClick={() => onResetRestBreak(item.id)}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#7E622B] hover:bg-[#6A5122] dark:bg-[#C6A767] dark:hover:bg-[#D5B97C] text-[#F6F5EF] dark:text-[#1A160D] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Start Rest Break
                </button>
              )}
              {isHealth && onOpenHealthAdvisor && (
                <button
                  type="button"
                  onClick={() => onOpenHealthAdvisor(item.id)}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <img
                    src={SAGE_PORTRAIT_IMAGE.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover ring-1 ring-white/50 shrink-0"
                  />
                  <span>Let Sage Advise Me</span>
                </button>
              )}
              {isGoal && onOpenGoals && (
                <button
                  type="button"
                  onClick={() => onOpenGoals(item.id)}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Open Goals
                </button>
              )}
              {isGoal && onAskSageAboutGoals && (
                <button
                  type="button"
                  onClick={() => onAskSageAboutGoals(item.id)}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <img
                    src={SAGE_PORTRAIT_IMAGE.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover ring-1 ring-white/50 shrink-0"
                  />
                  <span>Ask Sage for Advice</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                aria-label="Dismiss notification"
                className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] hover:text-[#343B35] dark:hover:text-[#F2F0E8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

