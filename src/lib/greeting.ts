export type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export function resolveCallName(
  nickname?: string | null,
  googleDisplayName?: string | null
): { callName: string; hasCustomName: boolean } {
  const cleanNick = (nickname ?? '').trim().slice(0, 40);
  if (cleanNick.length > 0) {
    return { callName: cleanNick, hasCustomName: true };
  }

  const firstFromGoogle = (googleDisplayName ?? '').trim().split(/\s+/)[0] ?? '';
  if (firstFromGoogle.length > 0) {
    return { callName: firstFromGoogle.slice(0, 40), hasCustomName: false };
  }

  return { callName: 'pal', hasCustomName: false };
}

export function getTimeOfDayGreeting(
  callName: string,
  now = new Date()
): { headline: string; period: DayPeriod } {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) {
    return { headline: `Good morning, ${callName}!`, period: 'morning' };
  }
  if (hour >= 12 && hour < 17) {
    return { headline: `Good afternoon, ${callName}!`, period: 'afternoon' };
  }
  if (hour >= 17 && hour < 22) {
    return { headline: `Good evening, ${callName}!`, period: 'evening' };
  }
  return { headline: `Still up, ${callName}?`, period: 'night' };
}

export function getPalCompanionLine(params: {
  callName: string;
  hasCustomName: boolean;
  period: DayPeriod;
  steps: number;
  stepGoal: number;
  screenMinutes: number;
  weatherNeedsUmbrella?: boolean;
  weatherCondition?: string;
}): string {
  const {
    callName,
    hasCustomName,
    period,
    steps,
    stepGoal,
    screenMinutes,
    weatherNeedsUmbrella,
    weatherCondition,
  } = params;

  if (weatherNeedsUmbrella) {
    return `Heads up, ${callName} — ${
      weatherCondition ? weatherCondition.toLowerCase() : 'rain'
    } is around today, so grab an umbrella before heading out.`;
  }

  if (steps >= stepGoal) {
    return `You crushed your ${stepGoal.toLocaleString()}-step goal today, ${callName}! Take a breather and celebrate the win.`;
  }

  if (period === 'morning') {
    return hasCustomName
      ? `Ready to take on the morning, ${callName}? Let's get a gentle walk in and pace your screen time.`
      : `Good energy starts small — let's ease into the morning with a few steps and steady screen balance.`;
  }

  if (period === 'afternoon') {
    const remaining = Math.max(0, stepGoal - steps);
    return `Halfway through the day, ${callName} — ${remaining.toLocaleString()} steps left to hit your target when you have a free 15 minutes.`;
  }

  if (period === 'evening') {
    return screenMinutes >= 360
      ? `Long screen day today, ${callName}. Give your eyes a break and wind down comfortably tonight.`
      : `Wrapping up the day nicely, ${callName} — check your planner alarms and relax this evening.`;
  }

  return `Getting late, ${callName} — dim your brightness, rest your eyes, and recharge for tomorrow.`;
}
