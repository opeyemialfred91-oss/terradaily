import { FluidCategoryId } from './fluidClassification';

export type FluidVolumeUnit = 'L' | 'cl' | 'ml';

export const FLUID_VOLUME_UNITS: readonly FluidVolumeUnit[] = ['L', 'cl', 'ml'];

export interface FluidVolumeContext {
  category: FluidCategoryId;
  drinkLabel?: string;
  alcoholAbvPct?: number;
}

export interface FluidVolumePreset {
  amountMl: number;
  label: string;
}

const WINE_OR_SPIRITS_PATTERN =
  /\b(wine|merlot|cabernet|chardonnay|sauvignon|pinot|riesling|moscato|syrah|shiraz|malbec|zinfandel|ros[eé]|champagne|prosecco|cava|sherry|port|vermouth|sangria|sake|whisky|whiskey|vodka|gin|rum|tequila|brandy|cognac|bourbon|scotch|liqueur|schnapps|mezcal|absinthe|cocktail|martini|mojito|margarita|negroni|daiquiri|spirit|spirits|shot|shots|espresso)\b/i;

const BEER_OR_CIDER_PATTERN =
  /\b(beer|lager|stout|ale|ipa|pilsner|cider|shandy|radler|malt|guinness|heineken|star|trophy|gulder|harp|budweiser|corona|palm\s*wine)\b/i;

export function isWineOrSpiritsDrink(
  drinkLabel?: string,
  alcoholAbvPct?: number,
  category?: FluidCategoryId
): boolean {
  const cleanLabel = (drinkLabel ?? '').trim();
  if (cleanLabel && WINE_OR_SPIRITS_PATTERN.test(cleanLabel)) {
    return true;
  }
  if (category === 'alcohol') {
    if (cleanLabel && BEER_OR_CIDER_PATTERN.test(cleanLabel)) {
      return false;
    }
    if (typeof alcoholAbvPct === 'number' && Number.isFinite(alcoholAbvPct) && alcoholAbvPct >= 9) {
      return true;
    }
  }
  return false;
}

export function isBeerOrSodaDrink(
  category: FluidCategoryId,
  drinkLabel?: string,
  alcoholAbvPct?: number
): boolean {
  if (category === 'sweetened_soda') return true;
  if (category === 'alcohol') {
    return !isWineOrSpiritsDrink(drinkLabel, alcoholAbvPct, category);
  }
  const cleanLabel = (drinkLabel ?? '').trim();
  return Boolean(cleanLabel && BEER_OR_CIDER_PATTERN.test(cleanLabel));
}

/**
 * Picks the natural everyday volume unit for a drink:
 * - 'ml' for wines, champagne/prosecco, spirits, cocktails, and espresso shots.
 * - 'cl' (displayed as cl / L) for water, soda, beer/cider, juice, milk, tea, coffee, and electrolytes.
 */
export function getPreferredFluidVolumeUnit({
  category,
  drinkLabel,
  alcoholAbvPct,
}: FluidVolumeContext): FluidVolumeUnit {
  if (isWineOrSpiritsDrink(drinkLabel, alcoholAbvPct, category)) {
    return 'ml';
  }
  return 'cl';
}

export function parseFluidVolumeToMl(
  rawValue: string,
  unit: FluidVolumeUnit
): number | null {
  const n = Number(rawValue);
  if (!Number.isFinite(n)) return null;
  const ml =
    unit === 'L'
      ? Math.round(n * 1000)
      : unit === 'cl'
      ? Math.round(n * 10)
      : Math.round(n);
  if (ml < 10 || ml > 5000) return null;
  return ml;
}

export function formatMlAsUnitValue(
  amountMl: number,
  unit: FluidVolumeUnit
): string {
  const safeMl = Number.isFinite(amountMl) ? Math.max(0, Math.round(amountMl)) : 0;
  if (unit === 'L') {
    return (safeMl / 1000).toFixed(2);
  }
  if (unit === 'cl') {
    const cl = safeMl / 10;
    return Number.isInteger(cl) ? String(cl) : cl.toFixed(1);
  }
  return String(safeMl);
}

/**
 * Formats a stored millimetre volume using natural cl/L or ml wording.
 * For cl-preferred drinks, volumes >= 1000 ml (default) switch cleanly to L (e.g. 1.00 L, 1.50 L).
 */
export function formatFluidVolumeDisplay(
  amountMl: number,
  preferredUnit: FluidVolumeUnit,
  preferLitresAtMl = 1000
): string {
  const safeMl = Number.isFinite(amountMl) ? Math.max(0, Math.round(amountMl)) : 0;
  if (preferredUnit === 'ml') {
    return `${safeMl.toLocaleString()} ml`;
  }
  if (preferredUnit === 'L' || safeMl >= preferLitresAtMl) {
    return `${(safeMl / 1000).toFixed(2)} L`;
  }
  return `${formatMlAsUnitValue(safeMl, 'cl')} cl`;
}

/**
 * Formats the complementary secondary unit shown in parentheses beside saved log volumes.
 * - cl/L drinks show e.g. `50 cl` + `(0.50 L)` or `1.00 L` + `(100 cl)`
 * - ml drinks (wines/spirits) show e.g. `150 ml` + `(0.15 L)`
 */
export function formatFluidVolumePair(
  amountMl: number,
  preferredUnit: FluidVolumeUnit
): { primary: string; secondary: string } {
  const safeMl = Number.isFinite(amountMl) ? Math.max(0, Math.round(amountMl)) : 0;
  if (preferredUnit === 'ml') {
    return {
      primary: `${safeMl.toLocaleString()} ml`,
      secondary: `${(safeMl / 1000).toFixed(2)} L`,
    };
  }
  if (safeMl >= 1000) {
    return {
      primary: `${(safeMl / 1000).toFixed(2)} L`,
      secondary: `${formatMlAsUnitValue(safeMl, 'cl')} cl`,
    };
  }
  return {
    primary: `${formatMlAsUnitValue(safeMl, 'cl')} cl`,
    secondary: `${(safeMl / 1000).toFixed(2)} L`,
  };
}

export function getVolumeInputProps(unit: FluidVolumeUnit): {
  min: number;
  max: number;
  step: number | 'any';
  defaultValue: string;
} {
  if (unit === 'L') {
    return { min: 0.01, max: 5, step: 'any', defaultValue: '0.50' };
  }
  if (unit === 'cl') {
    return { min: 1, max: 500, step: 1, defaultValue: '50' };
  }
  return { min: 10, max: 5000, step: 10, defaultValue: '150' };
}

export function getVolumeRangeError(unit: FluidVolumeUnit): string {
  if (unit === 'L') {
    return 'Enter a fluid volume between 0.01 L and 5.00 L.';
  }
  if (unit === 'cl') {
    return 'Enter a fluid volume between 1 cl and 500 cl.';
  }
  return 'Enter a fluid volume between 10 ml and 5,000 ml.';
}

export function getQuickVolumePresetsForDrink(
  ctx: FluidVolumeContext & { displayUnit: FluidVolumeUnit }
): FluidVolumePreset[] {
  let sizesMl: readonly number[];
  if (isWineOrSpiritsDrink(ctx.drinkLabel, ctx.alcoholAbvPct, ctx.category)) {
    sizesMl = [125, 150, 175, 250, 750];
  } else if (isBeerOrSodaDrink(ctx.category, ctx.drinkLabel, ctx.alcoholAbvPct)) {
    sizesMl = [330, 500, 600, 1000];
  } else {
    sizesMl = [250, 500, 750, 1000];
  }

  return sizesMl.map((amountMl) => ({
    amountMl,
    label: formatFluidVolumeDisplay(amountMl, ctx.displayUnit),
  }));
}
