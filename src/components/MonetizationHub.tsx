import { useMemo, useState } from 'react';
import {
  Award,
  Bookmark,
  Building2,
  Check,
  Coffee,
  Download,
  ExternalLink,
  HeartHandshake,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  B2BInquiryReceipt,
  B2BOrgType,
  buildWellnessSummaryText,
  calculateB2BQuote,
  GearCategory,
  joinTerraPlusWaitlist,
  PARTNER_GEAR_CATALOG,
  PLAN_COMPARISON_ROWS,
  submitB2BInquiry,
  submitSupporterPledge,
  SupporterReceipt,
  WaitlistReceipt,
} from '../lib/monetization';
import { trackAnalyticsEvent } from '../lib/monitoring';
import { getNativePlatformSummary } from '../lib/nativeBridge';
import {
  HealthAdvisorTelemetry,
  SensorLiveMetrics,
  WeatherForecast,
} from '../types/telemetry';

interface MonetizationHubProps {
  callName: string;
  userEmail: string | null;
  weather: WeatherForecast | null;
  sensors: SensorLiveMetrics;
  telemetry: HealthAdvisorTelemetry;
  onSyncNativeHealth: () => void;
}

const GEAR_FILTERS: ('All' | GearCategory)[] = [
  'All',
  'Weather',
  'Sensors & Fitness',
  'Screen & Recovery',
];

const TIP_TIERS = [
  { id: 'espresso', label: 'Espresso Boost', amountUsd: 3 },
  { id: 'trail', label: 'Trail Pass', amountUsd: 7 },
  { id: 'sponsor', label: 'Sponsor 1 Month AI', amountUsd: 15 },
];

export function MonetizationHub({
  callName,
  userEmail,
  weather,
  sensors,
  telemetry,
  onSyncNativeHealth,
}: MonetizationHubProps) {
  // Contextual Gear state
  const [gearFilter, setGearFilter] = useState<'All' | GearCategory>('All');
  const [savedGearIds, setSavedGearIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('terra_saved_gear_v1');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  // Plus Comparison & Waitlist state
  const [plusBilling, setPlusBilling] = useState<'annual' | 'monthly'>('annual');
  const [waitlistEmail, setWaitlistEmail] = useState(userEmail ?? '');
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [waitlistReceipt, setWaitlistReceipt] = useState<WaitlistReceipt | null>(null);

  // B2B Licensing Calculator & Inquiry state
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<B2BOrgType>('Gym & Fitness Studio');
  const [orgEmail, setOrgEmail] = useState(userEmail ?? '');
  const [orgSeats, setOrgSeats] = useState(50);
  const [orgBilling, setOrgBilling] = useState<'annual' | 'monthly'>('annual');
  const [b2bBusy, setB2bBusy] = useState(false);
  const [b2bError, setB2bError] = useState<string | null>(null);
  const [b2bReceipt, setB2bReceipt] = useState<B2BInquiryReceipt | null>(null);

  // Supporter Tip Jar state
  const [selectedTipAmount, setSelectedTipAmount] = useState<number>(7);
  const [customTipAmount, setCustomTipAmount] = useState<string>('');
  const [supporterName, setSupporterName] = useState(
    callName && callName !== 'pal' ? callName : ''
  );
  const [supporterNote, setSupporterNote] = useState('');
  const [tipBusy, setTipBusy] = useState(false);
  const [tipError, setTipError] = useState<string | null>(null);
  const [tipReceipt, setTipReceipt] = useState<SupporterReceipt | null>(null);

  const nativeSummary = useMemo(() => getNativePlatformSummary(), []);
  const b2bQuote = useMemo(
    () => calculateB2BQuote(orgSeats, orgBilling),
    [orgSeats, orgBilling]
  );

  const gearList = useMemo(() => {
    const filtered =
      gearFilter === 'All'
        ? PARTNER_GEAR_CATALOG
        : PARTNER_GEAR_CATALOG.filter((item) => item.category === gearFilter);

    return filtered
      .map((item) => ({
        item,
        reason: item.matchReason({ weather, sensors, telemetry }),
      }))
      .sort((a, b) => Number(Boolean(b.reason)) - Number(Boolean(a.reason)));
  }, [gearFilter, weather, sensors, telemetry]);

  const toggleSaveGear = (id: string) => {
    setSavedGearIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      try {
        localStorage.setItem('terra_saved_gear_v1', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleDownloadWellnessSummary = () => {
    const text = buildWellnessSummaryText(telemetry);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `terra-daily-wellness-${telemetry.dateKey}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaitlistError(null);
    setWaitlistBusy(true);
    try {
      const receipt = await joinTerraPlusWaitlist({
        email: waitlistEmail,
        billingPreference: plusBilling,
        preferredName: callName,
      });
      setWaitlistReceipt(receipt);
      trackAnalyticsEvent('monetization_waitlist', { billing: plusBilling });
    } catch (err) {
      setWaitlistError(
        err instanceof Error ? err.message : 'Unable to join waitlist.'
      );
    } finally {
      setWaitlistBusy(false);
    }
  };

  const handleB2BSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setB2bError(null);
    setB2bBusy(true);
    try {
      const receipt = await submitB2BInquiry({
        organizationName: orgName,
        organizationType: orgType,
        contactEmail: orgEmail,
        seats: orgSeats,
        billingCycle: orgBilling,
      });
      setB2bReceipt(receipt);
      trackAnalyticsEvent('monetization_b2b', {
        seats: orgSeats,
        billing: orgBilling,
      });
      setOrgName('');
    } catch (err) {
      setB2bError(
        err instanceof Error ? err.message : 'Unable to submit organization quote.'
      );
    } finally {
      setB2bBusy(false);
    }
  };

  const effectiveTipAmount =
    customTipAmount.trim() !== ''
      ? Math.max(1, Number(customTipAmount) || 0)
      : selectedTipAmount;

  const handleTipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTipError(null);
    setTipBusy(true);
    try {
      const preset = TIP_TIERS.find((t) => t.amountUsd === effectiveTipAmount);
      const receipt = await submitSupporterPledge({
        amountUsd: effectiveTipAmount,
        tierLabel: preset?.label ?? 'Custom Contribution',
        supporterName: supporterName.trim() || callName,
        note: supporterNote.trim(),
      });
      setTipReceipt(receipt);
      trackAnalyticsEvent('monetization_support', {
        amountUsd: effectiveTipAmount,
        hasCheckout: Boolean(receipt.checkoutUrl),
      });
      setSupporterNote('');
    } catch (err) {
      setTipError(
        err instanceof Error ? err.message : 'Unable to log supporter pledge.'
      );
    } finally {
      setTipBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Free-Forever & Privacy Pledge Header */}
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 dark:bg-emerald-500/10 backdrop-blur-md p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Free Forever Guarantee · Zero Health Data Brokers</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50 text-balance">
            Every tracking tool, alarm, weather alert, and AI check-in you use today stays 100% free, {callName}.
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Terra Daily funds servers and AI coaching through optional gear affiliates, gym and employer team licenses, upcoming multi-year cloud add-ons, and voluntary tips—never by selling your BMI, app screen time, or symptom logs.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadWellnessSummary}
          className="min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>Export Wellness Summary</span>
        </button>
      </section>

      {/* 2. Contextual Partner Gear Picks */}
      <section
        id="gear-picks"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Contextual Gear & Sensor Picks
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Affiliate partner picks matched to today’s weather, step load, and Bluetooth sensors · Strictly separate from AI medical advice.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/80">
            {GEAR_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setGearFilter(cat)}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  gearFilter === cat
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {gearList.map(({ item, reason }) => {
            const isSaved = savedGearIds.includes(item.id);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {item.category} · {item.partnerLabel}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {item.priceRange}
                    </span>
                  </div>

                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.subtitle}
                  </div>

                  {reason ? (
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 pt-1">
                      Live match: {reason}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      {item.whyRecommended}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <a
                    href={item.partnerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity hover:opacity-90"
                  >
                    <span>View Gear</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => toggleSaveGear(item.id)}
                    aria-label={isSaved ? `Remove ${item.title} from saved gear` : `Save ${item.title}`}
                    className={`min-h-[38px] min-w-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 transition-colors ${
                      isSaved
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{isSaved ? 'Saved' : 'Save'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Free Forever vs. Upcoming Terra Plus Cloud Add-Ons */}
      <section
        id="terra-plus"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-500" />
              <span>Free Forever Core vs. Optional Terra Plus Add-Ons</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              All existing features stay $0 forever. Optional future cloud upgrades help fund long-term storage and family circles.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/80 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setPlusBilling('annual')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                plusBilling === 'annual'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Annual ($3.67/mo)
            </button>
            <button
              type="button"
              onClick={() => setPlusBilling('monthly')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                plusBilling === 'monthly'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Monthly ($4.99/mo)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Capability</th>
                <th className="py-2.5 px-4 font-semibold text-emerald-700 dark:text-emerald-300">
                  Free Forever ($0)
                </th>
                <th className="py-2.5 pl-4 font-semibold text-slate-900 dark:text-slate-100">
                  Terra Plus (
                  <span className="font-mono tabular-nums">
                    {plusBilling === 'annual' ? '$44/yr' : '$4.99/mo'}
                  </span>
                  )
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {PLAN_COMPARISON_ROWS.map((row) => (
                <tr key={row.capability}>
                  <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                    {row.capability}
                  </td>
                  <td className="py-3 px-4 text-emerald-700 dark:text-emerald-300">
                    {row.freeForever}
                  </td>
                  <td className="py-3 pl-4 text-slate-600 dark:text-slate-300">
                    {row.terraPlus}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form
          onSubmit={handleWaitlistSubmit}
          className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <input
            type="email"
            required
            value={waitlistEmail}
            onChange={(e) => setWaitlistEmail(e.target.value)}
            placeholder="Enter email for optional Terra Plus early access..."
            aria-label="Email for Terra Plus early access waitlist"
            className="flex-1 min-h-[42px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={waitlistBusy}
            className="min-h-[42px] px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            {waitlistBusy ? 'Joining...' : 'Join Terra Plus Waitlist'}
          </button>
        </form>

        {waitlistError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{waitlistError}</p>
        )}
        {waitlistReceipt && (
          <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{waitlistReceipt.message}</span>
          </div>
        )}
      </section>

      {/* 4. Team, Gym & Employer Licensing + Voluntary Supporter Jar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* B2B Licensing */}
        <section
          id="team-licensing"
          className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5"
        >
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-500" />
              <span>Gyms, Running Clubs & Employer Wellness</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Organizations sponsor member seats with team challenge reports so athletes and employees use Terra Daily free.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Member Seats:{' '}
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-50">
                    {b2bQuote.seats} members
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={500}
                  step={5}
                  value={orgSeats}
                  onChange={(e) => setOrgSeats(Number(e.target.value))}
                  aria-label="Organization member seats"
                  className="mt-2 w-full sm:w-64 accent-emerald-600"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/80 self-start">
                <button
                  type="button"
                  onClick={() => setOrgBilling('annual')}
                  className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    orgBilling === 'annual'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Annual (Save 20%)
                </button>
                <button
                  type="button"
                  onClick={() => setOrgBilling('monthly')}
                  className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    orgBilling === 'monthly'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Monthly
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Per Member
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50">
                  ${b2bQuote.unitMonthlyUsd.toFixed(2)}/mo
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Team Total
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  ${b2bQuote.monthlyTotalUsd.toFixed(2)}/mo
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Annualized
                </div>
                <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50">
                  ${b2bQuote.annualTotalUsd.toLocaleString()}
                </div>
              </div>
            </div>

            <form onSubmit={handleB2BSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Gym, club, or company name"
                  aria-label="Organization name"
                  className="min-h-[42px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <select
                  value={orgType}
                  onChange={(e) => setOrgType(e.target.value as B2BOrgType)}
                  aria-label="Organization type"
                  className="min-h-[42px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="Gym & Fitness Studio">Gym &amp; Fitness Studio</option>
                  <option value="Running Club">Running Club</option>
                  <option value="Employer Wellness">Employer Wellness</option>
                  <option value="University / Sports Team">
                    University / Sports Team
                  </option>
                </select>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="email"
                  required
                  value={orgEmail}
                  onChange={(e) => setOrgEmail(e.target.value)}
                  placeholder="Coordinator work or club email"
                  aria-label="Coordinator email"
                  className="flex-1 min-h-[42px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={b2bBusy}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-90 disabled:opacity-60 transition-opacity"
                >
                  {b2bBusy ? 'Submitting...' : 'Request Team License Quote'}
                </button>
              </div>
            </form>

            {b2bError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{b2bError}</p>
            )}
            {b2bReceipt && (
              <div className="p-3.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Award className="w-4 h-4 shrink-0" />
                  <span>{b2bReceipt.message}</span>
                </div>
                <div className="font-mono tabular-nums text-[11px] opacity-85">
                  Estimated: ${b2bReceipt.estimatedMonthlyUsd.toFixed(2)}/mo · $
                  {b2bReceipt.estimatedAnnualUsd.toLocaleString()}/yr ({b2bReceipt.billingCycle})
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Voluntary Community Supporter Tip Jar */}
        <section
          id="supporter-jar"
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5"
        >
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-rose-500" />
              <span>Support Terra Daily (Voluntary Tip Jar)</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Help cover Sage health guidance &amp; cloud server hosting so Terra Daily stays free for everyone.
            </p>
          </div>

          <form onSubmit={handleTipSubmit} className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {TIP_TIERS.map((tier) => {
                const active =
                  customTipAmount.trim() === '' &&
                  selectedTipAmount === tier.amountUsd;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setCustomTipAmount('');
                      setSelectedTipAmount(tier.amountUsd);
                    }}
                    className={`min-h-[58px] p-2.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/12 text-slate-900 dark:text-slate-50'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50">
                      ${tier.amountUsd}
                    </div>
                    <div className="text-[11px] leading-tight mt-0.5">
                      {tier.label}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Custom Amount ($ USD)
                </span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  step="1"
                  value={customTipAmount}
                  onChange={(e) => setCustomTipAmount(e.target.value)}
                  placeholder="Optional custom $"
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Name / Pal Handle
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={supporterName}
                  onChange={(e) => setSupporterName(e.target.value)}
                  placeholder={callName}
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <input
              type="text"
              maxLength={200}
              value={supporterNote}
              onChange={(e) => setSupporterNote(e.target.value)}
              placeholder="Optional note (e.g. Love the umbrella alerts!)"
              aria-label="Optional supporter message"
              className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />

            <button
              type="submit"
              disabled={tipBusy}
              className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Coffee className="w-4 h-4" />
              <span>
                {tipBusy
                  ? 'Recording...'
                  : `Send $${effectiveTipAmount.toFixed(0)} Supporter Pledge`}
              </span>
            </button>
          </form>

          {tipError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{tipError}</p>
          )}
          {tipReceipt && (
            <div className="p-3.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200 space-y-2">
              <div className="font-medium">{tipReceipt.message}</div>
              {tipReceipt.checkoutUrl && (
                <a
                  href={tipReceipt.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold underline"
                >
                  <span>Complete Contribution Checkout</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}
        </section>
      </div>

      {/* 5. Capacitor & Xcode iOS Native Capabilities Inspector */}
      <section
        id="native-capabilities"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-500" />
              <span>Capacitor Native iOS (Xcode) & Android Capabilities</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Current runtime:{' '}
              <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                {nativeSummary.isNative
                  ? `Capacitor ${nativeSummary.platform.toUpperCase()}`
                  : 'Web / PWA Preview (iOS & Android native projects generated)'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onSyncNativeHealth}
            className="min-h-[38px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Test Apple HealthKit / Health Connect Sync
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {nativeSummary.capabilities.map((cap) => (
            <div
              key={cap.id}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {cap.label}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-words">
                {cap.framework}
              </div>
              <div className="pt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                {cap.activeRuntime ? 'Active Now' : 'Configured in Xcode'}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
