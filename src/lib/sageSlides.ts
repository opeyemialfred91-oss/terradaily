import { getAgeAudienceTier } from './ageTone';
import { formatDataSize, formatDateShort, formatDuration } from './formatters';
import {
  FriendSharingPreferences,
  HealthCheckInFrequency,
  PlannerTask,
  WeatherForecast,
} from '../types/telemetry';

export type SageSlideTopic =
  | 'body'
  | 'steps'
  | 'weather'
  | 'calories'
  | 'affirmation'
  | 'planner'
  | 'maps'
  | 'friends'
  | 'usage';

export interface SageSlideItem {
  id: SageSlideTopic;
  label: string;
  headline: string;
  advice: string;
  metricValue: string;
  metricSub: string;
  actionLabel: string;
  targetTab: 'health' | 'apps' | 'planner' | 'maps' | 'friends' | 'weather';
  focusId?: string;
  preferredPhotoIndex?: number;
}

export interface BuildSageSlidesInput {
  callName: string;
  age?: number;
  period: 'morning' | 'afternoon' | 'evening' | 'night';
  todayKey: string;
  steps: number;
  stepGoal: number;
  distanceKm: number;
  yesterdaySteps?: number | null;
  caloriesTaken: number;
  caloriesBurnt: number;
  waterIntakeMl: number;
  waterGoalMl: number;
  screenMinutes: number;
  dailyScreenLimitMin: number;
  mobileDataMb: number;
  dailyDataCapMb: number;
  wifiDataMb: number;
  affirmation: string;
  affirmationDateKey?: string;
  tasks: PlannerTask[];
  weather: WeatherForecast | null;
  friendSharing?: FriendSharingPreferences;
  onboardingGoals?: string[];
  healthCheckInFrequency?: HealthCheckInFrequency;
  isHistoricalDate?: boolean;
  hasBodyMeasurements?: boolean;
}

export function buildSageTelemetrySlides(
  input: BuildSageSlidesInput
): SageSlideItem[] {
  const {
    callName,
    age,
    period,
    todayKey,
    steps,
    stepGoal,
    distanceKm,
    yesterdaySteps,
    caloriesTaken,
    caloriesBurnt,
    waterIntakeMl,
    waterGoalMl,
    screenMinutes,
    dailyScreenLimitMin,
    mobileDataMb,
    dailyDataCapMb,
    wifiDataMb,
    affirmation,
    affirmationDateKey,
    tasks,
    weather,
    friendSharing,
    onboardingGoals = [],
    healthCheckInFrequency = '',
    isHistoricalDate = false,
    hasBodyMeasurements = true,
  } = input;

  const dateTag = isHistoricalDate ? formatDateShort(todayKey) : '';
  const dayPhrase = isHistoricalDate ? `on ${dateTag}` : 'today';
  const audienceTier = getAgeAudienceTier(age);
  const safeStepGoal = Math.max(1000, stepGoal || 10000);
  const stepPct = Math.round((steps / safeStepGoal) * 100);
  const stepsRemaining = Math.max(0, safeStepGoal - steps);

  let stepsAdvice = '';
  if (steps === 0) {
    stepsAdvice = isHistoricalDate
      ? `No steps were logged on ${dateTag}, ${callName}.`
      : audienceTier === 'child'
      ? `Ready to move today, ${callName}? Even a fun 5-minute walk around gets your steps started!`
      : `No steps logged yet today, ${callName}. A short 5-minute walk will wake up your body and get things going.`;
  } else if (steps >= safeStepGoal) {
    stepsAdvice = isHistoricalDate
      ? `Awesome work reaching your movement goal on ${dateTag}, ${callName}!`
      : `Awesome work reaching your movement goal today, ${callName}! Stretch a little and have a glass of water.`;
  } else if (!isHistoricalDate && (period === 'night' || period === 'evening')) {
    stepsAdvice = `Nice movement today, ${callName}. An easy 10-minute evening walk or gentle stretch will wind your body down nicely.`;
  } else {
    const compareText =
      !isHistoricalDate && typeof yesterdaySteps === 'number' && yesterdaySteps > 0
        ? steps >= yesterdaySteps
          ? ' You are moving even more than yesterday!'
          : ''
        : '';
    stepsAdvice = isHistoricalDate
      ? `You logged ${stepPct}% of your daily walk goal on ${dateTag}.`
      : `You’re making steady progress today (${stepPct}% of your daily walk goal). Keep moving at a pace that feels good.${compareText}`;
  }

  let weatherHeadline = 'Weather & Gear Outlook';
  let weatherAdvice =
    'Turn on location or choose your city in Weather & Gear so Sage can remind you what to wear before you head out.';
  let weatherMetric = 'Live GPS';
  let weatherSub = 'Auto-updates';
  let preferredWeatherPhotoIndex = 0;

  if (weather) {
    weatherHeadline = `${weather.city || 'Local Weather'} · ${Math.round(
      weather.temperatureC
    )}°C (${weather.conditionLabel})`;
    weatherMetric = `${Math.round(weather.temperatureC)}°C`;
    weatherSub = `${weather.precipProbabilityPct}% rain`;
    if (weather.needsUmbrella) {
      preferredWeatherPhotoIndex = 2;
      weatherAdvice = `It looks like it may rain today, ${callName}—keep an umbrella handy if you step outside.`;
    } else if (weather.temperatureC >= 29) {
      preferredWeatherPhotoIndex = 1;
      weatherAdvice = `It is warm outside today, ${callName}. Carry cool water and stick to shade when walking.`;
    } else if (weather.temperatureC <= 13) {
      preferredWeatherPhotoIndex = 3;
      weatherAdvice = `Cool air outside today—wear an extra layer so you stay cozy and comfortable.`;
    } else {
      preferredWeatherPhotoIndex = 0;
      weatherAdvice = `Lovely weather outside right now (${weather.conditionLabel})—a great time for some fresh air.`;
    }
  }

  const safeWaterGoal = Math.max(500, waterGoalMl || 2500);
  const waterRemaining = Math.max(0, safeWaterGoal - waterIntakeMl);
  let caloriesAdvice = '';
  if (caloriesTaken === 0 && waterIntakeMl === 0) {
    caloriesAdvice = isHistoricalDate
      ? `No meals or drinks were logged on ${dateTag}. Open Health & Body to add or review entries.`
      : `Tell Sage what you eat and drink today in Health & Body so he can quietly help you stay nourished and hydrated.`;
  } else if (waterRemaining > 0) {
    caloriesAdvice = isHistoricalDate
      ? `${waterIntakeMl.toLocaleString()} ml logged on ${dateTag} (${waterRemaining.toLocaleString()} ml under your daily target).`
      : audienceTier === 'child'
      ? `Remember to grab a fresh glass of water soon so your body stays energized and ready!`
      : `You are doing fine—having a glass of plain water soon will keep your energy and hydration steady.`;
  } else {
    caloriesAdvice = `Well done hitting your fluid target ${dayPhrase}, ${callName}! Your body is well hydrated.`;
  }

  const isAffirmationFresh =
    affirmation.trim().length > 0 &&
    (!affirmationDateKey || affirmationDateKey === todayKey);

  const todayTasks = tasks.filter((t) => t.dateKey === todayKey);
  const pendingTasks = todayTasks
    .filter((t) => !t.completed)
    .sort((a, b) => a.timeHHMM.localeCompare(b.timeHHMM));
  const nextTask = pendingTasks[0] ?? null;

  let plannerAdvice = '';
  if (todayTasks.length === 0) {
    plannerAdvice =
      period === 'night'
        ? `Getting late, ${callName}—ease off screens, relax your eyes, and rest well tonight.`
        : `Your day is wide open, ${callName}. Add one simple thing you want to get done in Plans & Goals.`;
  } else if (nextTask) {
    plannerAdvice = `Coming up next: "${nextTask.title}" at ${nextTask.timeHHMM}. Take it one step at a time.`;
  } else {
    plannerAdvice = `You finished everything on your list today, ${callName}—nice job!`;
  }

  const screenPct = Math.round(
    (screenMinutes / Math.max(1, dailyScreenLimitMin || 240)) * 100
  );
  const dataPct = Math.round(
    (mobileDataMb / Math.max(1, dailyDataCapMb || 2048)) * 100
  );
  const totalTraffic = mobileDataMb + wifiDataMb;
  const wifiPct =
    totalTraffic > 0 ? Math.round((wifiDataMb / totalTraffic) * 100) : 0;

  let usageAdvice = '';
  if (screenMinutes === 0 && mobileDataMb === 0) {
    usageAdvice = isHistoricalDate
      ? `No phone time was logged on ${dateTag}, ${callName}.`
      : `No phone time logged yet today, ${callName}. Your screen balance updates quietly here.`;
  } else if (screenPct > 100 || dataPct > 100) {
    usageAdvice = isHistoricalDate
      ? `Phone usage was above your daily limit on ${dateTag}.`
      : `You have been on your phone a fair amount today—give your eyes a short 10-minute rest soon.`;
  } else {
    usageAdvice = `Your screen time looks well balanced ${dayPhrase}${wifiPct > 0 ? ' (mostly on Wi-Fi)' : ''}.`;
  }

  const sharedMetrics: string[] = [];
  if (friendSharing?.shareSteps) sharedMetrics.push('Steps');
  if (friendSharing?.shareCalories) sharedMetrics.push('Calories');
  if (friendSharing?.shareScreenTime) sharedMetrics.push('Screen Time');
  const sharingSummary =
    sharedMetrics.length > 0
      ? `Sharing ${sharedMetrics.join(', ')} with your circle.`
      : 'Metrics are currently private — share only what you choose.';

  const checkInCadenceNote =
    healthCheckInFrequency === 'hourly'
      ? ' · Hourly pulse'
      : healthCheckInFrequency === 'weekly'
      ? ' · Weekly check-in'
      : '';

  const baseSlides: Record<SageSlideTopic, SageSlideItem | null> = {
    body: !hasBodyMeasurements
      ? {
          id: 'body',
          label: 'Body & BMI',
          headline: `Add your body measurements for BMI, ${callName}`,
          advice:
            'Body measurement is key to knowing your live BMI, resting energy burn, and tailored hydration zone. Enter your weight and height anytime.',
          metricValue: 'BMI --',
          metricSub: 'Add weight & height',
          actionLabel: 'Enter Body Measurements',
          targetTab: 'health',
          focusId: 'body-metrics-calculator',
        }
      : null,
    steps: {
      id: 'steps',
      label: isHistoricalDate ? `Steps · ${dateTag}` : 'Live Steps',
      headline: isHistoricalDate
        ? `${steps.toLocaleString()} steps on ${dateTag}${checkInCadenceNote}`
        : `${steps.toLocaleString()} steps today, ${callName}${checkInCadenceNote}`,
      advice: stepsAdvice,
      metricValue: `${stepPct}%`,
      metricSub: `${distanceKm.toFixed(2)} km`,
      actionLabel: 'Open Health & Body',
      targetTab: 'health',
    },
    weather: isHistoricalDate
      ? null
      : {
          id: 'weather',
          label: 'Weather & Gear',
          headline: weatherHeadline,
          advice: weatherAdvice,
          metricValue: weatherMetric,
          metricSub: weatherSub,
          actionLabel: 'Weather & Gear',
          targetTab: 'weather',
          preferredPhotoIndex: preferredWeatherPhotoIndex,
        },
    calories: {
      id: 'calories',
      label: isHistoricalDate ? `Fuel & Water · ${dateTag}` : 'Fuel & Water',
      headline: isHistoricalDate
        ? `Calorie Balance & Hydration (${dateTag})`
        : 'Calorie Balance & Hydration Pulse',
      advice: caloriesAdvice,
      metricValue: `${waterIntakeMl.toLocaleString()} ml`,
      metricSub: `${caloriesBurnt.toLocaleString()} kcal out`,
      actionLabel: 'Open Health Inputs',
      targetTab: 'health',
      focusId: 'body-metrics-calculator',
    },
    affirmation: isAffirmationFresh
      ? {
          id: 'affirmation',
          label: 'Affirmation',
          headline: 'Daily Intention & Checkup',
          advice: `“${affirmation.trim()}”`,
          metricValue: isHistoricalDate ? dateTag : 'Today',
          metricSub: 'Daily anchor',
          actionLabel: 'Open Plans & Goals',
          targetTab: 'planner',
          focusId: 'daily-affirmation',
        }
      : null,
    planner: {
      id: 'planner',
      label: isHistoricalDate ? `Plan · ${dateTag}` : 'Today’s Plan',
      headline: nextTask
        ? `${pendingTasks.length} task${pendingTasks.length === 1 ? '' : 's'} left ${dayPhrase}`
        : todayTasks.length > 0
        ? `All ${todayTasks.length} tasks done ${dayPhrase}`
        : !isHistoricalDate && period === 'night'
        ? `Evening Wind-Down, ${callName}`
        : isHistoricalDate
        ? `Plan for ${dateTag}`
        : `Plan Your Day, ${callName}`,
      advice: plannerAdvice,
      metricValue: `${todayTasks.length - pendingTasks.length}/${todayTasks.length}`,
      metricSub: nextTask ? `Next ${nextTask.timeHHMM}` : 'Cleared',
      actionLabel: 'Open Plans',
      targetTab: 'planner',
    },
    maps: {
      id: 'maps',
      label: 'Maps & Lamy',
      headline: '3D World Maps & Lamy Route Guide',
      advice: `Search any destination or walking trail${
        weather?.city ? ` around ${weather.city}` : ''
      } and follow Lamy turn-by-turn in km and miles.`,
      metricValue: '3D Globe',
      metricSub: 'km & miles',
      actionLabel: 'Explore Maps',
      targetTab: 'maps',
    },
    friends: {
      id: 'friends',
      label: 'Friends',
      headline: 'Walk & Thrive With Friends',
      advice: `Connect with accountability partners for steps, hydration, and healthier screen balance. ${sharingSummary}`,
      metricValue: sharedMetrics.length > 0 ? `${sharedMetrics.length} Live` : 'Private',
      metricSub: sharedMetrics.length > 0 ? 'Sharing on' : 'Opt-in sync',
      actionLabel: 'Open Friends',
      targetTab: 'friends',
    },
    usage: {
      id: 'usage',
      label: isHistoricalDate ? `Data & Screen · ${dateTag}` : 'Data & Screen',
      headline: 'Phone Time & Mobile Data Spend',
      advice: usageAdvice,
      metricValue: formatDuration(screenMinutes),
      metricSub: formatDataSize(mobileDataMb),
      actionLabel: 'Inspect Apps',
      targetTab: 'apps',
    },
  };

  // Preference-weighted billboard ranking & frequency algorithm
  const weights: Record<SageSlideTopic, number> = {
    body: !hasBodyMeasurements ? 8 : 0,
    steps: 1,
    weather: isHistoricalDate ? 0 : 1,
    calories: 1,
    affirmation: isAffirmationFresh ? 1 : 0,
    planner: 1,
    maps: 1,
    friends: 1,
    usage: 1,
  };

  for (const goal of onboardingGoals) {
    if (goal === 'calories') {
      weights.calories += 2;
      weights.steps += 1;
    } else if (goal === 'checkup') {
      weights.steps += 2;
      weights.calories += 1;
      if (isAffirmationFresh) weights.affirmation += 1;
    } else if (goal === 'maps') {
      weights.maps += 2;
    } else if (goal === 'weather') {
      weights.weather += 2;
    } else if (goal === 'steps') {
      weights.steps += 2;
    } else if (goal === 'apps') {
      weights.usage += 2;
    }
  }

  // Cadence & live telemetry signal boosts
  if (healthCheckInFrequency === 'hourly') {
    weights.steps += 1;
    weights.calories += 1;
  } else if (healthCheckInFrequency === 'daily') {
    weights.planner += 1;
  }
  if (!isHistoricalDate && weather?.needsUmbrella) weights.weather += 1;
  if (screenPct >= 85 || dataPct >= 85) weights.usage += 1;
  if (pendingTasks.length > 0) weights.planner += 1;

  const availableTopics = (Object.keys(baseSlides) as SageSlideTopic[]).filter(
    (topic) => baseSlides[topic] !== null
  );

  // Build weighted pools where preferred topics occur 2-3x while rotating photos cleanly
  const sortedTopics = [...availableTopics].sort(
    (a, b) => weights[b] - weights[a]
  );
  const slotCounts = new Map<SageSlideTopic, number>();
  for (const topic of sortedTopics) {
    const w = weights[topic];
    const repeats = w >= 3 ? 3 : w >= 2 ? 2 : 1;
    slotCounts.set(topic, repeats);
  }

  const weightedRotation: SageSlideItem[] = [];
  const occurrencesShown = new Map<SageSlideTopic, number>();
  let remaining = true;
  let round = 0;

  while (remaining && round < 4) {
    remaining = false;
    for (const topic of sortedTopics) {
      const targetCount = slotCounts.get(topic) ?? 1;
      const shown = occurrencesShown.get(topic) ?? 0;
      if (shown < targetCount) {
        remaining = true;
        const base = baseSlides[topic];
        if (!base) continue;
        // Avoid placing the exact same topic immediately adjacent when wrapping
        const prevTopic = weightedRotation[weightedRotation.length - 1]?.id;
        if (prevTopic === topic && availableTopics.length > 1 && round > 0) {
          continue;
        }
        const photoOffset = (base.preferredPhotoIndex ?? 0) + shown;
        weightedRotation.push({
          ...base,
          preferredPhotoIndex: photoOffset,
        });
        occurrencesShown.set(topic, shown + 1);
      }
    }
    round += 1;
  }

  return weightedRotation.length > 0
    ? weightedRotation
    : availableTopics.map((t) => baseSlides[t]!);
}
