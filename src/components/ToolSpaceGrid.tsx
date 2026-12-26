import { ReactNode, useId } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { SAGE_PORTRAIT_IMAGE, TOOL_IMAGES } from '../lib/toolImages';
import { NavTab } from '../types/telemetry';

export type ToolSpaceArtworkKind =
  | 'calories'
  | 'hydration'
  | 'sleep'
  | 'sage'
  | 'body'
  | 'medical'
  | 'sensors'
  | 'tasks'
  | 'goals'
  | 'affirmation'
  | 'weather'
  | 'rest'
  | 'apps_list'
  | 'apps_log'
  | 'apps_trends'
  | 'gear'
  | 'location'
  | 'circle_feed'
  | 'circle_goals'
  | 'circle_find'
  | 'circle_privacy'
  | 'perm_steps'
  | 'perm_usage'
  | 'perm_location'
  | 'perm_alerts'
  | 'cloud_auth'
  | 'cloud_targets'
  | 'settings_profile'
  | 'settings_affirmation'
  | 'settings_goals'
  | 'settings_security'
  | 'settings_permissions';

export type ToolSpaceTone = 'emerald' | 'amber' | 'sky' | 'rose' | 'indigo';

export interface ToolSpaceItem<T extends string = string> {
  id: T;
  title: string;
  description: string;
  statText?: string;
  artwork: ToolSpaceArtworkKind;
  tone?: ToolSpaceTone;
}

const TONE_CLASSES: Record<
  ToolSpaceTone,
  {
    cardBorder: string;
    cardGlow: string;
    iconShell: string;
    iconBorder: string;
    statColor: string;
    arrowColor: string;
  }
> = {
  emerald: {
    cardBorder:
      'border-[#DFD5BC] dark:border-emerald-800/75 hover:border-emerald-500/60 dark:hover:border-emerald-400/55',
    cardGlow:
      'from-emerald-500/10 via-[#FAF8F3]/95 to-amber-400/8 dark:from-emerald-900/40 dark:via-[#0D2116]/95 dark:to-amber-500/8',
    iconShell:
      'bg-gradient-to-br from-[#0F3F23] via-[#15542F] to-[#1D7A46] dark:from-[#082414] dark:to-[#14532D]',
    iconBorder: 'border-amber-300/65',
    statColor: 'text-emerald-700 dark:text-emerald-300',
    arrowColor: 'text-emerald-600 dark:text-emerald-300',
  },
  amber: {
    cardBorder:
      'border-[#E5D7B4] dark:border-amber-700/55 hover:border-amber-500/65 dark:hover:border-amber-400/60',
    cardGlow:
      'from-amber-400/12 via-[#FAF8F3]/95 to-emerald-500/8 dark:from-amber-600/16 dark:via-[#0D2116]/95 dark:to-emerald-900/30',
    iconShell:
      'bg-gradient-to-br from-[#784A0C] via-[#996B14] to-[#14532D] dark:from-[#543408] dark:to-[#114426]',
    iconBorder: 'border-amber-200/75',
    statColor: 'text-amber-700 dark:text-amber-300',
    arrowColor: 'text-amber-600 dark:text-amber-300',
  },
  sky: {
    cardBorder:
      'border-[#D5E1DC] dark:border-emerald-800/75 hover:border-sky-500/60 dark:hover:border-sky-400/55',
    cardGlow:
      'from-sky-500/10 via-[#FAF8F3]/95 to-emerald-500/8 dark:from-sky-900/30 dark:via-[#0D2116]/95 dark:to-emerald-900/30',
    iconShell: 'bg-gradient-to-br from-[#0B3B49] via-[#0E5262] to-[#14532D]',
    iconBorder: 'border-sky-300/60',
    statColor: 'text-sky-700 dark:text-sky-300',
    arrowColor: 'text-sky-600 dark:text-sky-300',
  },
  rose: {
    cardBorder:
      'border-[#E6D6CF] dark:border-emerald-800/75 hover:border-rose-500/55 dark:hover:border-rose-400/55',
    cardGlow:
      'from-rose-500/10 via-[#FAF8F3]/95 to-amber-500/8 dark:from-rose-950/35 dark:via-[#0D2116]/95 dark:to-emerald-900/25',
    iconShell: 'bg-gradient-to-br from-[#5B1628] via-[#7A1E34] to-[#14532D]',
    iconBorder: 'border-rose-300/60',
    statColor: 'text-rose-700 dark:text-rose-300',
    arrowColor: 'text-rose-600 dark:text-rose-300',
  },
  indigo: {
    cardBorder:
      'border-[#D8D8E4] dark:border-emerald-800/75 hover:border-indigo-500/55 dark:hover:border-indigo-400/55',
    cardGlow:
      'from-indigo-500/10 via-[#FAF8F3]/95 to-amber-500/8 dark:from-indigo-950/35 dark:via-[#0D2116]/95 dark:to-emerald-900/25',
    iconShell: 'bg-gradient-to-br from-[#27265C] via-[#313173] to-[#14532D]',
    iconBorder: 'border-amber-300/55',
    statColor: 'text-indigo-700 dark:text-indigo-300',
    arrowColor: 'text-indigo-600 dark:text-indigo-300',
  },
};

function renderAnimatedScene(artwork: ToolSpaceArtworkKind, glassClipId: string) {
  switch (artwork) {
    case 'calories':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Rising warm steam wisps */}
          <path
            d="M22 20c-2-3 2-6 0-9"
            stroke="#FDE68A"
            strokeWidth="2"
            strokeLinecap="round"
            className="animate-tool-steam-1"
          />
          <path
            d="M42 20c2-3-2-6 0-9"
            stroke="#FCD34D"
            strokeWidth="2"
            strokeLinecap="round"
            className="animate-tool-steam-2"
          />
          {/* Dancing flame crest */}
          <path
            d="M32 10c4 5 7 9 7 14a7 7 0 01-14 0c0-3.5 2-6.5 4-9 0 3 1.5 4.2 3 4.2 0-3.2 0-6.2 0-9.2z"
            fill="#F59E0B"
            className="animate-tool-flame"
          />
          <path
            d="M32 16c2 2.4 3.4 4.8 3.4 7a3.4 3.4 0 01-6.8 0c0-1.6.9-3.2 2-4.6.4 1.2 1 1.8 1.4 1.8V16z"
            fill="#FEF3C7"
            className="animate-tool-flame"
          />
          {/* Fresh toppings & balanced bowl */}
          <circle cx="23" cy="34" r="5" fill="#4ADE80" />
          <circle cx="40" cy="34" r="5" fill="#FB7185" />
          <ellipse cx="32" cy="34" rx="18" ry="5.5" fill="#FDE68A" />
          <path d="M14 35c0 10.5 7.5 18 18 18s18-7.5 18-18H14z" fill="#15803D" stroke="#FDE68A" strokeWidth="1.8" />
          <path d="M21 43h22" stroke="#86EFAC" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'sleep':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Soft ambient halo */}
          <circle cx="32" cy="32" r="20" fill="#818CF8" opacity="0.16" />
          {/* Crescent moon */}
          <path
            d="M39.5 16.5A16.5 16.5 0 1047.5 41.5 13 13 0 0139.5 16.5z"
            fill="#FDE68A"
            stroke="#FEF3C7"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Twinkling stars */}
          <path
            d="M44 17l1.2 2.8L48 21l-2.8 1.2L44 25l-1.2-2.8L40 21l2.8-1.2L44 17z"
            fill="#E0E7FF"
          />
          <circle cx="49" cy="29" r="1.8" fill="#C7D2FE" />
          <circle cx="21" cy="19" r="1.4" fill="#FEF3C7" opacity="0.85" />
          <path
            d="M17 44h30"
            stroke="#A5B4FC"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.55"
          />
        </svg>
      );

    case 'hydration':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <defs>
            <clipPath id={glassClipId}>
              <path d="M20 18h24l-3 32a4 4 0 01-4 3.5H27A4 4 0 0123 50l-3-32z" />
            </clipPath>
          </defs>
          {/* Floating water droplet above glass */}
          <path
            d="M32 7c3 4 5 6.8 5 9.2a5 5 0 01-10 0C27 13.8 29 11 32 7z"
            fill="#7DD3FC"
            className="animate-tool-droplet"
          />
          {/* Animated sloshing water fill */}
          <g clipPath={`url(#${glassClipId})`}>
            <rect x="16" y="30" width="32" height="28" fill="#0284C7" />
            <path
              d="M12 31q5-4 10 0t10 0 10 0 10 0v26H12V31z"
              fill="#38BDF8"
              className="animate-tool-wave"
            />
            <circle cx="27" cy="44" r="2.2" fill="#E0F2FE" className="animate-tool-bubble-1" />
            <circle cx="36" cy="40" r="1.8" fill="#E0F2FE" className="animate-tool-bubble-2" />
            <circle cx="32" cy="48" r="1.5" fill="#BAE6FD" className="animate-tool-bubble-1" />
          </g>
          {/* Glass rim & shine */}
          <path
            d="M20 18h24l-3 32a4 4 0 01-4 3.5H27A4 4 0 0123 50l-3-32z"
            stroke="#E0F2FE"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M24 23l1.5 22" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
        </svg>
      );

    case 'body':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Scale body */}
          <rect x="12" y="13" width="40" height="40" rx="10" fill="#14532D" stroke="#FDE68A" strokeWidth="2" />
          {/* Dial window */}
          <path d="M20 33a12 12 0 0124 0H20z" fill="#FEF3C7" />
          <path d="M24 31a8 8 0 0116 0" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />
          {/* Swinging weight needle */}
          <g className="animate-tool-needle">
            <line x1="32" y1="36" x2="32" y2="21" stroke="#B91C1C" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <circle cx="32" cy="34" r="3" fill="#0F172A" />
          {/* Live ECG bar beneath */}
          <path
            d="M19 44h6l3-4 4 8 3-4h10"
            stroke="#4ADE80"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-ecg-trace"
          />
        </svg>
      );

    case 'medical':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Clinical shield backdrop */}
          <path
            d="M32 10L49 17v13c0 12.2-7.3 21.3-17 24.5C22.3 51.3 15 42.2 15 30V17l17-7z"
            fill="#ECFDF5"
            stroke="#6EE7B7"
            strokeWidth="2.2"
          />
          {/* Balanced filtration wave + medical cross */}
          <path
            d="M32 21v12M26 27h12"
            stroke="#15803D"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M21 41h6l2.5-3.5 3 6.5 2.5-3h8"
            stroke="#0EA5E9"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-ecg-trace"
          />
        </svg>
      );

    case 'sensors':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Expanding pulse circle */}
          <circle cx="32" cy="32" r="21" stroke="#4ADE80" strokeWidth="1.6" className="animate-tool-radar" />
          {/* Left & Right animated stepping footprints */}
          <g className="animate-tool-step-left">
            <ellipse cx="23" cy="24" rx="4.5" ry="7.2" transform="rotate(-10 23 24)" fill="#FDE68A" />
            <ellipse cx="24" cy="34.5" rx="3.3" ry="3.8" fill="#FCD34D" />
          </g>
          <g className="animate-tool-step-right">
            <ellipse cx="41" cy="20" rx="4.5" ry="7.2" transform="rotate(10 41 20)" fill="#6EE7B7" />
            <ellipse cx="40" cy="30.5" rx="3.3" ry="3.8" fill="#34D399" />
          </g>
          {/* Live ECG wave along bottom */}
          <path
            d="M10 47h11l4-9 5 14 5-11 3 6h16"
            stroke="#34D399"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-ecg-trace"
          />
        </svg>
      );

    case 'tasks':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Ringing twin alarm bells */}
          <g className="animate-tool-chime">
            <path d="M13 20a6 6 0 019-5l-9 5z" fill="#FBBF24" />
            <path d="M51 20a6 6 0 00-9-5l9 5z" fill="#FBBF24" />
            <path d="M11 16c-1.5-2 0-4 2-5" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M53 16c1.5-2 0-4-2-5" stroke="#FDE68A" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          {/* Legs */}
          <path d="M21 48l-4 5M43 48l4 5" stroke="#FCD34D" strokeWidth="2.8" strokeLinecap="round" />
          {/* Clock face */}
          <circle cx="32" cy="34" r="16" fill="#FAF8F3" stroke="#F59E0B" strokeWidth="3" />
          <circle cx="32" cy="34" r="12" stroke="#D1FAE5" strokeWidth="1.5" />
          {/* Hour & rotating minute hand */}
          <line x1="32" y1="34" x2="38" y2="34" stroke="#14532D" strokeWidth="2.6" strokeLinecap="round" />
          <line
            x1="32"
            y1="34"
            x2="32"
            y2="23"
            stroke="#DC2626"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="animate-tool-clock-hand"
          />
          <circle cx="32" cy="34" r="2.5" fill="#14532D" />
        </svg>
      );

    case 'goals':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Concentric target */}
          <circle cx="32" cy="32" r="21" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="2" />
          <circle cx="32" cy="32" r="14.5" fill="#EF4444" />
          <circle cx="32" cy="32" r="8.5" fill="#FEF3C7" />
          <circle cx="32" cy="32" r="4" fill="#15803D" className="animate-sun-breath" />
          {/* Animated feathered arrow */}
          <g className="animate-nature-float">
            <line x1="32" y1="32" x2="51" y2="13" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
            <polygon points="48,16 54,10 56,15 51,19" fill="#34D399" />
            <polygon points="45,13 51,10 48,16" fill="#FBBF24" />
          </g>
        </svg>
      );

    case 'affirmation':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Warm rising sun */}
          <circle cx="32" cy="27" r="12" fill="#FBBF24" className="animate-sun-breath" />
          <path
            d="M32 9v4M17 15l3 3M47 15l-3 3M11 28h4M49 28h4"
            stroke="#FDE68A"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="animate-fun-sparkle"
          />
          {/* Rolling emerald hills */}
          <path d="M8 46c7-11 18-12 27-6 8-6 15-4 21 6v8H8v-8z" fill="#16A34A" />
          <path d="M8 49c10-6 22-5 34 0 5-2 10-2 14 0v5H8v-5z" fill="#14532D" />
          {/* Swaying sprout */}
          <path d="M32 45v-9" stroke="#D9F99D" strokeWidth="2" strokeLinecap="round" className="animate-leaf-sway" />
          <path d="M32 38c3-4 8-3 8 0-3 3-8 2-8 0z" fill="#BEF264" className="animate-leaf-sway" />
        </svg>
      );

    case 'weather':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Rotating sun behind cloud */}
          <g className="animate-tool-orbit">
            <circle cx="42" cy="22" r="9" fill="#FBBF24" />
            <path d="M42 9v3M42 32v3M29 22h3M52 22h3M33 13l2 2M49 29l2 2M49 13l-2 2M33 29l-2 2" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" />
          </g>
          {/* Fluffy drifting cloud */}
          <g className="animate-nature-float">
            <path
              d="M19 42h24a8 8 0 001.5-15.8A11 11 0 0023 23.5 9 9 0 0019 42z"
              fill="#F0F9FF"
              stroke="#BAE6FD"
              strokeWidth="1.5"
            />
          </g>
          {/* Raindrops */}
          <path d="M23 47l-2 6M32 47l-2 6M41 47l-2 6" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" className="animate-tool-droplet" />
        </svg>
      );

    case 'rest':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Rising herbal steam curls */}
          <path d="M24 23c-3-4 3-7 0-11" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" className="animate-tool-steam-1" />
          <path d="M34 22c3-4-3-7 0-11" stroke="#A7F3D0" strokeWidth="2" strokeLinecap="round" className="animate-tool-steam-2" />
          {/* Saucer */}
          <ellipse cx="30" cy="50" rx="19" ry="4" fill="#FCD34D" opacity="0.85" />
          {/* Herbal tea mug */}
          <path d="M16 28h28v13a10 10 0 01-10 10H26a10 10 0 01-10-10V28z" fill="#FAF8F3" stroke="#D1FAE5" strokeWidth="1.8" />
          <path d="M44 31h4a4.5 4.5 0 010 9h-4" stroke="#FAF8F3" strokeWidth="2.8" strokeLinecap="round" />
          {/* Mint leaf tag */}
          <path d="M29 28v9" stroke="#15803D" strokeWidth="1.6" />
          <rect x="26" y="36" width="6" height="6" rx="1.5" fill="#16A34A" className="animate-leaf-sway" />
        </svg>
      );

    case 'apps_list':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Smartphone frame */}
          <rect x="17" y="10" width="30" height="44" rx="6" fill="#0F172A" stroke="#7DD3FC" strokeWidth="2.2" />
          <rect x="21" y="15" width="22" height="33" rx="3" fill="#1E293B" />
          {/* Animated colorful app activity bars */}
          <rect x="24" y="29" width="4" height="15" rx="1.5" fill="#38BDF8" className="animate-tool-bar-1" />
          <rect x="30" y="22" width="4" height="22" rx="1.5" fill="#34D399" className="animate-tool-bar-2" />
          <rect x="36" y="26" width="4" height="18" rx="1.5" fill="#FBBF24" className="animate-tool-bar-3" />
          <circle cx="32" cy="51" r="1.4" fill="#94A3B8" />
        </svg>
      );

    case 'apps_log':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Stopwatch crown */}
          <rect x="28" y="8" width="8" height="4" rx="1.5" fill="#FBBF24" />
          <line x1="32" y1="12" x2="32" y2="16" stroke="#FDE68A" strokeWidth="2.4" />
          <circle cx="32" cy="34" r="18" fill="#1E293B" stroke="#F59E0B" strokeWidth="2.8" />
          <circle cx="32" cy="34" r="13.5" stroke="#38BDF8" strokeWidth="2" strokeDasharray="52 24" className="animate-tool-orbit" />
          {/* Moving sweep hand */}
          <line x1="32" y1="34" x2="32" y2="22" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" className="animate-tool-clock-hand" />
          <circle cx="32" cy="34" r="2.6" fill="#34D399" />
        </svg>
      );

    case 'apps_trends':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Chart card */}
          <rect x="11" y="13" width="42" height="38" rx="7" fill="#0F291E" stroke="#6EE7B7" strokeWidth="2" />
          {/* Bouncing bars */}
          <rect x="17" y="34" width="6" height="12" rx="2" fill="#38BDF8" className="animate-tool-bar-1" />
          <rect x="26" y="28" width="6" height="18" rx="2" fill="#34D399" className="animate-tool-bar-2" />
          <rect x="35" y="23" width="6" height="23" rx="2" fill="#FBBF24" className="animate-tool-bar-3" />
          <rect x="44" y="19" width="5" height="27" rx="2" fill="#4ADE80" className="animate-tool-bar-1" />
          {/* Animated upward trend curve */}
          <path
            d="M16 28l11-6 9 3 12-10"
            stroke="#FEF08A"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-ecg-trace"
          />
        </svg>
      );

    case 'location':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Map grid surface */}
          <path d="M12 42l12-7 16 6 12-6v15l-12 6-16-6-12 6V42z" fill="#0EA5E9" opacity="0.35" stroke="#BAE6FD" strokeWidth="1.6" />
          {/* Sonar ping rings */}
          <ellipse cx="32" cy="43" rx="11" ry="4" stroke="#FDE68A" strokeWidth="1.8" className="animate-tool-radar" />
          {/* Bouncing location pin */}
          <g className="animate-nature-float">
            <path
              d="M32 10c-7.5 0-13 5.5-13 13 0 9.5 13 20 13 20s13-10.5 13-20c0-7.5-5.5-13-13-13z"
              fill="#EF4444"
              stroke="#FEF3C7"
              strokeWidth="2"
            />
            <circle cx="32" cy="23" r="4.8" fill="#FEF3C7" />
          </g>
        </svg>
      );

    case 'gear':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Outdoor trail compass */}
          <circle cx="32" cy="32" r="20" fill="#14532D" stroke="#FBBF24" strokeWidth="2.8" />
          <circle cx="32" cy="32" r="15" stroke="#A7F3D0" strokeWidth="1.2" strokeDasharray="3 3" />
          <g className="animate-tool-needle">
            <polygon points="32,16 36,32 32,29 28,32" fill="#EF4444" />
            <polygon points="32,48 36,32 32,35 28,32" fill="#FAF8F3" />
          </g>
          <circle cx="32" cy="32" r="2.8" fill="#FBBF24" />
        </svg>
      );

    case 'circle_feed':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Companion portraits */}
          <circle cx="24" cy="30" r="8" fill="#FDE68A" />
          <path d="M13 49c0-6 5-10 11-10s11 4 11 10" fill="#34D399" />
          <circle cx="41" cy="32" r="7.5" fill="#93C5FD" />
          <path d="M31 49c0-5.5 4.5-9.5 10-9.5s10 4 10 9.5" fill="#FBBF24" />
          {/* Floating heart message bubble */}
          <g className="animate-tool-droplet">
            <rect x="27" y="10" width="22" height="14" rx="7" fill="#FB7185" stroke="#FFF1F2" strokeWidth="1.5" />
            <path d="M38 20.5s-4-2.4-4-4.8a2.2 2.2 0 014-1.2 2.2 2.2 0 014 1.2c0 2.4-4 4.8-4 4.8z" fill="#FFFFFF" />
          </g>
        </svg>
      );

    case 'circle_goals':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Linked golden celebration trophy */}
          <circle cx="32" cy="30" r="20" stroke="#FDE68A" strokeWidth="1.6" strokeDasharray="4 4" className="animate-tool-orbit" />
          <g className="animate-nature-float">
            <path d="M21 16h22v10a11 11 0 01-22 0V16z" fill="#FBBF24" stroke="#FEF3C7" strokeWidth="1.8" />
            <path d="M21 19h-4a3 3 0 000 6h4M43 19h4a3 3 0 010 6h-4" stroke="#FDE68A" strokeWidth="2.2" />
            <rect x="29" y="37" width="6" height="8" fill="#F59E0B" />
            <rect x="23" y="45" width="18" height="5" rx="2" fill="#34D399" />
          </g>
          <path d="M32 21l1.4 2.8 3.1.4-2.2 2.2.5 3.1-2.8-1.5-2.8 1.5.5-3.1-2.2-2.2 3.1-.4L32 21z" fill="#FFFBEB" className="animate-fun-sparkle" />
        </svg>
      );

    case 'circle_find':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Friend card + beacon */}
          <rect x="12" y="16" width="32" height="34" rx="7" fill="#1E293B" stroke="#7DD3FC" strokeWidth="2" />
          <circle cx="28" cy="27" r="6" fill="#FDE68A" />
          <path d="M18 44c0-4.8 4.4-8.5 10-8.5s10 3.7 10 8.5" fill="#38BDF8" />
          {/* Pulsing + add friend badge */}
          <circle cx="46" cy="22" r="10" fill="#16A34A" stroke="#DCFCE7" strokeWidth="2" className="animate-sun-breath" />
          <path d="M46 17.5v9M41.5 22h9" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'circle_privacy':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Shield */}
          <path
            d="M32 10l18 7v14c0 11.5-7.6 19.8-18 23-10.4-3.2-18-11.5-18-23V17l18-7z"
            fill="#14532D"
            stroke="#6EE7B7"
            strokeWidth="2.2"
          />
          {/* Glowing lock inside shield */}
          <path d="M26 30v-3a6 6 0 0112 0v3" stroke="#FDE68A" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="23" y="30" width="18" height="13" rx="3.5" fill="#FBBF24" className="animate-sun-breath" />
          <circle cx="32" cy="36.5" r="2.2" fill="#14532D" />
        </svg>
      );

    case 'perm_steps':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <circle cx="32" cy="32" r="21" stroke="#34D399" strokeWidth="1.8" className="animate-tool-radar" />
          <g className="animate-tool-step-left">
            <ellipse cx="24" cy="29" rx="4.6" ry="7.4" transform="rotate(-12 24 29)" fill="#6EE7B7" />
            <circle cx="25" cy="39.5" r="3.2" fill="#34D399" />
          </g>
          <g className="animate-tool-step-right">
            <ellipse cx="40" cy="25" rx="4.6" ry="7.4" transform="rotate(12 40 25)" fill="#FDE68A" />
            <circle cx="39" cy="35.5" r="3.2" fill="#FBBF24" />
          </g>
          <circle cx="48" cy="46" r="8" fill="#16A34A" stroke="#FEF3C7" strokeWidth="1.8" />
          <path d="M44.5 46l2.4 2.4 4.8-4.8" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'perm_usage':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <rect x="18" y="10" width="28" height="44" rx="6" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.2" />
          <circle cx="32" cy="31" r="10" stroke="#1E293B" strokeWidth="4" />
          <circle
            cx="32"
            cy="31"
            r="10"
            stroke="#34D399"
            strokeWidth="4"
            strokeDasharray="42 22"
            strokeLinecap="round"
            className="animate-tool-orbit"
          />
          <circle cx="32" cy="31" r="3.5" fill="#FBBF24" className="animate-sun-breath" />
        </svg>
      );

    case 'perm_location':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Spinning miniature globe */}
          <circle cx="32" cy="34" r="18" fill="#0E7490" stroke="#A5F3FC" strokeWidth="2" />
          <ellipse cx="32" cy="34" rx="9" ry="18" stroke="#67E8F9" strokeWidth="1.5" />
          <line x1="14" y1="34" x2="50" y2="34" stroke="#67E8F9" strokeWidth="1.5" />
          {/* Floating pin badge */}
          <g className="animate-nature-float">
            <path d="M32 9c-4.5 0-8 3.4-8 8 0 5.8 8 12.5 8 12.5s8-6.7 8-12.5c0-4.6-3.5-8-8-8z" fill="#FBBF24" stroke="#FFFBEB" strokeWidth="1.8" />
            <circle cx="32" cy="17" r="2.8" fill="#14532D" />
          </g>
        </svg>
      );

    case 'perm_alerts':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Acoustic sound arcs */}
          <path d="M13 24c-3 5-3 11 0 16" stroke="#7DD3FC" strokeWidth="2" strokeLinecap="round" className="animate-tool-radar" />
          <path d="M51 24c3 5 3 11 0 16" stroke="#7DD3FC" strokeWidth="2" strokeLinecap="round" className="animate-tool-radar" />
          {/* Swinging golden bell */}
          <g className="animate-tool-chime">
            <path
              d="M32 13a11 11 0 00-11 11v9l-4 6h30l-4-6v-9a11 11 0 00-11-11z"
              fill="#FBBF24"
              stroke="#FEF3C7"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="32" cy="44" r="3.8" fill="#FDE68A" />
          </g>
          <circle cx="44" cy="18" r="5" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" className="animate-sun-breath" />
        </svg>
      );

    case 'cloud_auth':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <g className="animate-nature-float">
            <path
              d="M19 42h27a9 9 0 001.5-17.8 12.5 12.5 0 00-24-3 10 10 0 00-4.5 20.8z"
              fill="#ECFDF5"
              stroke="#6EE7B7"
              strokeWidth="2"
            />
          </g>
          {/* Sync arrows inside cloud */}
          <g className="animate-tool-orbit">
            <path d="M27 31a6.5 6.5 0 0110-2" stroke="#15803D" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M37 35a6.5 6.5 0 01-10 2" stroke="#0284C7" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <circle cx="47" cy="45" r="7" fill="#F59E0B" stroke="#FFFBEB" strokeWidth="1.8" />
          <path d="M44.5 45l1.8 1.8 3.6-3.6" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'cloud_targets':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <circle cx="32" cy="30" r="18" fill="#14532D" stroke="#FBBF24" strokeWidth="2.2" />
          <circle cx="32" cy="30" r="11" stroke="#6EE7B7" strokeWidth="2.2" />
          <circle cx="32" cy="30" r="4.5" fill="#FBBF24" className="animate-sun-breath" />
          {/* Slider handles below */}
          <line x1="16" y1="52" x2="48" y2="52" stroke="#A7F3D0" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="28" cy="52" r="3.6" fill="#FDE68A" stroke="#14532D" strokeWidth="1.5" className="animate-tool-wave" />
        </svg>
      );

    case 'settings_profile':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <rect x="11" y="13" width="42" height="38" rx="8" fill="#14532D" stroke="#6EE7B7" strokeWidth="2" />
          <circle cx="32" cy="27" r="7" fill="#FDE68A" />
          <path d="M19 45c0-5.8 5.8-10 13-10s13 4.2 13 10" fill="#34D399" />
          <circle cx="47" cy="18" r="6.5" fill="#F59E0B" stroke="#FFFBEB" strokeWidth="1.6" className="animate-sun-breath" />
          <path d="M44.5 18.5l2 2 3.5-4" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'settings_affirmation':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <g className="animate-nature-float">
            <rect x="14" y="14" width="36" height="34" rx="7" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="2" />
            <line x1="21" y1="26" x2="43" y2="26" stroke="#15803D" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="21" y1="33" x2="38" y2="33" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" />
            <line x1="21" y1="40" x2="33" y2="40" stroke="#65A30D" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <circle cx="45" cy="15" r="7" fill="#FBBF24" stroke="#FFFBEB" strokeWidth="1.6" className="animate-sun-breath" />
        </svg>
      );

    case 'settings_goals':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <rect x="12" y="15" width="40" height="36" rx="7" fill="#FAF8F3" stroke="#34D399" strokeWidth="2" />
          <path d="M12 23a7 7 0 017-7h26a7 7 0 017 7v3H12v-3z" fill="#15803D" />
          <rect x="19" y="34" width="6" height="11" rx="1.5" fill="#38BDF8" className="animate-tool-bar-1" />
          <rect x="29" y="30" width="6" height="15" rx="1.5" fill="#10B981" className="animate-tool-bar-2" />
          <rect x="39" y="27" width="6" height="18" rx="1.5" fill="#F59E0B" className="animate-tool-bar-3" />
        </svg>
      );

    case 'settings_security':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          <path
            d="M32 10l17 6.5v13.5c0 10.5-7 18.5-17 22-10-3.5-17-11.5-17-22V16.5L32 10z"
            fill="#1E1B4B"
            stroke="#FDE68A"
            strokeWidth="2"
          />
          <g className="animate-tool-chime">
            <circle cx="27" cy="28" r="6" stroke="#FBBF24" strokeWidth="2.8" fill="#FEF3C7" />
            <path d="M32 32l11 10M39 39l3-3M35 35l3-3" stroke="#FBBF24" strokeWidth="2.8" strokeLinecap="round" />
          </g>
        </svg>
      );

    case 'settings_permissions':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
          {/* Spinning metallic gold gear */}
          <g className="animate-tool-orbit">
            <circle cx="27" cy="30" r="11" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2" strokeDasharray="5 3" />
            <circle cx="27" cy="30" r="4.5" fill="#0F172A" />
          </g>
          {/* Counter-spinning sky gear */}
          <g className="animate-zodiac-counter">
            <circle cx="43" cy="40" r="8" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="1.8" strokeDasharray="4 2.5" />
            <circle cx="43" cy="40" r="3" fill="#0F172A" />
          </g>
          {/* Spanner overlay */}
          <path d="M36 16l9 9-3 3-9-9a4 4 0 013-3z" fill="#E2E8F0" className="animate-tool-chime" />
        </svg>
      );

    default:
      return null;
  }
}

export function LiveToolArtwork({
  artwork,
  tone = 'emerald',
  size = 'md',
}: {
  artwork: ToolSpaceArtworkKind;
  tone?: ToolSpaceTone;
  size?: 'sm' | 'md';
}) {
  const glassClipId = useId();
  const palette = TONE_CLASSES[tone];
  const shellSize = size === 'sm' ? 'w-11 h-11 rounded-xl' : 'w-14 h-14 rounded-2xl';

  if (artwork === 'sage') {
    return (
      <div
        className={`fun-option-icon relative ${shellSize} ${palette.iconShell} border ${palette.iconBorder} flex items-center justify-center shrink-0 shadow-sm overflow-hidden p-1`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-70 animate-tool-orbit"
        >
          <circle
            cx="24"
            cy="24"
            r="21"
            stroke="#DFBC68"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
        </svg>
        <img
          src={SAGE_PORTRAIT_IMAGE.src}
          alt={SAGE_PORTRAIT_IMAGE.alt}
          referrerPolicy="no-referrer"
          className="relative z-10 w-full h-full rounded-full object-cover ring-2 ring-amber-300/80 shadow-xs"
        />
        <span className="absolute -bottom-0.5 -right-0.5 z-20 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0F3F23] animate-sun-breath" />
      </div>
    );
  }

  return (
    <div
      className={`fun-option-icon relative ${shellSize} ${palette.iconShell} border ${palette.iconBorder} flex items-center justify-center shrink-0 shadow-sm text-white p-1.5 overflow-hidden`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 48 48"
        fill="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-25 animate-tool-orbit"
      >
        <circle
          cx="24"
          cy="24"
          r="21"
          stroke="#DFBC68"
          strokeWidth="1"
          strokeDasharray="4 6"
        />
      </svg>

      <div className="relative z-10 w-full h-full flex items-center justify-center">
        {renderAnimatedScene(artwork, glassClipId)}
      </div>
    </div>
  );
}

export function ToolSpaceLauncherGrid<T extends string>({
  heading,
  subheading,
  items,
  onSelect,
}: {
  heading?: string;
  subheading?: string;
  items: ToolSpaceItem<T>[];
  onSelect: (id: T) => void;
}) {
  return (
    <section aria-label={heading || 'Tool spaces'} className="space-y-4">
      {(heading || subheading) && (
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          {heading && (
            <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
              {heading}
            </h2>
          )}
          {subheading && (
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              {subheading}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {items.map((item) => {
          const tone = item.tone ?? 'emerald';
          const palette = TONE_CLASSES[tone];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className="group text-left rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B]/65 dark:hover:border-[#78977B]/60 hover:bg-[#FFFFFF] dark:hover:bg-[#17261D] p-3.5 sm:p-5 flex flex-col justify-between gap-3 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <div className="flex items-start justify-between gap-2">
                <LiveToolArtwork artwork={item.artwork} tone={tone} size="sm" />

                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-medium shrink-0 pt-0.5 min-w-0">
                  {item.statText && (
                    <span className={`font-mono tabular-nums truncate max-w-[5.2rem] sm:max-w-none ${palette.statColor}`}>
                      {item.statText}
                    </span>
                  )}
                  <ChevronRight
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#78977B] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="font-sans text-sm sm:text-[15px] font-semibold text-[#343B35] dark:text-[#F2F0E8] group-hover:text-[#284B38] dark:group-hover:text-[#C8DEC7] transition-colors leading-snug">
                  {item.title}
                </div>
                <p className="text-[11px] sm:text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug sm:leading-relaxed line-clamp-3">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function ToolSpaceShell<T extends string>({
  activeTool,
  items,
  parentTab,
  backLabel = 'Back to summary',
  onBack,
  onSelectTool,
  children,
}: {
  activeTool: ToolSpaceItem<T>;
  items: ToolSpaceItem<T>[];
  parentTab?: NavTab;
  backLabel?: string;
  onBack: () => void;
  onSelectTool: (id: T) => void;
  children: ReactNode;
}) {
  const tone = activeTool.tone ?? 'emerald';
  const palette = TONE_CLASSES[tone];
  const parentToolImage = parentTab ? TOOL_IMAGES[parentTab] : null;

  return (
    <div className="space-y-5 animate-terra-fade-in">
      <div className="border-b border-[#DEDCCF] dark:border-[#24352B] pb-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label={backLabel}
              title={backLabel}
              className="min-h-[44px] px-2.5 py-1.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1A2B21] text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-2 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <ArrowLeft className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0" aria-hidden="true" />
              {parentToolImage ? (
                <img
                  src={parentToolImage.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-md object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
                />
              ) : (
                <LiveToolArtwork artwork={activeTool.artwork} tone={tone} size="sm" />
              )}
            </button>

            <div className="flex items-center gap-3 min-w-0">
              <LiveToolArtwork artwork={activeTool.artwork} tone={tone} size="sm" />
              <div className="min-w-0">
                <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] truncate">
                  {activeTool.title}
                </h2>
                <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                  {activeTool.description}
                </p>
              </div>
            </div>
          </div>

          {activeTool.statText && (
            <div className={`font-mono tabular-nums text-xs sm:text-sm font-semibold shrink-0 ${palette.statColor}`}>
              {activeTool.statText}
            </div>
          )}
        </div>

        {items.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pt-1">
            {items.map((item) => {
              const isCurrent = item.id === activeTool.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTool(item.id)}
                  aria-current={isCurrent ? 'true' : undefined}
                  className={`min-h-[44px] px-3 inline-flex items-center text-xs whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-xs ${
                    isCurrent
                      ? 'border-[#284B38] dark:border-[#91AD94] text-[#284B38] dark:text-[#F2F0E8] font-semibold'
                      : 'border-transparent text-[#525F54] dark:text-[#A9B7AA] hover:text-[#284B38] dark:hover:text-[#F2F0E8] font-medium'
                  }`}
                >
                  {item.title}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {children}
    </div>
  );
}
