import type {
  CalorieLog,
  MacroFieldKey,
  MacroNutrientSources,
  MacroNutrients,
  MealTimeSource,
  NutritionConfidence,
  NutritionSource,
} from '../types/telemetry';

export const MAX_INGREDIENTS = 12;
export const MAX_INGREDIENT_LENGTH = 40;
export const MAX_FOOD_GROUP_TAGS = 6;
export const MAX_FOOD_GROUP_TAG_LENGTH = 24;

export const VALID_MEAL_TIME_SOURCES: readonly MealTimeSource[] = [
  'user_reported',
  'logged_at',
  'estimated_slot',
];

export const VALID_NUTRITION_SOURCES: readonly NutritionSource[] = [
  'user_entered',
  'label_reported',
  'ai_estimated',
  'quick_preset',
];

export const VALID_NUTRITION_CONFIDENCE: readonly NutritionConfidence[] = [
  'low',
  'medium',
  'high',
];

export const MACRO_FIELD_KEYS: readonly MacroFieldKey[] = [
  'proteinG',
  'carbsG',
  'fatG',
  'fiberG',
  'sugarG',
  'sodiumMg',
];

export const MACRO_BOUNDS: Readonly<Record<MacroFieldKey, { min: number; max: number }>> = {
  proteinG: { min: 0, max: 500 },
  carbsG: { min: 0, max: 1000 },
  fatG: { min: 0, max: 500 },
  fiberG: { min: 0, max: 200 },
  sugarG: { min: 0, max: 500 },
  sodiumMg: { min: 0, max: 20000 },
};

const CLOCK_HHMM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const ALLOWED_MACRO_KEY_SET = new Set<string>(MACRO_FIELD_KEYS);
const ALLOWED_TIME_SOURCE_SET = new Set<string>(VALID_MEAL_TIME_SOURCES);
const ALLOWED_NUTRITION_SOURCE_SET = new Set<string>(VALID_NUTRITION_SOURCES);
const ALLOWED_CONFIDENCE_SET = new Set<string>(VALID_NUTRITION_CONFIDENCE);

const ALLOWED_CALORIE_LOG_KEYS = new Set<string>([
  'logId',
  'ownerId',
  'dateKey',
  'label',
  'entryType',
  'calories',
  'category',
  'portion',
  'notes',
  'timeHHMM',
  'timeSource',
  'nutritionSource',
  'nutritionConfidence',
  'ingredients',
  'macros',
  'macroSources',
  'foodGroupTags',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function collapseWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function roundMacroValue(key: MacroFieldKey, value: number): number {
  if (key === 'sodiumMg') {
    return Math.round(value);
  }
  return Math.round(value * 10) / 10;
}

export function isValidMealTimeHHMM(value: unknown): value is string {
  return typeof value === 'string' && CLOCK_HHMM_RE.test(value);
}

export function isValidMealTimeSource(value: unknown): value is MealTimeSource {
  return typeof value === 'string' && ALLOWED_TIME_SOURCE_SET.has(value);
}

export function isValidNutritionSource(value: unknown): value is NutritionSource {
  return typeof value === 'string' && ALLOWED_NUTRITION_SOURCE_SET.has(value);
}

export function isValidNutritionConfidence(
  value: unknown
): value is NutritionConfidence {
  return typeof value === 'string' && ALLOWED_CONFIDENCE_SET.has(value);
}

export function isValidMacroValue(key: MacroFieldKey, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false;
  }
  const bounds = MACRO_BOUNDS[key];
  return value >= bounds.min && value <= bounds.max;
}

/**
 * Normalizes a partial macro record. Missing, null, undefined, non-finite, or
 * out-of-bounds values are excluded and never coerced to zero. Explicit zero
 * values (for example sugarG: 0) are preserved.
 */
export function normalizeMacros(input: unknown): {
  macros: MacroNutrients | undefined;
  invalidFields: MacroFieldKey[];
  unknownFields: string[];
} {
  if (!isPlainObject(input)) {
    return { macros: undefined, invalidFields: [], unknownFields: [] };
  }

  const out: MacroNutrients = {};
  const invalidFields: MacroFieldKey[] = [];
  const unknownFields: string[] = [];

  for (const [key, rawValue] of Object.entries(input)) {
    if (!ALLOWED_MACRO_KEY_SET.has(key)) {
      unknownFields.push(key);
      continue;
    }
    const macroKey = key as MacroFieldKey;
    if (rawValue === undefined) {
      continue;
    }
    if (!isValidMacroValue(macroKey, rawValue)) {
      invalidFields.push(macroKey);
      continue;
    }
    out[macroKey] = roundMacroValue(macroKey, rawValue);
  }

  return {
    macros: Object.keys(out).length > 0 ? out : undefined,
    invalidFields,
    unknownFields,
  };
}

/**
 * Normalizes field-level macro provenance. Rejects invalid provenance strings
 * (such as "label_verified") and excludes provenance entries that do not map
 * to a present macro value when presentMacros is provided.
 */
export function normalizeMacroSources(
  input: unknown,
  presentMacros?: MacroNutrients
): {
  macroSources: MacroNutrientSources | undefined;
  invalidFields: string[];
  orphanedFields: MacroFieldKey[];
} {
  if (!isPlainObject(input)) {
    return { macroSources: undefined, invalidFields: [], orphanedFields: [] };
  }

  const out: MacroNutrientSources = {};
  const invalidFields: string[] = [];
  const orphanedFields: MacroFieldKey[] = [];

  for (const [key, rawValue] of Object.entries(input)) {
    if (!ALLOWED_MACRO_KEY_SET.has(key)) {
      invalidFields.push(key);
      continue;
    }
    if (rawValue === undefined) {
      continue;
    }
    const macroKey = key as MacroFieldKey;
    if (!isValidNutritionSource(rawValue)) {
      invalidFields.push(key);
      continue;
    }
    if (presentMacros !== undefined && presentMacros[macroKey] === undefined) {
      orphanedFields.push(macroKey);
      continue;
    }
    out[macroKey] = rawValue;
  }

  return {
    macroSources: Object.keys(out).length > 0 ? out : undefined,
    invalidFields,
    orphanedFields,
  };
}

/**
 * Normalizes an ingredient list to at most 12 deduplicated non-empty entries,
 * each at most 40 characters.
 */
export function normalizeIngredients(input: unknown): string[] | undefined {
  if (!Array.isArray(input)) {
    return undefined;
  }

  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of input) {
    if (typeof item !== 'string') continue;
    const cleaned = collapseWhitespace(item).slice(0, MAX_INGREDIENT_LENGTH).trim();
    if (cleaned.length === 0) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= MAX_INGREDIENTS) break;
  }

  return out.length > 0 ? out : undefined;
}

export function validateIngredients(input: unknown): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!Array.isArray(input)) {
    return { valid: false, errors: ['ingredients must be an array'] };
  }
  if (input.length > MAX_INGREDIENTS) {
    errors.push(`ingredients exceeds maximum of ${MAX_INGREDIENTS} entries`);
  }
  input.forEach((item, index) => {
    if (typeof item !== 'string') {
      errors.push(`ingredients[${index}] must be a string`);
    } else if (item.length === 0) {
      errors.push(`ingredients[${index}] must not be empty`);
    } else if (item.length > MAX_INGREDIENT_LENGTH) {
      errors.push(
        `ingredients[${index}] exceeds maximum length of ${MAX_INGREDIENT_LENGTH} characters`
      );
    }
  });
  return { valid: errors.length === 0, errors };
}

/**
 * Normalizes food-group tags to at most 6 deduplicated lowercase entries,
 * each at most 24 characters.
 */
export function normalizeFoodGroupTags(input: unknown): string[] | undefined {
  if (!Array.isArray(input)) {
    return undefined;
  }

  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of input) {
    if (typeof item !== 'string') continue;
    const cleaned = collapseWhitespace(item)
      .toLowerCase()
      .slice(0, MAX_FOOD_GROUP_TAG_LENGTH)
      .trim();
    if (cleaned.length === 0) continue;
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= MAX_FOOD_GROUP_TAGS) break;
  }

  return out.length > 0 ? out : undefined;
}

export function validateFoodGroupTags(input: unknown): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!Array.isArray(input)) {
    return { valid: false, errors: ['foodGroupTags must be an array'] };
  }
  if (input.length > MAX_FOOD_GROUP_TAGS) {
    errors.push(`foodGroupTags exceeds maximum of ${MAX_FOOD_GROUP_TAGS} entries`);
  }
  input.forEach((item, index) => {
    if (typeof item !== 'string') {
      errors.push(`foodGroupTags[${index}] must be a string`);
    } else if (item.length === 0) {
      errors.push(`foodGroupTags[${index}] must not be empty`);
    } else if (item.length > MAX_FOOD_GROUP_TAG_LENGTH) {
      errors.push(
        `foodGroupTags[${index}] exceeds maximum length of ${MAX_FOOD_GROUP_TAG_LENGTH} characters`
      );
    }
  });
  return { valid: errors.length === 0, errors };
}

/**
 * Validates optional Stage 12 food-intelligence fields on a CalorieLog.
 * Legacy CalorieLog records with none of the new optional fields pass cleanly.
 */
export function validateCalorieLogNutrition(
  input: Partial<CalorieLog> | Record<string, unknown>
): {
  valid: boolean;
  errors: string[];
} {
  if (!isPlainObject(input)) {
    return { valid: false, errors: ['calorie log must be an object'] };
  }
  const log: Record<string, unknown> = input;
  const errors: string[] = [];

  for (const key of Object.keys(log)) {
    if (!ALLOWED_CALORIE_LOG_KEYS.has(key)) {
      errors.push(`unexpected field: ${key}`);
    }
  }

  const hasTimeHHMM = log.timeHHMM !== undefined;
  const hasTimeSource = log.timeSource !== undefined;
  if (hasTimeHHMM && !isValidMealTimeHHMM(log.timeHHMM)) {
    errors.push('timeHHMM must be a valid 24-hour HH:MM string');
  }
  if (hasTimeSource && !isValidMealTimeSource(log.timeSource)) {
    errors.push('timeSource must be user_reported, logged_at, or estimated_slot');
  }
  if (hasTimeHHMM !== hasTimeSource) {
    errors.push('timeHHMM and timeSource must be provided together');
  }

  if (log.nutritionSource !== undefined && !isValidNutritionSource(log.nutritionSource)) {
    errors.push(
      'nutritionSource must be user_entered, label_reported, ai_estimated, or quick_preset'
    );
  }

  if (
    log.nutritionConfidence !== undefined &&
    !isValidNutritionConfidence(log.nutritionConfidence)
  ) {
    errors.push('nutritionConfidence must be low, medium, or high');
  }

  let validatedMacros: Record<string, unknown> | undefined;
  if (log.macros !== undefined) {
    if (!isPlainObject(log.macros)) {
      errors.push('macros must be an object');
    } else {
      validatedMacros = log.macros;
      const keys = Object.keys(log.macros);
      if (keys.length === 0) {
        errors.push('macros must include at least one nutrient field when present');
      }
      for (const [key, value] of Object.entries(log.macros)) {
        if (!ALLOWED_MACRO_KEY_SET.has(key)) {
          errors.push(`unexpected macro field: ${key}`);
        } else if (!isValidMacroValue(key as MacroFieldKey, value)) {
          const bounds = MACRO_BOUNDS[key as MacroFieldKey];
          errors.push(
            `macros.${key} must be a finite number between ${bounds.min} and ${bounds.max}`
          );
        }
      }
    }
  }

  if (log.macroSources !== undefined) {
    if (!isPlainObject(log.macroSources)) {
      errors.push('macroSources must be an object');
    } else {
      const keys = Object.keys(log.macroSources);
      if (keys.length === 0) {
        errors.push('macroSources must include at least one field when present');
      }
      for (const [key, value] of Object.entries(log.macroSources)) {
        if (!ALLOWED_MACRO_KEY_SET.has(key)) {
          errors.push(`unexpected macroSources field: ${key}`);
          continue;
        }
        if (!isValidNutritionSource(value)) {
          errors.push(`macroSources.${key} must be a valid NutritionSource`);
        }
        if (!validatedMacros || validatedMacros[key] === undefined) {
          errors.push(`macroSources.${key} requires macros.${key} to be present`);
        }
      }
    }
  }

  if (log.ingredients !== undefined) {
    const res = validateIngredients(log.ingredients);
    if (!res.valid) errors.push(...res.errors);
  }

  if (log.foodGroupTags !== undefined) {
    const res = validateFoodGroupTags(log.foodGroupTags);
    if (!res.valid) errors.push(...res.errors);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Resolves provenance for a specific macro field, preferring field-level
 * macroSources over the record-level nutritionSource.
 */
export function resolveEffectiveMacroSource(
  log: Pick<CalorieLog, 'nutritionSource' | 'macroSources'>,
  key: MacroFieldKey
): NutritionSource | undefined {
  if (log.macroSources && log.macroSources[key] !== undefined) {
    return log.macroSources[key];
  }
  return log.nutritionSource;
}

/**
 * Returns true only when timeHHMM reflects an explicitly user-reported
 * consumption time, never logging time or an estimated meal slot.
 */
export function isActualConsumptionTime(
  log: Pick<CalorieLog, 'timeHHMM' | 'timeSource'>
): boolean {
  return isValidMealTimeHHMM(log.timeHHMM) && log.timeSource === 'user_reported';
}

export interface MacroAggregationEntry {
  total: number | null;
  averagePerReported: number | null;
  reportedCount: number;
  missingCount: number;
  coveragePct: number;
  sourceCounts: Partial<Record<NutritionSource, number>>;
}

export interface PartialMacroAggregation {
  intakeLogCount: number;
  logsWithAnyMacro: number;
  byField: Record<MacroFieldKey, MacroAggregationEntry>;
}

/**
 * Safely aggregates partial macro values across intake logs only.
 * Missing macro fields are excluded from totals and averages and are never
 * treated as zero. When no logs report a nutrient, total and average are null.
 */
export function aggregatePartialMacros(
  logs: ReadonlyArray<
    Pick<CalorieLog, 'entryType' | 'macros' | 'nutritionSource' | 'macroSources'>
  >
): PartialMacroAggregation {
  const intakeLogs = logs.filter((entry) => entry.entryType === 'intake');
  const intakeLogCount = intakeLogs.length;

  let logsWithAnyMacro = 0;

  const byField = {} as Record<MacroFieldKey, MacroAggregationEntry>;
  for (const key of MACRO_FIELD_KEYS) {
    let sum = 0;
    let reportedCount = 0;
    const sourceCounts: Partial<Record<NutritionSource, number>> = {};

    for (const log of intakeLogs) {
      const value = log.macros?.[key];
      if (!isValidMacroValue(key, value)) {
        continue;
      }
      sum += value;
      reportedCount += 1;
      const source = resolveEffectiveMacroSource(log, key);
      if (source !== undefined) {
        sourceCounts[source] = (sourceCounts[source] ?? 0) + 1;
      }
    }

    const missingCount = intakeLogCount - reportedCount;
    const total = reportedCount > 0 ? roundMacroValue(key, sum) : null;
    const averagePerReported =
      reportedCount > 0 ? roundMacroValue(key, sum / reportedCount) : null;
    const coveragePct =
      intakeLogCount > 0
        ? Math.round((reportedCount / intakeLogCount) * 1000) / 10
        : 0;

    byField[key] = {
      total,
      averagePerReported,
      reportedCount,
      missingCount,
      coveragePct,
      sourceCounts,
    };
  }

  for (const log of intakeLogs) {
    if (
      log.macros &&
      MACRO_FIELD_KEYS.some((key) => isValidMacroValue(key, log.macros?.[key]))
    ) {
      logsWithAnyMacro += 1;
    }
  }

  return {
    intakeLogCount,
    logsWithAnyMacro,
    byField,
  };
}
