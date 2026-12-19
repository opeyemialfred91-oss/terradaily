export interface AppleHealthImportSummary {
  daysMatched: number;
  dailyMetricsByDate: Record<
    string,
    {
      steps: number;
      distanceKm: number;
      caloriesKcal: number;
      heartRates: number[];
    }
  >;
  latestWeightKg: number | null;
  latestHeightCm: number | null;
  restingHeartRate: number | null;
  totalStepsImported: number;
}

function getXmlAttr(tag: string, attr: string): string | null {
  const regex = new RegExp(`${attr}="([^"]*)"`, 'i');
  const match = regex.exec(tag);
  return match ? match[1] : null;
}

function toDateKey(rawDate: string): string | null {
  const trimmed = rawDate.trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseAppleHealthXml(xmlText: string): AppleHealthImportSummary {
  const daily: AppleHealthImportSummary['dailyMetricsByDate'] = {};
  let latestWeightKg: number | null = null;
  let latestWeightDate = '';
  let latestHeightCm: number | null = null;
  let latestHeightDate = '';
  let restingHeartRate: number | null = null;
  let latestRestingDate = '';

  const recordRegex = /<Record\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = recordRegex.exec(xmlText)) !== null) {
    const tag = match[0];
    const type = getXmlAttr(tag, 'type');
    const rawValue = getXmlAttr(tag, 'value');
    const startDate = getXmlAttr(tag, 'startDate') ?? getXmlAttr(tag, 'creationDate');
    if (!type || !rawValue || !startDate) continue;

    const val = Number(rawValue);
    if (!Number.isFinite(val) || val < 0) continue;

    const dateKey = toDateKey(startDate);
    if (!dateKey) continue;

    const unit = (getXmlAttr(tag, 'unit') ?? '').toLowerCase();

    if (!daily[dateKey]) {
      daily[dateKey] = {
        steps: 0,
        distanceKm: 0,
        caloriesKcal: 0,
        heartRates: [],
      };
    }

    if (type === 'HKQuantityTypeIdentifierStepCount') {
      daily[dateKey].steps += Math.round(val);
    } else if (type === 'HKQuantityTypeIdentifierDistanceWalkingRunning') {
      const km = unit.includes('mi')
        ? val * 1.60934
        : unit === 'm'
        ? val / 1000
        : val;
      daily[dateKey].distanceKm += km;
    } else if (type === 'HKQuantityTypeIdentifierActiveEnergyBurned') {
      const kcal = unit.includes('kj') ? val / 4.184 : val;
      daily[dateKey].caloriesKcal += kcal;
    } else if (type === 'HKQuantityTypeIdentifierHeartRate') {
      if (val >= 30 && val <= 230) {
        daily[dateKey].heartRates.push(val);
      }
    } else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') {
      if (val >= 30 && val <= 140 && startDate >= latestRestingDate) {
        latestRestingDate = startDate;
        restingHeartRate = Math.round(val);
      }
    } else if (type === 'HKQuantityTypeIdentifierBodyMass') {
      const kg = unit.includes('lb') ? val * 0.453592 : val;
      if (kg >= 25 && kg <= 350 && startDate >= latestWeightDate) {
        latestWeightDate = startDate;
        latestWeightKg = Math.round(kg * 10) / 10;
      }
    } else if (type === 'HKQuantityTypeIdentifierHeight') {
      const cm =
        unit === 'm'
          ? val * 100
          : unit.includes('in')
          ? val * 2.54
          : val;
      if (cm >= 90 && cm <= 250 && startDate >= latestHeightDate) {
        latestHeightDate = startDate;
        latestHeightCm = Math.round(cm * 10) / 10;
      }
    }
  }

  let totalStepsImported = 0;
  for (const key of Object.keys(daily)) {
    daily[key].distanceKm = Math.round(daily[key].distanceKm * 100) / 100;
    daily[key].caloriesKcal = Math.round(daily[key].caloriesKcal);
    totalStepsImported += daily[key].steps;
  }

  return {
    daysMatched: Object.keys(daily).length,
    dailyMetricsByDate: daily,
    latestWeightKg,
    latestHeightCm,
    restingHeartRate,
    totalStepsImported,
  };
}

export function parseAppleHealthCsv(csvText: string): AppleHealthImportSummary {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const daily: AppleHealthImportSummary['dailyMetricsByDate'] = {};
  let latestWeightKg: number | null = null;
  let latestHeightCm: number | null = null;
  let totalStepsImported = 0;

  if (lines.length === 0) {
    return {
      daysMatched: 0,
      dailyMetricsByDate: daily,
      latestWeightKg: null,
      latestHeightCm: null,
      restingHeartRate: null,
      totalStepsImported: 0,
    };
  }

  const headers = lines[0]
    .toLowerCase()
    .split(',')
    .map((h) => h.trim());
  const hasHeader = headers.some(
    (h) => h.includes('step') || h.includes('date') || h.includes('calor')
  );
  const startRow = hasHeader ? 1 : 0;

  const colIdx = (names: string[], fallbackIdx: number) => {
    if (!hasHeader) return fallbackIdx;
    const found = headers.findIndex((h) => names.some((n) => h.includes(n)));
    return found >= 0 ? found : -1;
  };

  const dateCol = colIdx(['date', 'day'], 0);
  const stepsCol = colIdx(['step'], 1);
  const distCol = colIdx(['dist', 'km'], 2);
  const calCol = colIdx(['calor', 'kcal', 'energy'], 3);
  const hrCol = colIdx(['heart', 'bpm', 'hr'], 4);
  const weightCol = colIdx(['weight', 'kg'], 5);
  const heightCol = colIdx(['height', 'cm'], 6);

  for (let i = startRow; i < lines.length; i += 1) {
    const parts = lines[i].split(',').map((p) => p.trim());
    if (parts.length < 2) continue;

    const rawDate = dateCol >= 0 ? parts[dateCol] : '';
    const dateKey =
      (rawDate ? toDateKey(rawDate) : null) ??
      toDateKey(new Date().toISOString())!;

    const steps = stepsCol >= 0 ? Math.round(Number(parts[stepsCol]) || 0) : 0;
    const distanceKm =
      distCol >= 0
        ? Math.round((Number(parts[distCol]) || steps * 0.00076) * 100) / 100
        : Math.round(steps * 0.00076 * 100) / 100;
    const caloriesKcal =
      calCol >= 0
        ? Math.round(Number(parts[calCol]) || steps * 0.042)
        : Math.round(steps * 0.042);
    const hr = hrCol >= 0 ? Math.round(Number(parts[hrCol]) || 0) : 0;
    const weight = weightCol >= 0 ? Number(parts[weightCol]) || 0 : 0;
    const height = heightCol >= 0 ? Number(parts[heightCol]) || 0 : 0;

    if (!daily[dateKey]) {
      daily[dateKey] = {
        steps: 0,
        distanceKm: 0,
        caloriesKcal: 0,
        heartRates: [],
      };
    }

    daily[dateKey].steps += Math.max(0, steps);
    daily[dateKey].distanceKm =
      Math.round((daily[dateKey].distanceKm + Math.max(0, distanceKm)) * 100) / 100;
    daily[dateKey].caloriesKcal += Math.max(0, caloriesKcal);
    if (hr >= 35 && hr <= 220) {
      daily[dateKey].heartRates.push(hr);
    }
    if (weight >= 25 && weight <= 350) {
      latestWeightKg = Math.round(weight * 10) / 10;
    }
    if (height >= 90 && height <= 250) {
      latestHeightCm = Math.round(height * 10) / 10;
    }
    totalStepsImported += Math.max(0, steps);
  }

  return {
    daysMatched: Object.keys(daily).length,
    dailyMetricsByDate: daily,
    latestWeightKg,
    latestHeightCm,
    restingHeartRate: null,
    totalStepsImported,
  };
}

export function parseAppleHealthExport(
  fileName: string,
  content: string
): AppleHealthImportSummary {
  const lower = fileName.toLowerCase();
  const trimmed = content.trimStart();
  if (lower.endsWith('.xml') || trimmed.startsWith('<')) {
    return parseAppleHealthXml(content);
  }
  return parseAppleHealthCsv(content);
}
