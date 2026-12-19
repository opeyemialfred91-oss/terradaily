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
            className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              isAlarm
                ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-900 dark:text-slate-100'
                : isRest
                ? 'border-amber-500/40 bg-amber-500/10 text-slate-900 dark:text-slate-100'
                : isHealth
                ? 'border-rose-500/40 bg-rose-500/10 text-slate-900 dark:text-slate-100'
                : isGoal
                ? 'border-indigo-500/40 bg-indigo-500/10 text-slate-900 dark:text-slate-100'
                : 'border-sky-500/40 bg-sky-500/10 text-slate-900 dark:text-slate-100'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="mt-0.5 shrink-0">
                {isAlarm ? (
                  <AlarmClock className="w-5 h-5 text-emerald-500" />
                ) : isRest ? (
                  <Coffee className="w-5 h-5 text-amber-500" />
                ) : isHealth ? (
                  <HeartPulse className="w-5 h-5 text-rose-500" />
                ) : isGoal ? (
                  <Target className="w-5 h-5 text-indigo-500" />
                ) : item.title.toLowerCase().includes('umbrella') ||
                  item.title.toLowerCase().includes('storm') ? (
                  <CloudRain className="w-5 h-5 text-sky-500" />
                ) : (
                  <Bell className="w-5 h-5 text-sky-500" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">
                  {item.title}{' '}
                  <span className="font-mono text-xs font-normal opacity-75">
                    · {item.timestamp}
                  </span>
                </div>
                <p className="mt-0.5 text-xs opacity-90">{item.message}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              {isAlarm && (
                <button
                  type="button"
                  onClick={() => onSnoozeAlarm(item.id, item.taskId)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Snooze 5m
                </button>
              )}
              {isRest && (
                <button
                  type="button"
                  onClick={() => onResetRestBreak(item.id)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors"
                >
                  Start Rest Break
                </button>
              )}
              {isHealth && onOpenHealthAdvisor && (
                <button
                  type="button"
                  onClick={() => onOpenHealthAdvisor(item.id)}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <img
                    src={SAGE_PORTRAIT_IMAGE.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                  />
                  <span>Let Sage Advise Me</span>
                </button>
              )}
              {isGoal && onOpenGoals && (
                <button
                  type="button"
                  onClick={() => onOpenGoals(item.id)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-white/80 dark:bg-slate-900/80 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-white dark:hover:bg-slate-900 whitespace-nowrap transition-colors"
                >
                  Open Goals
                </button>
              )}
              {isGoal && onAskSageAboutGoals && (
                <button
                  type="button"
                  onClick={() => onAskSageAboutGoals(item.id)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <img
                    src={SAGE_PORTRAIT_IMAGE.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                  />
                  <span>Ask Sage for Advice</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                aria-label="Dismiss notification"
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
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

