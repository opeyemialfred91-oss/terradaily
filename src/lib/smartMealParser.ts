export interface SmartParsedMealItem {
  food: string;
  portionCount: number | null;
  portionUnit: string;
  customUnit: string;
  portionText: string;
  source: 'inline' | 'main_portion';
}

export interface SmartMealParseResult {
  isSplit: boolean;
  items: SmartParsedMealItem[];
  needsMainPortion: boolean;
  allHaveInlinePortions: boolean;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  half: 0.5,
  quarter: 0.25,
  couple: 2,
  pair: 2,
  dozen: 12,
};

const MULTI_WORD_NUMBER_PATTERNS: ReadonlyArray<{ pattern: RegExp; value: number }> = [
  { pattern: /^one\s+and\s+(?:a\s+)?half\b/i, value: 1.5 },
  { pattern: /^two\s+and\s+(?:a\s+)?half\b/i, value: 2.5 },
  { pattern: /^three\s+and\s+(?:a\s+)?half\b/i, value: 3.5 },
  { pattern: /^four\s+and\s+(?:a\s+)?half\b/i, value: 4.5 },
  { pattern: /^five\s+and\s+(?:a\s+)?half\b/i, value: 5.5 },
  { pattern: /^(?:a\s+)?half\s+(?:an?|of\s+an?)\b/i, value: 0.5 },
  { pattern: /^half\b/i, value: 0.5 },
  { pattern: /^(?:a\s+)?quarter\s+(?:of\s+)?(?:an?)?\b/i, value: 0.25 },
  { pattern: /^a\s+couple\s+(?:of\s+)?/i, value: 2 },
  { pattern: /^a\s+pair\s+(?:of\s+)?/i, value: 2 },
  { pattern: /^a\s+dozen\s+(?:of\s+)?/i, value: 12 },
];

const UNIT_CANONICAL_MAP: ReadonlyArray<{
  pattern: RegExp;
  portionUnit: string;
  customUnit?: string;
}> = [
  { pattern: /^serving\s+spoons?\b/i, portionUnit: 'serving spoons' },
  { pattern: /^tablespoons?\b|^tbsps?\b|^tbsp\.?\b/i, portionUnit: 'spoons' },
  { pattern: /^teaspoons?\b|^tsps?\b|^tsp\.?\b/i, portionUnit: 'custom', customUnit: 'teaspoons' },
  { pattern: /^spoons?\b/i, portionUnit: 'spoons' },
  { pattern: /^ladles?\b/i, portionUnit: 'custom', customUnit: 'ladles' },
  { pattern: /^scoops?\b/i, portionUnit: 'custom', customUnit: 'scoops' },
  { pattern: /^handfuls?\b/i, portionUnit: 'custom', customUnit: 'handfuls' },
  { pattern: /^bowls?\b/i, portionUnit: 'bowls' },
  { pattern: /^plates?\b/i, portionUnit: 'plates' },
  { pattern: /^cups?\b/i, portionUnit: 'cups' },
  { pattern: /^mugs?\b/i, portionUnit: 'cups' },
  { pattern: /^glasses?\b/i, portionUnit: 'custom', customUnit: 'glasses' },
  { pattern: /^bottles?\b/i, portionUnit: 'custom', customUnit: 'bottles' },
  { pattern: /^cans?\b/i, portionUnit: 'custom', customUnit: 'cans' },
  { pattern: /^pieces?\b|^pcs?\.?\b/i, portionUnit: 'pieces' },
  { pattern: /^packs?\b|^packets?\b/i, portionUnit: 'packs' },
  { pattern: /^slices?\b/i, portionUnit: 'slices' },
  { pattern: /^wraps?\b/i, portionUnit: 'wraps' },
  { pattern: /^servings?\b/i, portionUnit: 'servings' },
  { pattern: /^grams?\b|^g\b/i, portionUnit: 'grams (g)' },
  { pattern: /^millilit(?:er|re)s?\b|^ml\b/i, portionUnit: 'ml' },
  { pattern: /^kg\b|^kilograms?\b/i, portionUnit: 'custom', customUnit: 'kg' },
  { pattern: /^oz\b|^ounces?\b/i, portionUnit: 'custom', customUnit: 'oz' },
  { pattern: /^bars?\b/i, portionUnit: 'custom', customUnit: 'bars' },
  { pattern: /^sticks?\b/i, portionUnit: 'custom', customUnit: 'sticks' },
  { pattern: /^balls?\b/i, portionUnit: 'custom', customUnit: 'balls' },
  { pattern: /^loaves?\b|^loaf\b/i, portionUnit: 'custom', customUnit: 'loaves' },
];

const SINGULAR_UNIT_MAP: Readonly<Record<string, string>> = {
  spoons: 'spoon',
  'serving spoons': 'serving spoon',
  bowls: 'bowl',
  plates: 'plate',
  cups: 'cup',
  pieces: 'piece',
  packs: 'pack',
  slices: 'slice',
  wraps: 'wrap',
  servings: 'serving',
  teaspoons: 'teaspoon',
  ladles: 'ladle',
  scoops: 'scoop',
  handfuls: 'handful',
  glasses: 'glass',
  bottles: 'bottle',
  cans: 'can',
  bars: 'bar',
  sticks: 'stick',
  balls: 'ball',
  loaves: 'loaf',
};

const QUANTITY_LOOKAHEAD =
  '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\.\\d+|\\d+|one\\s+and\\s+(?:a\\s+)?half|two\\s+and\\s+(?:a\\s+)?half|three\\s+and\\s+(?:a\\s+)?half|half(?:\\s+(?:an?|of\\s+an?))?|quarter(?:\\s+of\\s+(?:an?)?)?|a\\s+couple(?:\\s+of)?|a\\s+pair(?:\\s+of)?|a\\s+dozen(?:\\s+of)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|an?|couple|pair|dozen)\\b';

function formatCountNumber(count: number): string {
  if (Number.isInteger(count)) return String(count);
  return String(Math.round(count * 100) / 100);
}

export function formatSmartPortionText(
  count: number | null,
  portionUnit: string,
  customUnit: string
): string {
  if (count === null || !Number.isFinite(count) || count <= 0) return '';
  const countStr = formatCountNumber(count);
  const rawUnit = portionUnit === 'custom' ? customUnit.trim() : portionUnit;
  if (!rawUnit) return '';
  if (rawUnit === 'grams (g)' || rawUnit === 'grams') {
    return `${countStr} g`;
  }
  if (rawUnit === 'ml') {
    return `${countStr} ml`;
  }
  const displayUnit =
    count <= 1 && SINGULAR_UNIT_MAP[rawUnit] ? SINGULAR_UNIT_MAP[rawUnit] : rawUnit;
  return `${countStr} ${displayUnit}`;
}

function capitalizeFoodName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^[-•*:\s]+|[-•*,;:\s]+$/g, '')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function cleanFoodRemainder(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:of|some|x)\s+/i, '')
    .replace(/^[-•*:\s]+|[-•*,;:\s]+$/g, '')
    .replace(/\s+/g, ' ');
}

function matchUnitPrefix(text: string): {
  portionUnit: string;
  customUnit: string;
  remainder: string;
} | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  for (const entry of UNIT_CANONICAL_MAP) {
    const match = trimmed.match(entry.pattern);
    if (match) {
      const rest = trimmed.slice(match[0].length).trim();
      // Reject glued words like "g" matching start of "grilled" (pattern has \b so safe),
      // and ensure "a" or single letters don't overmatch.
      return {
        portionUnit: entry.portionUnit,
        customUnit: entry.customUnit ?? '',
        remainder: cleanFoodRemainder(rest),
      };
    }
  }
  return null;
}

function parseLeadingQuantity(segment: string): {
  count: number;
  rest: string;
  wasWord: boolean;
} | null {
  const trimmed = segment.trim();
  if (!trimmed) return null;

  // Mixed fraction: e.g. "1 1/2 chicken"
  const mixedMatch = trimmed.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)(?=\s|[a-zA-Z]|$)/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (den > 0) {
      const val = whole + num / den;
      if (Number.isFinite(val) && val > 0 && val <= 5000) {
        return {
          count: Math.round(val * 100) / 100,
          rest: trimmed.slice(mixedMatch[0].length).trim(),
          wasWord: false,
        };
      }
    }
  }

  // Simple fraction: e.g. "1/2 plantain"
  const fracMatch = trimmed.match(/^(\d+)\s*\/\s*(\d+)(?=\s|[a-zA-Z]|$)/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (den > 0) {
      const val = num / den;
      if (Number.isFinite(val) && val > 0 && val <= 5000) {
        return {
          count: Math.round(val * 100) / 100,
          rest: trimmed.slice(fracMatch[0].length).trim(),
          wasWord: false,
        };
      }
    }
  }

  // Numeric int or float, optionally glued to a unit like "150g", "250ml", "2pcs", "3x"
  const numMatch = trimmed.match(/^(\d*\.?\d+)(?:\s*x\b)?(?=\s|[a-zA-Z]|$)/i);
  if (numMatch) {
    const val = Number(numMatch[1]);
    const after = trimmed.slice(numMatch[0].length);
    // Avoid treating brand names like "7up" as quantity 7 + food "up"
    if (/^up\b/i.test(after)) return null;
    if (Number.isFinite(val) && val > 0 && val <= 5000 && after.trim().length > 0) {
      return {
        count: Math.round(val * 100) / 100,
        rest: after.trim(),
        wasWord: false,
      };
    }
  }

  // Multi-word number phrases ("one and a half", "half a", "a couple of", etc.)
  for (const entry of MULTI_WORD_NUMBER_PATTERNS) {
    const match = trimmed.match(entry.pattern);
    if (match) {
      const rest = trimmed.slice(match[0].length).trim();
      if (rest.length > 0) {
        return {
          count: entry.value,
          rest,
          wasWord: true,
        };
      }
    }
  }

  // Single-word number ("one chicken", "two eggs", "a banana")
  const wordMatch = trimmed.match(/^([a-zA-Z]+)\s+(.+)$/);
  if (wordMatch) {
    const key = wordMatch[1].toLowerCase();
    const val = NUMBER_WORDS[key];
    if (val !== undefined) {
      return {
        count: val,
        rest: wordMatch[2].trim(),
        wasWord: true,
      };
    }
  }

  return null;
}

function parseTrailingQuantity(segment: string): {
  food: string;
  count: number;
  portionUnit: string;
  customUnit: string;
} | null {
  const trimmed = segment.trim();
  if (!trimmed) return null;

  // Pattern: "chicken x2" or "chicken × 3" or "turkey (3)" or "turkey 3"
  const trailMatch = trimmed.match(
    /^([a-zA-Z][a-zA-Z\s'-]*?)\s*(?:[x×]\s*(\d*\.?\d+)|\((\d*\.?\d+)\))$/i
  );
  if (trailMatch) {
    const count = Number(trailMatch[2] ?? trailMatch[3]);
    const food = cleanFoodRemainder(trailMatch[1]);
    if (food && Number.isFinite(count) && count > 0 && count <= 5000) {
      return {
        food,
        count: Math.round(count * 100) / 100,
        portionUnit: 'pieces',
        customUnit: '',
      };
    }
  }

  return null;
}

// Protected dish phrases that should never be split at "and" / "with"
const PROTECTED_PAIR_PHRASE_RE =
  /^(?:mac(?:aroni)?\s+(?:and|&)\s+cheese|sweet\s+(?:and|&)\s+sour\b.*|salt\s+(?:and|&)\s+pepper\b.*|peanut\s+butter\s+(?:and|&)\s+jelly|pb\s*&\s*j|bread\s+(?:and|&)\s+butter|toast\s+(?:and|&)\s+jam|fish\s+(?:and|&)\s+chips|bang(?:ers)?\s+(?:and|&)\s+mash|oil\s+(?:and|&)\s+vinegar|beans\s+(?:and|&)\s+corn|adalu)$/i;

// Head nouns that represent sauces/condiments/toppings which stay mixed with the main dish
// (e.g. "rice and stew", "rice and chicken stew", "yam and egg sauce", "bread and butter")
const NON_SPLIT_HEAD_NOUNS = new Set([
  'stew',
  'sauce',
  'gravy',
  'soup',
  'curry',
  'oil',
  'butter',
  'margarine',
  'cheese',
  'jam',
  'jelly',
  'honey',
  'sugar',
  'salt',
  'pepper',
  'mayo',
  'mayonnaise',
  'ketchup',
  'cream',
  'syrup',
  'dressing',
  'dip',
  'chutney',
  'relish',
  'paste',
  'spices',
  'spice',
  'seasoning',
  'broth',
  'stock',
  'beans', // e.g. "rice and beans" usually means 4 serving spoons total unless user adds a count/unit
  'milk',
  'water',
]);

// Discrete countable foods (proteins, sides, fruits, baked items) that commonly appear
// without an explicit "1" when paired with a main dish (e.g. "Jollof rice and chicken")
const DEFAULT_SINGLE_SERVING_HEAD_NOUNS = new Set([
  'coleslaw',
  'salad',
  'veggies',
  'vegetables',
  'greens',
  'spinach',
  'efo',
  'ugwu',
  'gbegiri',
  'ewedu',
  'hummus',
  'guacamole',
  'fries',
  'chips',
]);

const DEFAULT_SINGLE_PIECE_HEAD_NOUNS = new Set([
  // Poultry & meats
  'chicken',
  'turkey',
  'beef',
  'meat',
  'pork',
  'lamb',
  'goat',
  'mutton',
  'duck',
  'veal',
  'drumstick',
  'drumsticks',
  'wing',
  'wings',
  'thigh',
  'thighs',
  'breast',
  'breasts',
  'fillet',
  'cutlet',
  'steak',
  'chop',
  'chops',
  'rib',
  'ribs',
  'patty',
  'meatball',
  'meatballs',
  'sausage',
  'sausages',
  'hotdog',
  'bacon',
  'ham',
  'gizzard',
  'gizzards',
  'liver',
  'kidney',
  'tripe',
  'shaki',
  'kpomo',
  'ponmo',
  'suya',
  'kebab',
  'kebabs',
  'skewer',
  'skewers',
  'shawarma',
  'burger',
  'taco',
  'burrito',
  // Seafood
  'fish',
  'tilapia',
  'catfish',
  'salmon',
  'tuna',
  'mackerel',
  'sardine',
  'sardines',
  'titus',
  'croaker',
  'hake',
  'cod',
  'shrimp',
  'shrimps',
  'prawn',
  'prawns',
  'crab',
  'lobster',
  'snail',
  'snails',
  'calamari',
  // Eggs & popular sides / snacks
  'egg',
  'eggs',
  'omelette',
  'omelet',
  'plantain',
  'plantains',
  'dodo',
  'akara',
  'moimoi',
  'moi-moi',
  'okpa',
  'eggroll',
  'meatpie',
  'samosa',
  'puff',
  'donut',
  'doughnut',
  'muffin',
  'croissant',
  'biscuit',
  'cookie',
  'cracker',
  'pancake',
  'waffle',
  'bun',
  'roll',
  'bread',
  'toast',
  'slice',
  'slices',
  'yam',
  'cocoyam',
  'potato',
  'potatoes',
  // Fruits
  'avocado',
  'banana',
  'bananas',
  'apple',
  'apples',
  'orange',
  'oranges',
  'mango',
  'mangoes',
  'pear',
  'pears',
  'peach',
  'pineapple',
  'watermelon',
  'pawpaw',
  'papaya',
  'guava',
  'coconut',
]);

function getLastWordNormalized(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[^a-z\s-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.length > 0 ? words[words.length - 1] : '';
}

function isProtectedPairedDish(rawText: string): boolean {
  const compact = rawText.trim().replace(/\s+/g, ' ');
  return PROTECTED_PAIR_PHRASE_RE.test(compact);
}

function inferDefaultUnitForUncountedAccompaniment(segment: string): {
  portionUnit: string;
  count: number;
} | null {
  const lower = segment.toLowerCase().replace(/[^a-z\s-]/g, ' ').trim().replace(/\s+/g, ' ');
  if (!lower) return null;

  // Multi-word snack exceptions
  if (/\b(?:moi\s+moi|meat\s+pie|egg\s+roll|spring\s+roll|puff\s+puff|hot\s+dog|boiled\s+egg|fried\s+egg|scrambled\s+egg)\b/.test(lower)) {
    return { portionUnit: 'pieces', count: 1 };
  }

  const headNoun = getLastWordNormalized(lower);
  if (!headNoun || NON_SPLIT_HEAD_NOUNS.has(headNoun)) {
    return null;
  }
  if (DEFAULT_SINGLE_SERVING_HEAD_NOUNS.has(headNoun)) {
    return { portionUnit: 'servings', count: 1 };
  }
  if (DEFAULT_SINGLE_PIECE_HEAD_NOUNS.has(headNoun)) {
    return { portionUnit: 'pieces', count: 1 };
  }
  return null;
}

function splitRawSegments(rawText: string): {
  segments: string[];
  hadHardDelimiter: boolean;
  hadConjunction: boolean;
} {
  const normalized = rawText
    .trim()
    .replace(/\r\n?/g, '\n')
    .replace(/\bone\s+and\s+(?:a\s+)?half\b/gi, '1.5')
    .replace(/\btwo\s+and\s+(?:a\s+)?half\b/gi, '2.5')
    .replace(/\bthree\s+and\s+(?:a\s+)?half\b/gi, '3.5')
    .replace(/\bfour\s+and\s+(?:a\s+)?half\b/gi, '4.5')
    .replace(/\bfive\s+and\s+(?:a\s+)?half\b/gi, '5.5');
  if (!normalized) {
    return { segments: [], hadHardDelimiter: false, hadConjunction: false };
  }

  if (isProtectedPairedDish(normalized)) {
    return { segments: [normalized], hadHardDelimiter: false, hadConjunction: false };
  }

  const hadHardDelimiter = /[+;\n&]/.test(normalized);
  let hadConjunction = false;

  // First split on strong list separators: comma, semicolon, newline, plus, ampersand
  const coarse = normalized
    .split(/[,;\n+&]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  // Split on "and" / "with" when followed by a quantity OR a recognizable discrete protein/side/accompaniment
  // while leaving sauces/condiments ("rice and stew", "yam and egg sauce") and blended dishes ("mac and cheese") intact.
  const andWithQtyRe = new RegExp(`\\s+(?:and|with)\\s+(?=${QUANTITY_LOOKAHEAD})`, 'i');
  const genericAndWithRe = /\s+(?:and|with)\s+/i;

  const segments: string[] = [];
  for (const part of coarse) {
    const cleanedPart = part.replace(/^(?:and|with)\s+/i, '').trim();
    if (!cleanedPart) continue;

    if (isProtectedPairedDish(cleanedPart)) {
      segments.push(cleanedPart);
      continue;
    }

    // First try splitting on quantity-anchored conjunctions
    const qtyParts = cleanedPart
      .split(andWithQtyRe)
      .map((s) => s.trim())
      .filter(Boolean);

    if (qtyParts.length > 1) {
      hadConjunction = true;
    }

    for (const qPart of qtyParts) {
      const subChunks = qPart
        .split(genericAndWithRe)
        .map((s) => s.trim())
        .filter(Boolean);

      if (subChunks.length <= 1) {
        segments.push(qPart);
        continue;
      }

      // Merge chunks back together unless the right-hand chunk is a recognizable discrete food accompaniment
      const merged: string[] = [subChunks[0]];
      for (let i = 1; i < subChunks.length; i++) {
        const right = subChunks[i];
        const hasLeadingQty = parseLeadingQuantity(right) !== null;
        const hasTrailingQty = parseTrailingQuantity(right) !== null;
        const inferred = inferDefaultUnitForUncountedAccompaniment(right);
        if (hasLeadingQty || hasTrailingQty || inferred !== null) {
          merged.push(right);
          hadConjunction = true;
        } else {
          merged[merged.length - 1] = `${merged[merged.length - 1]} and ${right}`;
        }
      }
      segments.push(...merged);
    }
  }

  return { segments, hadHardDelimiter, hadConjunction };
}

/**
 * Parses a natural meal entry string alongside the form's main Portion + Unit fields.
 *
 * - Single foods stay untouched as a single entry.
 * - Protected paired dishes ("Mac and cheese", "Rice and stew", "Rice and beans") stay intact.
 * - Combined entries with inline quantities OR recognizable discrete accompaniments
 *   (e.g. "Jollof rice and chicken", "Jollof rice, 1 chicken, 3 turkey") split into separate logs:
 *     - Items with inline quantities keep their exact count and unit (defaulting to "pieces").
 *     - Primary dish without an inline count inherits the main form's Portion + Unit (e.g. "4 serving spoons").
 *     - Secondary discrete proteins/sides without an explicit count default to "1 piece" (or "1 serving" for salads/sides).
 */
export function parseSmartMealInput(params: {
  rawText: string;
  mainPortionCount: number | string | null | undefined;
  mainPortionUnit: string;
  mainCustomUnit?: string;
}): SmartMealParseResult {
  const trimmed = (params.rawText || '').trim();
  const rawMainCount =
    params.mainPortionCount === '' ||
    params.mainPortionCount === null ||
    params.mainPortionCount === undefined
      ? NaN
      : Number(params.mainPortionCount);
  const validMainCount =
    Number.isFinite(rawMainCount) && rawMainCount > 0 && rawMainCount <= 5000
      ? Math.round(rawMainCount * 100) / 100
      : null;
  const mainUnit = params.mainPortionUnit || 'spoons';
  const mainCustom = (params.mainCustomUnit || '').trim();
  const mainPortionText = formatSmartPortionText(validMainCount, mainUnit, mainCustom);

  if (!trimmed) {
    return {
      isSplit: false,
      items: [],
      needsMainPortion: true,
      allHaveInlinePortions: false,
    };
  }

  const { segments, hadHardDelimiter, hadConjunction } = splitRawSegments(trimmed);
  if (segments.length <= 1) {
    return {
      isSplit: false,
      items: [
        {
          food: trimmed,
          portionCount: validMainCount,
          portionUnit: mainUnit,
          customUnit: mainCustom,
          portionText: mainPortionText,
          source: 'main_portion',
        },
      ],
      needsMainPortion: validMainCount === null,
      allHaveInlinePortions: false,
    };
  }

  interface Candidate {
    food: string;
    hasInline: boolean;
    count: number | null;
    portionUnit: string;
    customUnit: string;
    inferredDefault: boolean;
  }

  const candidates: Candidate[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const leading = parseLeadingQuantity(seg);
    if (leading) {
      const unitMatch = matchUnitPrefix(leading.rest);
      const foodCandidate = unitMatch ? unitMatch.remainder : cleanFoodRemainder(leading.rest);
      if (foodCandidate) {
        candidates.push({
          food: capitalizeFoodName(foodCandidate),
          hasInline: true,
          count: leading.count,
          portionUnit: unitMatch ? unitMatch.portionUnit : 'pieces',
          customUnit: unitMatch ? unitMatch.customUnit : '',
          inferredDefault: false,
        });
        continue;
      }
    }

    const trailing = parseTrailingQuantity(seg);
    if (trailing) {
      candidates.push({
        food: capitalizeFoodName(trailing.food),
        hasInline: true,
        count: trailing.count,
        portionUnit: trailing.portionUnit,
        customUnit: trailing.customUnit,
        inferredDefault: false,
      });
      continue;
    }

    const cleaned = capitalizeFoodName(seg);
    if (!cleaned) continue;

    // For items AFTER the first (main) dish, check if it's a recognizable discrete protein/side
    // (like "chicken", "turkey", "grilled fish", "coleslaw") and attribute 1 piece / 1 serving automatically.
    const inferred = i > 0 ? inferDefaultUnitForUncountedAccompaniment(cleaned) : null;
    if (inferred) {
      candidates.push({
        food: cleaned,
        hasInline: true,
        count: inferred.count,
        portionUnit: inferred.portionUnit,
        customUnit: '',
        inferredDefault: true,
      });
      continue;
    }

    candidates.push({
      food: cleaned,
      hasInline: false,
      count: null,
      portionUnit: mainUnit,
      customUnit: mainCustom,
      inferredDefault: false,
    });
  }

  const inlineCount = candidates.filter((c) => c.hasInline).length;
  const shouldSplit =
    candidates.length >= 2 && (inlineCount > 0 || hadHardDelimiter || hadConjunction);

  if (!shouldSplit) {
    return {
      isSplit: false,
      items: [
        {
          food: trimmed,
          portionCount: validMainCount,
          portionUnit: mainUnit,
          customUnit: mainCustom,
          portionText: mainPortionText,
          source: 'main_portion',
        },
      ],
      needsMainPortion: validMainCount === null,
      allHaveInlinePortions: false,
    };
  }

  const items: SmartParsedMealItem[] = candidates.slice(0, 20).map((cand) => {
    if (cand.hasInline && cand.count !== null) {
      return {
        food: cand.food,
        portionCount: cand.count,
        portionUnit: cand.portionUnit,
        customUnit: cand.customUnit,
        portionText: formatSmartPortionText(cand.count, cand.portionUnit, cand.customUnit),
        source: 'inline',
      };
    }
    return {
      food: cand.food,
      portionCount: validMainCount,
      portionUnit: mainUnit,
      customUnit: mainCustom,
      portionText: mainPortionText,
      source: 'main_portion',
    };
  });

  const needsMainPortion = items.some((i) => i.source === 'main_portion');
  const allHaveInlinePortions = items.every((i) => i.source === 'inline');

  return {
    isSplit: true,
    items,
    needsMainPortion,
    allHaveInlinePortions,
  };
}
