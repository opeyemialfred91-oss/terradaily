import { parseDateKeyLocal } from './dateCalendar';

export type ZodiacSignId =
  | 'capricorn'
  | 'aquarius'
  | 'pisces'
  | 'aries'
  | 'taurus'
  | 'gemini'
  | 'cancer'
  | 'leo'
  | 'virgo'
  | 'libra'
  | 'scorpio'
  | 'sagittarius';

export type ZodiacElement = 'Fire' | 'Earth' | 'Air' | 'Water';

export interface ZodiacSeasonInfo {
  id: ZodiacSignId;
  name: string;
  seasonLabel: string;
  dateRange: string;
  element: ZodiacElement;
  meaning: string;
  accentTextClass: string;
  orbitStrokeClass: string;
  glowFillClass: string;
}

const ELEMENT_STYLES: Record<
  ZodiacElement,
  {
    accentTextClass: string;
    orbitStrokeClass: string;
    glowFillClass: string;
  }
> = {
  Fire: {
    accentTextClass: 'text-amber-600 dark:text-amber-400',
    orbitStrokeClass: 'text-amber-500/75 dark:text-amber-400/80',
    glowFillClass: 'fill-amber-500/18 dark:fill-amber-400/20',
  },
  Earth: {
    accentTextClass: 'text-emerald-700 dark:text-emerald-400',
    orbitStrokeClass: 'text-emerald-500/75 dark:text-emerald-400/80',
    glowFillClass: 'fill-emerald-500/18 dark:fill-emerald-400/20',
  },
  Air: {
    accentTextClass: 'text-sky-600 dark:text-sky-400',
    orbitStrokeClass: 'text-sky-500/75 dark:text-sky-400/80',
    glowFillClass: 'fill-sky-500/18 dark:fill-sky-400/20',
  },
  Water: {
    accentTextClass: 'text-indigo-600 dark:text-indigo-400',
    orbitStrokeClass: 'text-indigo-500/75 dark:text-indigo-400/80',
    glowFillClass: 'fill-indigo-500/18 dark:fill-indigo-400/20',
  },
};

const ZODIAC_DEFINITIONS: Record<
  ZodiacSignId,
  { name: string; dateRange: string; element: ZodiacElement; meaning: string }
> = {
  capricorn: {
    name: 'Capricorn',
    dateRange: 'Dec 22 – Jan 19',
    element: 'Earth',
    meaning: 'Season of discipline, steady ambition, and lasting foundations.',
  },
  aquarius: {
    name: 'Aquarius',
    dateRange: 'Jan 20 – Feb 18',
    element: 'Air',
    meaning: 'Season of original thinking, community spark, and fresh perspective.',
  },
  pisces: {
    name: 'Pisces',
    dateRange: 'Feb 19 – Mar 20',
    element: 'Water',
    meaning: 'Season of intuition, empathy, creative flow, and quiet reflection.',
  },
  aries: {
    name: 'Aries',
    dateRange: 'Mar 21 – Apr 19',
    element: 'Fire',
    meaning: 'Season of bold initiative, renewed energy, and fearless starts.',
  },
  taurus: {
    name: 'Taurus',
    dateRange: 'Apr 20 – May 20',
    element: 'Earth',
    meaning: 'Season of grounded patience, comfort, and steady growth.',
  },
  gemini: {
    name: 'Gemini',
    dateRange: 'May 21 – Jun 20',
    element: 'Air',
    meaning: 'Season of curiosity, lively exchange, and adaptable ideas.',
  },
  cancer: {
    name: 'Cancer',
    dateRange: 'Jun 21 – Jul 22',
    element: 'Water',
    meaning: 'Season of emotional warmth, nurturing roots, and protective care.',
  },
  leo: {
    name: 'Leo',
    dateRange: 'Jul 23 – Aug 22',
    element: 'Fire',
    meaning: 'Season of confident warmth, expression, and generous spirit.',
  },
  virgo: {
    name: 'Virgo',
    dateRange: 'Aug 23 – Sep 22',
    element: 'Earth',
    meaning: 'Season of mindful refinement, clarity, and daily wellness.',
  },
  libra: {
    name: 'Libra',
    dateRange: 'Sep 23 – Oct 22',
    element: 'Air',
    meaning: 'Season of balance, harmony, fairness, and thoughtful connection.',
  },
  scorpio: {
    name: 'Scorpio',
    dateRange: 'Oct 23 – Nov 21',
    element: 'Water',
    meaning: 'Season of deep focus, resilience, transformation, and quiet truth.',
  },
  sagittarius: {
    name: 'Sagittarius',
    dateRange: 'Nov 22 – Dec 21',
    element: 'Fire',
    meaning: 'Season of exploration, optimism, vision, and forward momentum.',
  },
};

export function getZodiacSignForMonthDay(
  month: number,
  day: number
): ZodiacSignId {
  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'capricorn';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'aquarius';
  if ((month === 2 && day >= 19) || (month === 3 && day <= 20)) return 'pisces';
  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'aries';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'taurus';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'gemini';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'cancer';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'leo';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'virgo';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'libra';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'scorpio';
  return 'sagittarius';
}

export function getZodiacSeason(dateKey: string): ZodiacSeasonInfo {
  const dt = parseDateKeyLocal(dateKey);
  const month = dt.getMonth() + 1;
  const day = dt.getDate();
  const id = getZodiacSignForMonthDay(month, day);
  const def = ZODIAC_DEFINITIONS[id];
  const palette = ELEMENT_STYLES[def.element];

  return {
    id,
    name: def.name,
    seasonLabel: `${def.name} Season`,
    dateRange: def.dateRange,
    element: def.element,
    meaning: def.meaning,
    ...palette,
  };
}
