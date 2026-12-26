import { MedicalRecord, WaterLog } from '../types/telemetry';
import { getAgeAudienceTier, getAgeSimpleHydrationEmptyNote } from './ageTone';
import { computeMedicalFluidModifiers } from './medicalRecords';

export type FluidCategoryId =
  | 'plain_water'
  | 'electrolyte_ors'
  | 'herbal_unsweetened_tea'
  | 'milk_dairy_alt'
  | 'coffee_caffeinated'
  | 'fruit_juice'
  | 'sweetened_soda'
  | 'alcohol';

export type FluidGlycemicImpact = 'none' | 'low' | 'moderate' | 'high' | 'rebound_hypo';
export type FluidOsmolalityImpact =
  | 'isotonic_pure'
  | 'hyper_retention'
  | 'sustained_nutrient'
  | 'mild_diuretic'
  | 'solute_draw'
  | 'hypertonic_draw'
  | 'dehydrating';

export interface FluidClassificationMeta {
  id: FluidCategoryId;
  shortLabel: string;
  title: string;
  defaultDrinkLabel: string;
  examples: string;
  /** Ratio of ingested volume that effectively restores plasma/extracellular water. Can be negative for alcohol. */
  hydrationFactor: number;
  estimatedSugarGPer100Ml: number;
  osmolalityImpact: FluidOsmolalityImpact;
  glycemicImpact: FluidGlycemicImpact;
  bloodFluidEffect: string;
  bloodSugarEffect: string;
  homeostasisTier: 'optimal' | 'watch' | 'risk';
}

export interface FluidSpecificAnswers {
  // plain_water
  waterType: 'still' | 'mineral' | 'sparkling';
  waterTemp: 'cool' | 'room' | 'warm';
  // electrolyte_ors
  electrolyteFormula: 'zero_sugar' | 'standard_ors' | 'sports_sugar';
  electrolyteReason: 'daily' | 'sweat' | 'illness';
  // herbal_unsweetened_tea
  herbalBlend: 'caffeine_free' | 'green_tea' | 'hibiscus_ginger';
  herbalSweetener: 'none' | 'light_honey' | 'sweetened';
  // milk_dairy_alt
  milkBase: 'dairy' | 'almond_soy_unsweetened' | 'oat' | 'protein_shake';
  milkSweetener: 'plain' | 'light_vanilla' | 'chocolate_sweet';
  // coffee_caffeinated
  coffeeStrength: 'mild_1shot' | 'standard_2shot' | 'strong_3shot' | 'tea_matcha';
  coffeeAddIns: 'black' | 'milk_only' | 'sweet_syrup';
  // fruit_juice
  juicePurity: 'fresh_100' | 'concentrate' | 'nectar_sweetened';
  juiceDilution: 'full' | 'half_water';
  // sweetened_soda
  sodaVariant: 'regular_sugar' | 'zero_diet' | 'energy_drink';
  sodaCaffeine: 'none' | 'cola_light' | 'energy_high';
  // alcohol
  alcoholAbvPct: number;
  alcoholMixer: 'neat_water' | 'dry_tonic' | 'sweet_juice_soda';
  alcoholFoodContext: 'with_food' | 'empty_stomach';
}

export const DEFAULT_FLUID_SPECIFIC_ANSWERS: FluidSpecificAnswers = {
  waterType: 'still',
  waterTemp: 'cool',
  electrolyteFormula: 'standard_ors',
  electrolyteReason: 'daily',
  herbalBlend: 'caffeine_free',
  herbalSweetener: 'none',
  milkBase: 'dairy',
  milkSweetener: 'plain',
  coffeeStrength: 'standard_2shot',
  coffeeAddIns: 'black',
  juicePurity: 'fresh_100',
  juiceDilution: 'full',
  sodaVariant: 'regular_sugar',
  sodaCaffeine: 'cola_light',
  alcoholAbvPct: 5.0,
  alcoholMixer: 'neat_water',
  alcoholFoodContext: 'with_food',
};

export interface ComputedFluidPhysiology {
  hydrationFactor: number;
  sugarGPer100Ml: number;
  caffeineMg: number;
  alcoholAbvPct: number;
  intakeDetailsSummary: string;
  bloodFluidHint: string;
  bloodSugarHint: string;
}

export const VALID_FLUID_CATEGORY_IDS: readonly FluidCategoryId[] = [
  'plain_water',
  'electrolyte_ors',
  'herbal_unsweetened_tea',
  'milk_dairy_alt',
  'coffee_caffeinated',
  'fruit_juice',
  'sweetened_soda',
  'alcohol',
] as const;

export const FLUID_CLASSIFICATIONS: readonly FluidClassificationMeta[] = [
  {
    id: 'plain_water',
    shortLabel: 'Water',
    title: 'Plain / Sparkling Water',
    defaultDrinkLabel: 'Water',
    examples: 'Tap, filtered, mineral, or plain sparkling water',
    hydrationFactor: 1.0,
    estimatedSugarGPer100Ml: 0,
    osmolalityImpact: 'isotonic_pure',
    glycemicImpact: 'none',
    bloodFluidEffect: 'Refreshes your body gently right away',
    bloodSugarEffect: 'No sugar at all',
    homeostasisTier: 'optimal',
  },
  {
    id: 'electrolyte_ors',
    shortLabel: 'Electrolytes',
    title: 'Electrolyte / Rehydration',
    defaultDrinkLabel: 'Electrolyte Drink',
    examples: 'ORS, oral salts, coconut water, low-sugar mineral mix',
    hydrationFactor: 1.15,
    estimatedSugarGPer100Ml: 2.0,
    osmolalityImpact: 'hyper_retention',
    glycemicImpact: 'low',
    bloodFluidEffect: 'Helps your body hold onto fluids after sweat or recovery',
    bloodSugarEffect: 'Light sugar to aid gentle absorption',
    homeostasisTier: 'optimal',
  },
  {
    id: 'herbal_unsweetened_tea',
    shortLabel: 'Herbal Tea',
    title: 'Herbal / Green Tea',
    defaultDrinkLabel: 'Herbal Tea',
    examples: 'Peppermint, chamomile, hibiscus, green tea',
    hydrationFactor: 0.95,
    estimatedSugarGPer100Ml: 0,
    osmolalityImpact: 'isotonic_pure',
    glycemicImpact: 'none',
    bloodFluidEffect: 'Calm, gentle hydration',
    bloodSugarEffect: 'No sugar spike when unsweetened',
    homeostasisTier: 'optimal',
  },
  {
    id: 'milk_dairy_alt',
    shortLabel: 'Milk / Shake',
    title: 'Milk / Plant Milk',
    defaultDrinkLabel: 'Milk / Plant Milk',
    examples: 'Dairy milk, soy/oat/almond milk, light protein shake',
    hydrationFactor: 0.92,
    estimatedSugarGPer100Ml: 4.5,
    osmolalityImpact: 'sustained_nutrient',
    glycemicImpact: 'low',
    bloodFluidEffect: 'Stays with you a little longer to keep you hydrated',
    bloodSugarEffect: 'Gentle, steady energy',
    homeostasisTier: 'optimal',
  },
  {
    id: 'coffee_caffeinated',
    shortLabel: 'Coffee',
    title: 'Coffee / Black Tea',
    defaultDrinkLabel: 'Coffee',
    examples: 'Black coffee, espresso, caffeinated black tea, matcha',
    hydrationFactor: 0.78,
    estimatedSugarGPer100Ml: 0.5,
    osmolalityImpact: 'mild_diuretic',
    glycemicImpact: 'low',
    bloodFluidEffect: 'Can make you lose a bit more water if you drink a lot',
    bloodSugarEffect: 'Low if black; sweet syrups add extra sugar',
    homeostasisTier: 'watch',
  },
  {
    id: 'fruit_juice',
    shortLabel: 'Fruit Juice',
    title: 'Fruit Juice / Smoothie',
    defaultDrinkLabel: 'Fruit Juice',
    examples: 'Orange, pineapple, apple juice, or fruit smoothie',
    hydrationFactor: 0.72,
    estimatedSugarGPer100Ml: 10.0,
    osmolalityImpact: 'solute_draw',
    glycemicImpact: 'moderate',
    bloodFluidEffect: 'Absorbs a bit slower than plain water',
    bloodSugarEffect: 'Can give a quick sugar rise',
    homeostasisTier: 'watch',
  },
  {
    id: 'sweetened_soda',
    shortLabel: 'Soda / Sweet',
    title: 'Soda / Energy Drinks',
    defaultDrinkLabel: 'Sweetened Drink',
    examples: 'Cola, bottled iced tea, energy drinks, malt, syrups',
    hydrationFactor: 0.55,
    estimatedSugarGPer100Ml: 11.0,
    osmolalityImpact: 'hypertonic_draw',
    glycemicImpact: 'high',
    bloodFluidEffect: 'Hydrates less well than plain water and can leave you thirsty',
    bloodSugarEffect: 'Brings a fast burst of sugar',
    homeostasisTier: 'risk',
  },
  {
    id: 'alcohol',
    shortLabel: 'Alcohol',
    title: 'Beer / Wine / Spirits',
    defaultDrinkLabel: 'Alcoholic Drink',
    examples: 'Beer, lager, wine, cocktails, spirits',
    hydrationFactor: -0.35,
    estimatedSugarGPer100Ml: 4.0,
    osmolalityImpact: 'dehydrating',
    glycemicImpact: 'rebound_hypo',
    bloodFluidEffect: 'Makes your body lose water, so pair with extra water',
    bloodSugarEffect: 'Sweet mixers spike energy, then can dip later',
    homeostasisTier: 'risk',
  },
] as const;

export const FLUID_CLASSIFICATION_MAP: Record<FluidCategoryId, FluidClassificationMeta> =
  FLUID_CLASSIFICATIONS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<FluidCategoryId, FluidClassificationMeta>
  );

export function computeFluidPhysiology(
  category: FluidCategoryId,
  answers: FluidSpecificAnswers
): ComputedFluidPhysiology {
  switch (category) {
    case 'plain_water': {
      const typeLabel =
        answers.waterType === 'mineral'
          ? 'Mineral / Alkaline'
          : answers.waterType === 'sparkling'
          ? 'Sparkling'
          : 'Still / Tap';
      const tempLabel =
        answers.waterTemp === 'warm'
          ? 'Warm'
          : answers.waterTemp === 'room'
          ? 'Room temp'
          : 'Chilled';
      return {
        hydrationFactor: answers.waterType === 'mineral' ? 1.03 : 1.0,
        sugarGPer100Ml: 0,
        caffeineMg: 0,
        alcoholAbvPct: 0,
        intakeDetailsSummary: `${typeLabel} · ${tempLabel}`,
        bloodFluidHint:
          answers.waterType === 'mineral'
            ? 'Trace minerals support clean plasma replenishment.'
            : 'Direct, clean blood-fluid restoration.',
        bloodSugarHint: '0 g sugar — neutral blood glucose.',
      };
    }

    case 'electrolyte_ors': {
      const factor =
        answers.electrolyteFormula === 'zero_sugar'
          ? 1.2
          : answers.electrolyteFormula === 'standard_ors'
          ? 1.15
          : 0.95;
      const sugar =
        answers.electrolyteFormula === 'zero_sugar'
          ? 0
          : answers.electrolyteFormula === 'standard_ors'
          ? 2.0
          : 6.0;
      const formulaLabel =
        answers.electrolyteFormula === 'zero_sugar'
          ? 'Zero-sugar electrolytes'
          : answers.electrolyteFormula === 'standard_ors'
          ? 'Standard ORS'
          : 'Sports drink';
      const ctxLabel =
        answers.electrolyteReason === 'sweat'
          ? 'Workout sweat'
          : answers.electrolyteReason === 'illness'
          ? 'Recovery'
          : 'Daily balance';
      return {
        hydrationFactor: factor,
        sugarGPer100Ml: sugar,
        caffeineMg: 0,
        alcoholAbvPct: 0,
        intakeDetailsSummary: `${formulaLabel} · ${ctxLabel}`,
        bloodFluidHint: 'Sodium-potassium balance boosts extracellular retention.',
        bloodSugarHint:
          sugar === 0
            ? '0 g sugar — pure electrolyte absorption.'
            : `~${sugar.toFixed(1)} g sugar / 100 ml supports co-transport.`,
      };
    }

    case 'herbal_unsweetened_tea': {
      const caffeineMg = answers.herbalBlend === 'green_tea' ? 28 : 0;
      const sugar =
        answers.herbalSweetener === 'sweetened'
          ? 6.0
          : answers.herbalSweetener === 'light_honey'
          ? 3.0
          : 0;
      const factor =
        sugar >= 6 ? 0.85 : sugar >= 3 ? 0.91 : caffeineMg > 0 ? 0.92 : 0.96;
      const blendLabel =
        answers.herbalBlend === 'green_tea'
          ? 'Green tea'
          : answers.herbalBlend === 'hibiscus_ginger'
          ? 'Hibiscus / Ginger'
          : 'Caffeine-free herbal';
      const sweetLabel =
        answers.herbalSweetener === 'sweetened'
          ? 'Sweetened'
          : answers.herbalSweetener === 'light_honey'
          ? 'Light honey'
          : 'Unsweetened';
      return {
        hydrationFactor: factor,
        sugarGPer100Ml: sugar,
        caffeineMg,
        alcoholAbvPct: 0,
        intakeDetailsSummary: `${blendLabel} · ${sweetLabel}`,
        bloodFluidHint: 'Gentle plasma hydration with antioxidant polyphenols.',
        bloodSugarHint:
          sugar === 0
            ? '0 g sugar — steady blood glucose.'
            : `Added sweetener adds ~${sugar.toFixed(1)} g sugar / 100 ml.`,
      };
    }

    case 'milk_dairy_alt': {
      const baseSugar =
        answers.milkBase === 'almond_soy_unsweetened'
          ? 0.8
          : answers.milkBase === 'protein_shake'
          ? 2.5
          : answers.milkBase === 'oat'
          ? 4.2
          : 4.8;
      const addSugar =
        answers.milkSweetener === 'chocolate_sweet'
          ? 6.5
          : answers.milkSweetener === 'light_vanilla'
          ? 3.0
          : 0;
      const sugar = Math.round((baseSugar + addSugar) * 10) / 10;
      const factor =
        answers.milkSweetener === 'chocolate_sweet'
          ? 0.8
          : answers.milkBase === 'oat'
          ? 0.88
          : 0.94;
      const baseLabel =
        answers.milkBase === 'almond_soy_unsweetened'
          ? 'Soy / Almond'
          : answers.milkBase === 'oat'
          ? 'Oat milk'
          : answers.milkBase === 'protein_shake'
          ? 'Protein shake'
          : 'Dairy milk';
      const sweetLabel =
        answers.milkSweetener === 'chocolate_sweet'
          ? 'Chocolate / sweet'
          : answers.milkSweetener === 'light_vanilla'
          ? 'Lightly sweetened'
          : 'Plain';
      return {
        hydrationFactor: factor,
        sugarGPer100Ml: sugar,
        caffeineMg: 0,
        alcoholAbvPct: 0,
        intakeDetailsSummary: `${baseLabel} · ${sweetLabel}`,
        bloodFluidHint: 'Protein & minerals slow gastric emptying for lasting fluid retention.',
        bloodSugarHint: `~${sugar.toFixed(1)} g carb/sugar per 100 ml.`,
      };
    }

    case 'coffee_caffeinated': {
      const caffeineMg =
        answers.coffeeStrength === 'strong_3shot'
          ? 240
          : answers.coffeeStrength === 'standard_2shot'
          ? 150
          : answers.coffeeStrength === 'mild_1shot'
          ? 75
          : 55;
      const sugar =
        answers.coffeeAddIns === 'sweet_syrup'
          ? 6.5
          : answers.coffeeAddIns === 'milk_only'
          ? 1.5
          : 0;
      const baseFactor =
        answers.coffeeStrength === 'strong_3shot'
          ? 0.66
          : answers.coffeeStrength === 'standard_2shot'
          ? 0.78
          : answers.coffeeStrength === 'mild_1shot'
          ? 0.85
          : 0.88;
      const factor =
        answers.coffeeAddIns === 'sweet_syrup'
          ? Math.round((baseFactor - 0.08) * 100) / 100
          : baseFactor;
      const strengthLabel =
        answers.coffeeStrength === 'strong_3shot'
          ? 'Strong (~240 mg caffeine)'
          : answers.coffeeStrength === 'standard_2shot'
          ? 'Standard (~150 mg caffeine)'
          : answers.coffeeStrength === 'mild_1shot'
          ? '1 Shot (~75 mg caffeine)'
          : 'Black tea / Matcha (~55 mg)';
      const addLabel =
        answers.coffeeAddIns === 'sweet_syrup'
          ? 'Sweet syrup/sugar'
          : answers.coffeeAddIns === 'milk_only'
          ? 'With milk'
          : 'Black unsweetened';
      return {
        hydrationFactor: factor,
        sugarGPer100Ml: sugar,
        caffeineMg,
        alcoholAbvPct: 0,
        intakeDetailsSummary: `${strengthLabel} · ${addLabel}`,
        bloodFluidHint:
          caffeineMg >= 200
            ? 'Strong caffeine adds mild diuretic fluid loss.'
            : 'Moderate fluid credit unless total daily caffeine stacks high.',
        bloodSugarHint:
          sugar === 0
            ? '0 g sugar — watch cortisol effect on fasting glucose.'
            : `~${sugar.toFixed(1)} g sugar / 100 ml from milk or syrup.`,
      };
    }

    case 'fruit_juice': {
      const baseSugar =
        answers.juicePurity === 'nectar_sweetened'
          ? 13.0
          : answers.juicePurity === 'concentrate'
          ? 11.0
          : 9.0;
      const baseFactor =
        answers.juicePurity === 'nectar_sweetened'
          ? 0.58
          : answers.juicePurity === 'concentrate'
          ? 0.68
          : 0.76;
      const diluted = answers.juiceDilution === 'half_water';
      const sugar = diluted ? Math.round((baseSugar * 0.5) * 10) / 10 : baseSugar;
      const factor = diluted
        ? Math.round(((baseFactor + 1.0) / 2) * 100) / 100
        : baseFactor;
      const purityLabel =
        answers.juicePurity === 'nectar_sweetened'
          ? 'Sweetened juice drink'
          : answers.juicePurity === 'concentrate'
          ? 'From concentrate'
          : '100% fresh / smoothie';
      return {
        hydrationFactor: factor,
        sugarGPer100Ml: sugar,
        caffeineMg: 0,
        alcoholAbvPct: 0,
        intakeDetailsSummary: `${purityLabel} · ${
          diluted ? '50/50 water diluted' : 'Full strength'
        }`,
        bloodFluidHint: diluted
          ? 'Dilution halves solute concentration for cleaner plasma absorption.'
          : 'Concentrated sugars slow gut water uptake.',
        bloodSugarHint: `~${sugar.toFixed(1)} g natural/added sugar per 100 ml.`,
      };
    }

    case 'sweetened_soda': {
      const caffeineMg =
        answers.sodaCaffeine === 'energy_high'
          ? 160
          : answers.sodaCaffeine === 'cola_light'
          ? 35
          : 0;
      const sugar = answers.sodaVariant === 'zero_diet' ? 0 : answers.sodaVariant === 'energy_drink' ? 11.5 : 11.0;
      const factor =
        answers.sodaVariant === 'zero_diet'
          ? caffeineMg > 100
            ? 0.72
            : 0.85
          : answers.sodaVariant === 'energy_drink' || caffeineMg >= 100
          ? 0.45
          : 0.55;
      const variantLabel =
        answers.sodaVariant === 'zero_diet'
          ? 'Zero-sugar / Diet'
          : answers.sodaVariant === 'energy_drink'
          ? 'Energy drink'
          : 'Full-sugar soda';
      const cafLabel =
        caffeineMg >= 100
          ? `~${caffeineMg} mg caffeine`
          : caffeineMg > 0
          ? `~${caffeineMg} mg caffeine`
          : 'Caffeine-free';
      return {
        hydrationFactor: factor,
        sugarGPer100Ml: sugar,
        caffeineMg,
        alcoholAbvPct: 0,
        intakeDetailsSummary: `${variantLabel} · ${cafLabel}`,
        bloodFluidHint:
          sugar > 0
            ? 'Hypertonic syrup & acid draw water toward the gut before absorption.'
            : 'Zero osmotic sugar pull, moderate net water retention.',
        bloodSugarHint:
          sugar === 0
            ? '0 g sugar — minimal direct glucose change.'
            : `Sharp ~${sugar.toFixed(1)} g sugar / 100 ml spike risk.`,
      };
    }

    case 'alcohol': {
      const rawAbv = Number(answers.alcoholAbvPct);
      const abvPct = Number.isFinite(rawAbv)
        ? Math.round(Math.min(95, Math.max(0, rawAbv)) * 10) / 10
        : 5.0;
      const mixerSugar =
        answers.alcoholMixer === 'sweet_juice_soda'
          ? 9.5
          : answers.alcoholMixer === 'dry_tonic'
          ? 3.5
          : 0;
      // Low/0% alcohol beer hydrates positively; higher ABV drives progressive vasopressin inhibition & fluid loss.
      const baseFactor =
        abvPct <= 0.5
          ? 0.82
          : Math.max(-2.5, Math.min(0.65, 0.35 - abvPct * 0.055));
      const mixerPenalty = answers.alcoholMixer === 'sweet_juice_soda' ? 0.08 : 0;
      const factor = Math.round((baseFactor - mixerPenalty) * 100) / 100;
      const mixerLabel =
        answers.alcoholMixer === 'sweet_juice_soda'
          ? 'Sweet soda/juice mixer'
          : answers.alcoholMixer === 'dry_tonic'
          ? 'Dry tonic / wine base'
          : 'Neat / water / soda water';
      const foodLabel =
        answers.alcoholFoodContext === 'empty_stomach'
          ? 'Empty stomach'
          : 'With food';
      return {
        hydrationFactor: factor,
        sugarGPer100Ml: mixerSugar,
        caffeineMg: 0,
        alcoholAbvPct: abvPct,
        intakeDetailsSummary: `${abvPct.toFixed(1)}% ABV · ${mixerLabel} · ${foodLabel}`,
        bloodFluidHint:
          abvPct <= 0.5
            ? 'Alcohol-free (<0.5% ABV) behaves close to regular fluid.'
            : `At ${abvPct.toFixed(1)}% ABV, ADH suppression causes net blood fluid deficit.`,
        bloodSugarHint:
          answers.alcoholFoodContext === 'empty_stomach'
            ? 'Empty-stomach alcohol heightens delayed blood sugar drop risk.'
            : mixerSugar > 0
            ? `Mixer adds ~${mixerSugar.toFixed(1)} g sugar / 100 ml before delayed drop.`
            : 'Watch for delayed hepatic glucose drop over coming hours.',
      };
    }
  }
}

export function isValidFluidCategory(value: unknown): value is FluidCategoryId {
  return (
    typeof value === 'string' &&
    (VALID_FLUID_CATEGORY_IDS as readonly string[]).includes(value)
  );
}

export function inferFluidCategory(
  drinkLabel?: string,
  explicitCategory?: unknown
): FluidCategoryId {
  if (isValidFluidCategory(explicitCategory)) {
    return explicitCategory;
  }
  const text = String(drinkLabel ?? '').toLowerCase();
  if (/(beer|wine|whiskey|whisky|vodka|gin|rum|tequila|cocktail|alcohol|lager|stout|cider)/.test(text)) {
    return 'alcohol';
  }
  if (/(soda|cola|coke|pepsi|fanta|sprite|energy drink|red bull|monster|malt|sweet|syrup|lemonade|boba|iced tea)/.test(text)) {
    return 'sweetened_soda';
  }
  if (/(juice|smoothie|mango|orange|apple|pineapple|cranberry|grape)/.test(text)) {
    return 'fruit_juice';
  }
  if (/(electrolyte|ors|rehydrat|coconut water|mineral salt|pocari|gatorade|powerade|pedialyte)/.test(text)) {
    return 'electrolyte_ors';
  }
  if (/(herbal|chamomile|peppermint|hibiscus|ginger tea|mint tea|green tea|rooibos|infusion)/.test(text)) {
    return 'herbal_unsweetened_tea';
  }
  if (/(milk|soy|oat|almond|kefir|yogurt|lassi|protein shake|shake)/.test(text)) {
    return 'milk_dairy_alt';
  }
  if (/(coffee|espresso|latte|cappuccino|americano|mocha|matcha|black tea|chai|caffeine)/.test(text)) {
    return 'coffee_caffeinated';
  }
  return 'plain_water';
}

export function getFluidClassification(
  drinkLabel?: string,
  explicitCategory?: unknown
): FluidClassificationMeta {
  return FLUID_CLASSIFICATION_MAP[inferFluidCategory(drinkLabel, explicitCategory)];
}

function parseTimeToMinutes(timeHHMM: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(String(timeHHMM || '').trim());
  if (!m) return 12 * 60;
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  return hh * 60 + mm;
}

export interface DailyHydrationHomeostasisSummary {
  totalRawMl: number;
  totalRawL: number;
  netEffectiveHydrationMl: number;
  netEffectiveHydrationL: number;
  estimatedFluidSugarG: number;
  totalAlcoholGrams: number;
  totalCaffeineMg: number;
  pureAndCleanMl: number;
  sweetenedOrJuiceMl: number;
  caffeineMl: number;
  alcoholMl: number;
  entryCount: number;
  longestDryGapMin: number;
  eveningBolusMl: number;
  firstDrinkTime: string | null;
  latestDrinkTime: string | null;
  homeostasisStatus: 'optimal' | 'watch' | 'risk';
  homeostasisLabel: string;
  homeostasisSummary: string;
  riskReasons: string[];
}

export interface HydrationEnvironmentInputs {
  temperatureC: number;
  apparentTempC?: number;
  uvIndex?: number;
}

export function computeAdjustedFluidDemandDeltaMl(params: {
  bmrKcal?: number;
  totalSteps?: number;
  workoutCaloriesBurnt?: number;
  weather?: HydrationEnvironmentInputs | null;
}): number {
  const {
    bmrKcal = 0,
    totalSteps = 0,
    workoutCaloriesBurnt = 0,
    weather = null,
  } = params;

  let deltaMl = 0;

  if (bmrKcal > 0) {
    deltaMl += Math.round(Math.min(250, Math.max(-100, (bmrKcal - 1650) * 0.16)));
  }

  if (totalSteps > 3500) {
    deltaMl += Math.min(600, Math.round(((totalSteps - 3500) / 10000) * 320));
  }

  if (workoutCaloriesBurnt > 0) {
    deltaMl += Math.min(800, Math.round((workoutCaloriesBurnt / 500) * 380));
  }

  if (weather && Number.isFinite(weather.temperatureC)) {
    const thermalC = Math.max(
      weather.temperatureC,
      typeof weather.apparentTempC === 'number' && Number.isFinite(weather.apparentTempC)
        ? weather.apparentTempC
        : weather.temperatureC
    );
    if (thermalC > 24) {
      deltaMl += Math.min(550, Math.round((thermalC - 24) * 35));
    } else if (thermalC < 10) {
      deltaMl += 60;
    }
    if (typeof weather.uvIndex === 'number' && weather.uvIndex >= 6) {
      deltaMl += 80;
    }
  }

  return Math.max(-120, Math.min(1450, deltaMl));
}

export function summarizeDailyHydrationHomeostasis(params: {
  logs: WaterLog[];
  dailyGoalMl: number;
  totalSteps?: number;
  workoutCaloriesBurnt?: number;
  bmrKcal?: number;
  weather?: HydrationEnvironmentInputs | null;
  currentHour?: number;
  age?: number;
  medicalRecord?: MedicalRecord | null;
}): DailyHydrationHomeostasisSummary {
  const {
    logs,
    dailyGoalMl,
    totalSteps = 0,
    workoutCaloriesBurnt = 0,
    bmrKcal = 0,
    weather = null,
    currentHour = new Date().getHours(),
    age,
    medicalRecord = null,
  } = params;
  const audienceTier = getAgeAudienceTier(age);
  const medicalModifiers = computeMedicalFluidModifiers(medicalRecord);

  const sorted = [...logs].sort((a, b) =>
    a.timeHHMM.localeCompare(b.timeHHMM)
  );

  let totalRawMl = 0;
  let netRawFloat = 0;
  let sugarFloat = 0;
  let alcoholGramsFloat = 0;
  let totalCaffeineMg = 0;
  let pureAndCleanMl = 0;
  let sweetenedOrJuiceMl = 0;
  let caffeineMl = 0;
  let alcoholMl = 0;
  let eveningBolusMl = 0;

  for (const log of sorted) {
    const cls = getFluidClassification(log.drinkLabel, log.fluidCategory);
    const factor =
      typeof log.hydrationFactorOverride === 'number' &&
      Number.isFinite(log.hydrationFactorOverride)
        ? log.hydrationFactorOverride
        : cls.hydrationFactor;
    const sugarPer100 =
      typeof log.sugarGPer100Ml === 'number' && Number.isFinite(log.sugarGPer100Ml)
        ? log.sugarGPer100Ml
        : cls.estimatedSugarGPer100Ml;

    totalRawMl += log.amountMl;
    netRawFloat += log.amountMl * factor;
    sugarFloat += (log.amountMl / 100) * sugarPer100;

    if (typeof log.caffeineMg === 'number' && Number.isFinite(log.caffeineMg)) {
      totalCaffeineMg += Math.max(0, log.caffeineMg);
    } else if (cls.id === 'coffee_caffeinated') {
      totalCaffeineMg += 95;
    }

    if (
      cls.id === 'plain_water' ||
      cls.id === 'electrolyte_ors' ||
      cls.id === 'herbal_unsweetened_tea' ||
      cls.id === 'milk_dairy_alt'
    ) {
      pureAndCleanMl += log.amountMl;
    }
    if (cls.id === 'sweetened_soda' || cls.id === 'fruit_juice') {
      sweetenedOrJuiceMl += log.amountMl;
    }
    if (cls.id === 'coffee_caffeinated') {
      caffeineMl += log.amountMl;
    }
    if (cls.id === 'alcohol') {
      alcoholMl += log.amountMl;
      const abv =
        typeof log.alcoholAbvPct === 'number' && Number.isFinite(log.alcoholAbvPct)
          ? log.alcoholAbvPct
          : 5.0;
      alcoholGramsFloat += log.amountMl * (abv / 100) * 0.789;
    }

    const mins = parseTimeToMinutes(log.timeHHMM);
    if (mins >= 20 * 60) {
      eveningBolusMl += log.amountMl;
    }
  }

  let longestDryGapMin = 0;
  for (let i = 1; i < sorted.length; i++) {
    const diff =
      parseTimeToMinutes(sorted[i].timeHHMM) -
      parseTimeToMinutes(sorted[i - 1].timeHHMM);
    if (diff > longestDryGapMin) {
      longestDryGapMin = diff;
    }
  }

  const netEffectiveHydrationMl = Math.round(netRawFloat);
  const totalRawL = Math.round((totalRawMl / 1000) * 100) / 100;
  const netEffectiveHydrationL = Math.round((netEffectiveHydrationMl / 1000) * 100) / 100;
  const estimatedFluidSugarG = Math.round(sugarFloat);
  const totalAlcoholGrams = Math.round(alcoholGramsFloat * 10) / 10;
  totalCaffeineMg = Math.round(totalCaffeineMg);

  const baseGoal = Math.max(500, dailyGoalMl || 2500);
  const demandDeltaMl = computeAdjustedFluidDemandDeltaMl({
    bmrKcal,
    totalSteps,
    workoutCaloriesBurnt,
    weather,
  });
  const uncappedGoal = Math.min(5200, Math.max(500, baseGoal + Math.max(0, demandDeltaMl)));
  const hasStrictMedicalCap = medicalModifiers.dailyFluidCeilingMl !== null;
  const safeGoal = hasStrictMedicalCap
    ? Math.min(uncappedGoal, medicalModifiers.dailyFluidCeilingMl!)
    : medicalModifiers.hasFluidCaution
    ? Math.min(uncappedGoal, Math.max(1500, baseGoal))
    : uncappedGoal;
  const thermalC =
    weather && Number.isFinite(weather.temperatureC)
      ? Math.max(
          weather.temperatureC,
          typeof weather.apparentTempC === 'number' && Number.isFinite(weather.apparentTempC)
            ? weather.apparentTempC
            : weather.temperatureC
        )
      : null;
  const isWarmWeather = thermalC !== null && thermalC >= 27;
  const riskReasons: string[] = [];
  let severityScore = 0;

  if (
    medicalModifiers.dailyFluidCeilingMl !== null &&
    totalRawMl > medicalModifiers.dailyFluidCeilingMl
  ) {
    severityScore += 2;
    riskReasons.push(
      `Your logged fluids (${totalRawL.toFixed(2)} L) are above your saved clinician daily limit of ${(medicalModifiers.dailyFluidCeilingMl / 1000).toFixed(2)} L—pause extra drinks and follow your care plan.`
    );
  } else if (
    medicalModifiers.hasFluidCaution &&
    medicalModifiers.dailyFluidCeilingMl === null &&
    totalRawMl >= 2600
  ) {
    severityScore += 1;
    riskReasons.push(
      'You have logged higher fluid volume today with fluid-retention caution enabled—pace sips carefully and check with your clinician on your daily target.'
    );
  }

  const sugarHighThreshold = medicalModifiers.sugarLoadMultiplier >= 1.2 ? 30 : 45;
  const sugarWatchThreshold = medicalModifiers.sugarLoadMultiplier >= 1.2 ? 18 : 25;
  if (estimatedFluidSugarG >= sugarHighThreshold) {
    severityScore += 2;
    riskReasons.push(
      audienceTier === 'child'
        ? 'You have had quite a few sweet drinks today—try switching to plain water so your body stays happy and refreshed.'
        : medicalModifiers.sugarLoadMultiplier >= 1.2
        ? 'Liquid sugar is elevated relative to your saved glycemic sensitivity—prefer plain unsweetened water over sweet drinks.'
        : 'You have had plenty of sweet drinks today—switching to plain water for your next glass will help avoid an energy crash.'
    );
  } else if (estimatedFluidSugarG >= sugarWatchThreshold) {
    severityScore += 1;
    riskReasons.push(
      audienceTier === 'child'
        ? 'Try having plain water next instead of sweet juice or soda so your energy stays steady.'
        : 'Balancing sweet drinks with plain water keeps your thirst and energy steadier.'
    );
  }

  if (totalAlcoholGrams >= 28 || (alcoholMl > 0 && pureAndCleanMl < alcoholMl)) {
    severityScore += isWarmWeather ? 3 : 2;
    riskReasons.push(
      isWarmWeather
        ? 'Warm weather plus alcohol drains body fluids rapidly—choose plain water or check your fluid plan.'
        : medicalModifiers.alcoholClearanceFactor < 0.85
        ? 'Based on your saved filtration/liver settings, alcohol clears more slowly—pause alcohol and stick to calm plain water.'
        : 'Alcohol makes your body lose water quickly—please follow with plain water.'
    );
  } else if (alcoholMl > 0 && totalAlcoholGrams > 0) {
    severityScore += 1;
    riskReasons.push(
      'Remember to follow alcoholic drinks with plain water within your safe daily fluid limit.'
    );
  }

  const caffeineHighThreshold = medicalModifiers.caffeineClearanceFactor < 0.8 ? 220 : 350;
  if (totalCaffeineMg >= caffeineHighThreshold || (caffeineMl >= 600 && pureAndCleanMl < caffeineMl)) {
    severityScore += 1;
    riskReasons.push(
      medicalModifiers.caffeineClearanceFactor < 0.8
        ? 'Caffeine clears more slowly with your saved medical profile—switch to plain water or caffeine-free drinks.'
        : 'You have had a fair amount of coffee or caffeine today—a glass of plain water next will help keep you comfortable.'
    );
  }

  const activityLoad = totalSteps >= 4000 || workoutCaloriesBurnt >= 200;
  const nearMedicalCeiling =
    medicalModifiers.dailyFluidCeilingMl !== null &&
    totalRawMl >= medicalModifiers.dailyFluidCeilingMl * 0.85;
  if (!hasStrictMedicalCap && totalRawMl === 0 && currentHour >= 11) {
    severityScore += activityLoad || isWarmWeather ? 2 : 1;
    riskReasons.push(
      audienceTier === 'child'
        ? 'You have not logged any water yet today—take a few sips right now so your body stays fresh!'
        : audienceTier === 'older_adult'
        ? 'No drinks recorded yet today—enjoying a gentle glass of water now will help keep you feeling comfortable.'
        : isWarmWeather
        ? 'Warm weather today increases fluid loss—grab a glass of water even before thirst kicks in.'
        : 'You have not logged any fluids yet today—grab a glass of water so your body stays ahead of thirst.'
    );
  } else if (
    !nearMedicalCeiling &&
    !hasStrictMedicalCap &&
    ((currentHour >= 15 &&
      netEffectiveHydrationMl < safeGoal * 0.45 &&
      (activityLoad || totalRawMl > 0)) ||
      (isWarmWeather && activityLoad && netEffectiveHydrationMl < safeGoal * 0.55))
  ) {
    severityScore += 2;
    riskReasons.push(
      audienceTier === 'child'
        ? 'Your body needs more water this afternoon—let’s drink a full glass right away!'
        : isWarmWeather && activityLoad
        ? 'Warm weather and your movement today are using extra fluids—sip a glass or two of water or electrolytes soon.'
        : 'You are running a little low on fluids this afternoon—sipping a glass or two of water soon will help you feel refreshed.'
    );
  } else if (!nearMedicalCeiling && longestDryGapMin >= 300) {
    severityScore += 1;
    riskReasons.push(
      'It has been a while between drinks today—smaller sips every hour or two feel much better on your body than catching up all at once.'
    );
  }

  if (
    !hasStrictMedicalCap &&
    totalRawMl > 4500 &&
    netEffectiveHydrationMl > Math.max(4500, safeGoal + 900)
  ) {
    severityScore += 1;
    riskReasons.push(
      'You have had a lot of fluid today—slow down a little and listen to your thirst so your body stays comfortable.'
    );
  }

  if (eveningBolusMl >= 1000 && totalRawMl > 0 && eveningBolusMl >= totalRawMl * 0.55) {
    riskReasons.push(
      'Most of your drinks came late tonight—sipping steady amounts earlier in the day helps you sleep without waking up.'
    );
  }

  const homeostasisStatus: 'optimal' | 'watch' | 'risk' =
    severityScore >= 2 ? 'risk' : severityScore === 1 ? 'watch' : 'optimal';

  const homeostasisLabel =
    homeostasisStatus === 'risk'
      ? 'Needs Water & Care'
      : homeostasisStatus === 'watch'
      ? 'Gentle Reminder'
      : netEffectiveHydrationMl >= safeGoal * 0.8
      ? 'Great Fluid Balance'
      : 'Doing Well';

  const homeostasisSummary =
    riskReasons.length > 0
      ? riskReasons[0]
      : totalRawMl === 0
      ? getAgeSimpleHydrationEmptyNote(age)
      : audienceTier === 'child'
      ? `Nice job logging your drinks today! Keep sipping water whenever you play or feel thirsty.`
      : audienceTier === 'older_adult'
      ? `You are doing well with your fluids today. Keep sipping calmly at steady intervals.`
      : `Your fluids look steady and well balanced today. Keep taking regular sips when you need them.`;

  return {
    totalRawMl,
    totalRawL,
    netEffectiveHydrationMl,
    netEffectiveHydrationL,
    estimatedFluidSugarG,
    totalAlcoholGrams,
    totalCaffeineMg,
    pureAndCleanMl,
    sweetenedOrJuiceMl,
    caffeineMl,
    alcoholMl,
    entryCount: sorted.length,
    longestDryGapMin,
    eveningBolusMl,
    firstDrinkTime: sorted[0]?.timeHHMM ?? null,
    latestDrinkTime: sorted[sorted.length - 1]?.timeHHMM ?? null,
    homeostasisStatus,
    homeostasisLabel,
    homeostasisSummary,
    riskReasons,
  };
}

export interface BmiWhrFluidBand {
  minL: number;
  maxL: number;
  scaleMaxL: number;
  status: 'too_small' | 'optimal' | 'too_much';
  statusLabel: string;
}

export function computeBmiWhrFluidTargetBand(params: {
  totalRawL: number;
  netEffectiveHydrationL?: number;
  weightKg?: number;
  heightCm?: number;
  waistCm?: number;
  hipCm?: number;
  sex?: 'male' | 'female' | 'non-binary';
  bmrKcal?: number;
  totalSteps?: number;
  workoutCaloriesBurnt?: number;
  weather?: HydrationEnvironmentInputs | null;
  medicalRecord?: MedicalRecord | null;
}): BmiWhrFluidBand {
  const {
    totalRawL,
    netEffectiveHydrationL,
    weightKg = 0,
    heightCm = 0,
    waistCm = 0,
    hipCm = 0,
    sex = 'male',
    bmrKcal = 0,
    totalSteps = 0,
    workoutCaloriesBurnt = 0,
    weather = null,
    medicalRecord = null,
  } = params;

  const medicalModifiers = computeMedicalFluidModifiers(medicalRecord);

  const bmi =
    weightKg > 0 && heightCm > 0 ? weightKg / ((heightCm / 100) * (heightCm / 100)) : 0;
  const whr = waistCm > 0 && hipCm > 0 ? waistCm / hipCm : 0;

  let baseMidL = weightKg > 0 ? weightKg * 0.033 : 2.35;
  if (bmi >= 30) baseMidL += 0.28;
  else if (bmi >= 25) baseMidL += 0.14;
  else if (bmi > 0 && bmi < 18.5) baseMidL -= 0.15;

  const elevatedWhr =
    whr > 0 &&
    ((sex === 'male' && whr >= 0.9) ||
      (sex === 'non-binary' && whr >= 0.85) ||
      (sex === 'female' && whr >= 0.8));
  if (elevatedWhr) {
    baseMidL += 0.12;
  }

  const envActivityDeltaL = medicalModifiers.hasFluidCaution
    ? 0
    : computeAdjustedFluidDemandDeltaMl({
        bmrKcal,
        totalSteps,
        workoutCaloriesBurnt,
        weather,
      }) / 1000;
  baseMidL += envActivityDeltaL;

  const clampedMid = Math.min(4.4, Math.max(2.05, baseMidL));
  let minL = Math.max(1.7, Math.round((clampedMid - 0.35) * 20) / 20);
  let maxL = Math.min(4.95, Math.round((clampedMid + 0.45) * 20) / 20);

  if (medicalModifiers.dailyFluidCeilingMl !== null) {
    const capL = Math.round((medicalModifiers.dailyFluidCeilingMl / 1000) * 100) / 100;
    maxL = capL;
    minL = Math.max(0.4, Math.round(Math.min(minL, Math.max(0.4, capL * 0.72)) * 20) / 20);
  } else if (medicalModifiers.hasFluidCaution) {
    maxL = Math.min(maxL, 2.2);
    minL = Math.min(minL, 1.5);
  }

  const scaleMaxL = Math.round((maxL + 0.9) * 10) / 10;

  const evaluatedHydrationL =
    medicalModifiers.dailyFluidCeilingMl !== null
      ? Math.max(0, totalRawL)
      : typeof netEffectiveHydrationL === 'number' &&
        Number.isFinite(netEffectiveHydrationL) &&
        totalRawL > 0
      ? Math.max(0, netEffectiveHydrationL)
      : totalRawL;

  const status: BmiWhrFluidBand['status'] =
    evaluatedHydrationL < minL
      ? 'too_small'
      : evaluatedHydrationL > maxL
      ? 'too_much'
      : 'optimal';

  const statusLabel =
    status === 'too_small'
      ? 'Too small'
      : status === 'too_much'
      ? medicalModifiers.dailyFluidCeilingMl !== null
        ? 'Above doctor limit'
        : 'Too much'
      : medicalModifiers.dailyFluidCeilingMl !== null
      ? 'Within limit'
      : 'Optimal range';

  return { minL, maxL, scaleMaxL, status, statusLabel };
}
