import gearBleHrStrap from '../assets/images/gear_ble_hr_strap_1798562403767.jpg';
import gearBlueLightGlasses from '../assets/images/gear_blue_light_glasses_1798562404934.jpg';
import gearRunningTrainers from '../assets/images/gear_running_trainers_1798562404641.jpg';
import gearSmartScale from '../assets/images/gear_smart_scale_1798562404915.jpg';
import gearStormUmbrella from '../assets/images/gear_storm_umbrella_1798562403809.jpg';
import gearUvSunglasses from '../assets/images/gear_uv_sunglasses_1798562404631.jpg';
import { apiUrl } from './nativeBridge';
import {
  HealthAdvisorTelemetry,
  SensorLiveMetrics,
  WeatherForecast,
} from '../types/telemetry';

export type GearCategory = 'Weather' | 'Sensors & Fitness' | 'Screen & Recovery';

export interface PartnerGearItem {
  id: string;
  title: string;
  subtitle: string;
  category: GearCategory;
  priceRange: string;
  whyRecommended: string;
  partnerLabel: string;
  partnerUrl: string;
  imageSrc?: string;
  searchQuery?: string;
  storeHint?: string;
  osmShopTags?: string[];
  matchReason: (ctx: {
    weather: WeatherForecast | null;
    sensors: SensorLiveMetrics;
    telemetry: HealthAdvisorTelemetry;
  }) => string | null;
}

export const PARTNER_GEAR_CATALOG: PartnerGearItem[] = [
  {
    id: 'storm_umbrella',
    title: 'Wind-Vented Compact Travel Umbrella',
    subtitle: 'Teflon quick-dry canopy · fits running sling or work bag',
    category: 'Weather',
    priceRange: '$24 – $34',
    whyRecommended:
      'Matches live rain and gust advisories in your Daily Plan weather alerts.',
    partnerLabel: 'Affiliate Partner Search',
    partnerUrl: 'https://www.amazon.com/s?k=windproof+compact+travel+umbrella',
    imageSrc: gearStormUmbrella,
    searchQuery: 'windproof compact travel umbrella',
    storeHint: 'Supermarkets, department stores & malls',
    osmShopTags: ['supermarket', 'department_store', 'convenience', 'variety_store', 'mall'],
    matchReason: ({ weather }) =>
      weather?.needsUmbrella
        ? `Rain alert active in ${weather.city} (${weather.precipProbabilityPct}% chance)`
        : null,
  },
  {
    id: 'ble_hr_strap',
    title: 'Dual-Band BLE 5.0 Chest Heart-Rate Strap',
    subtitle: 'Standard GATT 0x180D · pairs live with Terra Daily HR card',
    category: 'Sensors & Fitness',
    priceRange: '$45 – $69',
    whyRecommended:
      'Streams real-time BPM directly into Terra Daily Health & Body sensors.',
    partnerLabel: 'Compatible Sensor Gear',
    partnerUrl: 'https://www.amazon.com/s?k=bluetooth+heart+rate+chest+strap',
    imageSrc: gearBleHrStrap,
    searchQuery: 'bluetooth heart rate chest strap',
    storeHint: 'Sports shops & electronics stores',
    osmShopTags: ['sports', 'electronics', 'mobile_phone'],
    matchReason: ({ sensors }) =>
      !sensors.bleConnected
        ? 'No BLE heart-rate monitor paired right now'
        : null,
  },
  {
    id: 'uv_sunglasses',
    title: 'Polarized Anti-Slip Running Sunglasses',
    subtitle: 'UV400 lens · lightweight frame for midday outdoor walks',
    category: 'Weather',
    priceRange: '$29 – $49',
    whyRecommended:
      'Protects eyes when outdoor UV index climbs during afternoon walks.',
    partnerLabel: 'Affiliate Partner Search',
    partnerUrl: 'https://www.amazon.com/s?k=polarized+running+sunglasses',
    imageSrc: gearUvSunglasses,
    searchQuery: 'polarized running sunglasses',
    storeHint: 'Opticians, sports & apparel stores',
    osmShopTags: ['optician', 'sports', 'fashion', 'clothes', 'department_store', 'mall'],
    matchReason: ({ weather }) =>
      weather && weather.uvIndex >= 5
        ? `UV Index ${weather.uvIndex} detected today`
        : null,
  },
  {
    id: 'running_trainers',
    title: 'Cushioned Daily Road & Walking Trainers',
    subtitle: 'High-stack foam · built for 10,000+ step daily consistency',
    category: 'Sensors & Fitness',
    priceRange: '$95 – $135',
    whyRecommended:
      'Supports daily step targets without excess joint impact.',
    partnerLabel: 'Fitness Gear Pick',
    partnerUrl: 'https://www.amazon.com/s?k=cushioned+daily+running+walking+shoes',
    imageSrc: gearRunningTrainers,
    searchQuery: 'cushioned running walking shoes',
    storeHint: 'Shoe stores & sports shops',
    osmShopTags: ['shoes', 'sports', 'mall'],
    matchReason: ({ telemetry }) =>
      telemetry.totalSteps < telemetry.dailyStepGoal
        ? `${(telemetry.dailyStepGoal - telemetry.totalSteps).toLocaleString()} steps left to goal`
        : 'High-mileage day — support recovery stride',
  },
  {
    id: 'smart_scale',
    title: 'Smart Body Composition & BMI Scale',
    subtitle: 'Fast step-on weight & trend tracking for your Wellness inputs',
    category: 'Sensors & Fitness',
    priceRange: '$28 – $45',
    whyRecommended:
      'Makes morning BMI, WHR, and resting calorie updates effortless.',
    partnerLabel: 'Body Metrics Pick',
    partnerUrl: 'https://www.amazon.com/s?k=smart+bmi+body+composition+scale',
    imageSrc: gearSmartScale,
    searchQuery: 'smart body composition bmi scale',
    storeHint: 'Electronics stores, pharmacies & supermarkets',
    osmShopTags: ['electronics', 'pharmacy', 'department_store', 'supermarket'],
    matchReason: ({ telemetry }) =>
      telemetry.bmi < 18.5 || telemetry.bmi >= 25
        ? `BMI ${telemetry.bmi.toFixed(1)} (${telemetry.bmiCategory})`
        : null,
  },
  {
    id: 'blue_light_glasses',
    title: 'Warm-Tint Screen Fatigue Glasses',
    subtitle: 'Anti-glare lens for evening screen blocks and deep focus',
    category: 'Screen & Recovery',
    priceRange: '$22 – $38',
    whyRecommended:
      'Helps ease eye strain when 24h phone screen sessions run long.',
    partnerLabel: 'Digital Balance Pick',
    partnerUrl: 'https://www.amazon.com/s?k=blue+light+blocking+glasses+anti+glare',
    imageSrc: gearBlueLightGlasses,
    searchQuery: 'blue light blocking glasses',
    storeHint: 'Opticians & pharmacies',
    osmShopTags: ['optician', 'pharmacy', 'department_store'],
    matchReason: ({ telemetry }) =>
      telemetry.totalScreenMinutes >= telemetry.dailyScreenLimitMin
        ? `24h screen time at ${Math.round(telemetry.totalScreenMinutes)}m`
        : null,
  },
];

export type B2BOrgType =
  | 'Gym & Fitness Studio'
  | 'Running Club'
  | 'Employer Wellness'
  | 'University / Sports Team';

export function calculateB2BQuote(
  seats: number,
  billingCycle: 'monthly' | 'annual'
): {
  seats: number;
  unitMonthlyUsd: number;
  monthlyTotalUsd: number;
  annualTotalUsd: number;
  annualSavingsUsd: number;
} {
  const safeSeats = Math.min(10000, Math.max(5, Math.round(seats || 25)));
  let baseMonthlyPerSeat = 2.9;
  if (safeSeats >= 200) {
    baseMonthlyPerSeat = 1.8;
  } else if (safeSeats >= 50) {
    baseMonthlyPerSeat = 2.35;
  }

  const unitMonthlyUsd =
    billingCycle === 'annual'
      ? Math.round(baseMonthlyPerSeat * 0.8 * 100) / 100
      : baseMonthlyPerSeat;
  const monthlyTotalUsd = Math.round(safeSeats * unitMonthlyUsd * 100) / 100;
  const annualTotalUsd = Math.round(monthlyTotalUsd * 12 * 100) / 100;
  const annualSavingsUsd =
    Math.round(safeSeats * baseMonthlyPerSeat * 12 * 0.2 * 100) / 100;

  return {
    seats: safeSeats,
    unitMonthlyUsd,
    monthlyTotalUsd,
    annualTotalUsd,
    annualSavingsUsd,
  };
}

export interface PlanComparisonRow {
  capability: string;
  freeForever: string;
  terraPlus: string;
}

export const PLAN_COMPARISON_ROWS: PlanComparisonRow[] = [
  {
    capability: '24h Phone App Time & Cellular / Wi-Fi Analytics',
    freeForever: 'Included · Unlimited',
    terraPlus: 'Included · Unlimited',
  },
  {
    capability: 'Walking Steps, Accelerometer, GPS & BLE Heart Rate',
    freeForever: 'Included · Full Sensor Access',
    terraPlus: 'Included · Full Sensor Access',
  },
  {
    capability: 'BMI, WHR & Calories Taken vs. Burnt Calculators',
    freeForever: 'Included · Unlimited Logs',
    terraPlus: 'Included · Unlimited Logs',
  },
  {
    capability: 'Daily Task Alarms, 12h Screen Guard & Weather Alerts',
    freeForever: 'Included · Native + Web Alerts',
    terraPlus: 'Included · Native + Web Alerts',
  },
  {
    capability: 'Sage · Personal Health & Symptom Guidance',
    freeForever: 'Included · Live Sage Check-Ins',
    terraPlus: 'Included · Priority Sage Insights',
  },
  {
    capability: 'History Archive & Clinician / Coach Packet Export',
    freeForever: '7-Day Rolling + Text Summary',
    terraPlus: 'Multi-Year Cloud Archive + PDF Packet',
  },
  {
    capability: 'Shared Family & Accountability Circles',
    freeForever: 'Personal Workspace',
    terraPlus: 'Up to 5 Linked Members',
  },
];

export interface SupporterReceipt {
  receiptId: string;
  amountUsd: number;
  tierLabel: string;
  supporterName: string;
  recordedAt: string;
  message: string;
  checkoutUrl?: string;
}

export interface B2BInquiryReceipt {
  inquiryId: string;
  organizationName: string;
  organizationType: B2BOrgType;
  seats: number;
  billingCycle: 'monthly' | 'annual';
  estimatedMonthlyUsd: number;
  estimatedAnnualUsd: number;
  submittedAt: string;
  message: string;
}

export interface WaitlistReceipt {
  waitlistId: string;
  email: string;
  billingPreference: 'monthly' | 'annual';
  joinedAt: string;
  message: string;
}

export async function submitSupporterPledge(payload: {
  amountUsd: number;
  tierLabel: string;
  supporterName: string;
  note: string;
}): Promise<SupporterReceipt> {
  const res = await fetch(apiUrl('/api/monetization/support'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    receipt?: SupporterReceipt;
    error?: string;
  };
  if (!res.ok || !data.receipt) {
    throw new Error(data.error || `Unable to record supporter pledge (${res.status}).`);
  }
  return data.receipt;
}

export async function submitB2BInquiry(payload: {
  organizationName: string;
  organizationType: B2BOrgType;
  contactEmail: string;
  seats: number;
  billingCycle: 'monthly' | 'annual';
}): Promise<B2BInquiryReceipt> {
  const res = await fetch(apiUrl('/api/monetization/b2b-inquiry'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    inquiry?: B2BInquiryReceipt;
    error?: string;
  };
  if (!res.ok || !data.inquiry) {
    throw new Error(data.error || `Unable to submit team inquiry (${res.status}).`);
  }
  return data.inquiry;
}

export async function joinTerraPlusWaitlist(payload: {
  email: string;
  billingPreference: 'monthly' | 'annual';
  preferredName?: string;
}): Promise<WaitlistReceipt> {
  const res = await fetch(apiUrl('/api/monetization/waitlist'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    waitlist?: WaitlistReceipt;
    error?: string;
  };
  if (!res.ok || !data.waitlist) {
    throw new Error(data.error || `Unable to join waitlist (${res.status}).`);
  }
  return data.waitlist;
}

export function buildWellnessSummaryText(
  telemetry: HealthAdvisorTelemetry
): string {
  return [
    'TERRA DAILY — WELLNESS & TELEMETRY SUMMARY',
    `Date: ${telemetry.dateKey}`,
    `Member: ${telemetry.preferredName}`,
    '',
    'BODY COMPOSITION & METABOLIC SUMMARY',
    `- BMI: ${telemetry.bmi.toFixed(1)} (${telemetry.bmiCategory})`,
    `- Waist-to-Hip Ratio (WHR): ${telemetry.whr.toFixed(2)} (${telemetry.whrRisk})`,
    `- Weight / Height: ${telemetry.weightKg} kg / ${telemetry.heightCm} cm`,
    `- Resting Metabolic Rate (BMR): ${telemetry.bmrKcal} kcal/day`,
    '',
    'CALORIE BALANCE & ACTIVITY',
    `- Calories Taken: ${telemetry.caloriesTaken} kcal`,
    `- Total Calories Burnt (BMR + Steps + Workouts): ${telemetry.totalCaloriesBurnt} kcal`,
    `- Net Balance: ${telemetry.netCalories > 0 ? '+' : ''}${telemetry.netCalories} kcal`,
    `- Walking Steps: ${telemetry.totalSteps.toLocaleString()} / ${telemetry.dailyStepGoal.toLocaleString()} (${telemetry.distanceKm} km)`,
    `- Heart Rate: Avg ${telemetry.avgHeartRate} bpm · Resting ${telemetry.restingHeartRate} bpm`,
    '',
    'DIGITAL BALANCE (24H)',
    `- Screen Time: ${telemetry.totalScreenMinutes} min (Budget ${telemetry.dailyScreenLimitMin} min)`,
    `- Cellular Data: ${Math.round(telemetry.totalMobileDataMb)} MB (Cap ${telemetry.dailyDataCapMb} MB)`,
    '',
    'AUTOMATED HEALTH & BALANCE NOTES',
    ...(telemetry.flaggedMetrics.length > 0
      ? telemetry.flaggedMetrics.map((f) => `- ${f}`)
      : ['- All tracked daily readings are within nominal ranges.']),
    '',
    'DISCLAIMER: Informational wellness summary only. Not a medical diagnosis.',
  ].join('\n');
}
