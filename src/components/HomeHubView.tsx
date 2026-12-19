import { TOOL_IMAGES } from '../lib/toolImages';
import { NavTab } from '../types/telemetry';

export interface ToolDirectoryEntry {
  id: Exclude<NavTab, 'home'>;
  title: string;
  subtitle: string;
}

export const ALL_TOOL_METADATA: ToolDirectoryEntry[] = [
  {
    id: 'health',
    title: 'Health & Body',
    subtitle: 'Steps, Sage advisor, meals, hydration & vitals',
  },
  {
    id: 'maps',
    title: '3D Maps',
    subtitle: 'Explore the globe and follow step-by-step routes',
  },
  {
    id: 'apps',
    title: '24h Apps',
    subtitle: 'Screen time, mobile & Wi-Fi data usage',
  },
  {
    id: 'planner',
    title: 'Plans & Goals',
    subtitle: 'Daily schedule, alarms & long-term goals',
  },
  {
    id: 'weather',
    title: 'Weather & Gear',
    subtitle: 'Live local forecast, rain alerts & outdoor gear picks',
  },
  {
    id: 'friends',
    title: 'Friends',
    subtitle: 'Accountability partners & shared milestones',
  },
  {
    id: 'weekly',
    title: 'Weekly Report',
    subtitle: '7-day steps, energy & screen-balance trends',
  },
  {
    id: 'permissions',
    title: 'Permissions & Sync',
    subtitle: 'Device sensors, usage access & notification permissions',
  },
  {
    id: 'sync',
    title: 'Cloud & Plus',
    subtitle: 'Encrypted backup, device sync & partner perks',
  },
  {
    id: 'settings',
    title: 'Settings',
    subtitle: 'Profile, daily targets, theme & account access',
  },
  {
    id: 'guide',
    title: 'App Guide',
    subtitle: 'About Terra Daily & how every tool works',
  },
  {
    id: 'sage',
    title: 'Ask Sage',
    subtitle: 'ask me anything',
  },
];

// Keep Ask Sage as the last compact app tile directly underneath Settings
export const TOOL_DIRECTORY: ToolDirectoryEntry[] = ALL_TOOL_METADATA.filter(
  (item) => item.id !== 'weekly' && item.id !== 'permissions'
);

interface HomeHubViewProps {
  onOpenTool: (tab: NavTab) => void;
}

export function HomeHubView({ onOpenTool }: HomeHubViewProps) {
  return (
    <section aria-label="Home tools" className="pt-6 sm:pt-8 pb-2">
      <div className="max-w-xl mx-auto grid grid-cols-3 items-start gap-x-3 gap-y-6 sm:gap-x-6 sm:gap-y-8">
        {TOOL_DIRECTORY.map((tool) => {
          const img = TOOL_IMAGES[tool.id];
          const isSage = tool.id === 'sage';
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onOpenTool(tool.id)}
              aria-label={tool.title}
              className={`group p-0 min-h-[44px] rounded-2xl flex flex-col items-center justify-start gap-2 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.95] ${
                isSage ? 'col-start-2' : ''
              }`}
            >
              <div
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden shrink-0 bg-gradient-to-br from-emerald-900 to-slate-900 shadow-md group-hover:scale-105 transition-all duration-150 ${
                  isSage
                    ? 'ring-2 ring-emerald-600/60 dark:ring-amber-400/70 group-hover:ring-amber-400'
                    : 'ring-1 ring-amber-500/40 group-hover:ring-amber-400/80'
                }`}
              >
                <img
                  src={img.src}
                  alt={img.alt}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover object-center ${
                    tool.id === 'settings' ? 'scale-[1.15]' : ''
                  }`}
                />
              </div>

              <span className="font-display text-xs sm:text-sm font-semibold tracking-tight text-emerald-800 dark:text-amber-100/95 group-hover:text-emerald-700 dark:group-hover:text-amber-200 transition-colors text-center leading-tight line-clamp-1 max-w-full">
                {tool.title}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
