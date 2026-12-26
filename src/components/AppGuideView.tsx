import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from 'lucide-react';
import { SAGE_PORTRAIT_IMAGE, TOOL_IMAGES } from '../lib/toolImages';
import { NavTab } from '../types/telemetry';
import { GuidedSettingsHelp, GuidedHelpTopic } from './GuidedSettingsHelp';

interface AppGuideViewProps {
  onNavigateTab: (tab: NavTab) => void;
  onAskSageTopic: (prompt: string) => void;
}

interface GuideArticle {
  id: string;
  title: string;
  subtitle: string;
  imageSrc: string;
  imageAlt: string;
  targetTab: NavTab;
  targetLabel: string;
  sagePrompt: string;
  points: { heading: string; detail: string }[];
  helpTopic?: GuidedHelpTopic;
}

const GUIDE_SECTIONS: GuideArticle[] = [
  {
    id: 'about',
    title: 'About Terra Daily',
    subtitle: 'What the app is all about & how your measurements guide a healthier life',
    imageSrc: TOOL_IMAGES.guide.src,
    imageAlt: TOOL_IMAGES.guide.alt,
    targetTab: 'health',
    targetLabel: 'Explore Health & Body',
    sagePrompt: 'Explain how all my measurements in Terra Daily work together for my health.',
    points: [
      {
        heading: 'What Terra Daily is all about',
        detail:
          'Terra Daily is your everyday wellness and lifestyle companion designed to help you live a healthier, steadier life without guesswork. It brings movement, body composition, meals, hydration, screen balance, daily planning, accountability friends, and live route guidance together in one calm workspace.',
      },
      {
        heading: 'Why it takes all these measurements',
        detail:
          'Health never happens in a vacuum. Your step cadence, walking speed, heart rate, BMI/WHR, calories taken vs. burnt, water intake, weather, and 24-hour phone screen and mobile data patterns each capture one piece of your daily energy load—so measuring them together reveals causes that single-purpose trackers miss.',
      },
      {
        heading: 'How measurements integrate to guide you',
        detail:
          'Every reading flows automatically into Sage, who connects the dots across your days—for instance noticing how heavy late-night screen exposure, low hydration, or imbalanced portions affect your rest and activity—and turns raw numbers into clear, practical next steps.',
      },
      {
        heading: 'Adaptive background intelligence & health judgments',
        detail:
          'Terra Daily quietly understands the interplay between live weather conditions, BMR, fluid quality (water vs. sugary/caffeinated/alcoholic drinks), step counts, and workout burn. It dynamically scales daily hydration target bands and generates proactive health judgments in the background so your displayed targets and Sage reports stay calibrated without cluttering your workspace.',
      },
      {
        heading: 'From insight to healthier daily action',
        detail:
          'With Plans & Goals alarms, weather umbrellas and UV checks, Friends accountability nudges, and Lamy’s real-time 3D Maps directions, Terra Daily doesn’t just record numbers—it actively helps you build sustainable routines every day.',
      },
    ],
  },
  {
    id: 'affirmations',
    title: 'General & Words of Affirmation',
    subtitle: 'Where affirmations live and how widget / lock-screen display works',
    imageSrc: TOOL_IMAGES.planner.src,
    imageAlt: TOOL_IMAGES.planner.alt,
    targetTab: 'planner',
    targetLabel: 'Open Plans & Goals',
    sagePrompt: 'Help me write a thoughtful daily affirmation based on my goals today.',
    points: [
      {
        heading: 'Where to write or view your affirmation',
        detail:
          'Go to Plans & Goals (or Settings) to write or update your daily words of affirmation. Your affirmation text stays visible directly inside the Home image slideshow rather than crowding your Health view.',
      },
      {
        heading: 'Home Widget & Lock-Screen access',
        detail:
          'Affirmations never show on your lock screen until you grant Widget and Notification permission.',
      },
      {
        heading: 'Calendar navigation',
        detail:
          'The top bar shows one clean Sunday–Sunday week strip. Use the left/right arrows to move week by week, or tap the calendar icon at the end to browse any month or year.',
      },
    ],
  },
  {
    id: 'steps',
    title: 'Health, Step Counter & Walking Speed',
    subtitle: 'How Terra Daily filters noise and measures live cadence and distance',
    imageSrc: TOOL_IMAGES.health.src,
    imageAlt: TOOL_IMAGES.health.alt,
    targetTab: 'health',
    targetLabel: 'Open Health & Body',
    sagePrompt: 'Explain my current step count, walking speed, and heart rate today.',
    points: [
      {
        heading: 'Adaptive gait detection & flip protection',
        detail:
          'When live motion tracking starts, Terra Daily waits for 3 steady stride beats (about 85–160 steps per minute) before locking into a walk so shaking or picking up your phone is ignored. Once locked, those initial steps count smoothly.',
      },
      {
        heading: 'Pocket screen keep-awake',
        detail:
          'In browser mode, keeping the active counter open prevents your screen from sleeping mid-walk. Inside the native Android/iOS app, your phone’s hardware pedometer chip counts 24/7 even with the app closed.',
      },
      {
        heading: 'Why walking speed matters',
        detail:
          'A gentle 3.0–4.2 km/h stroll supports recovery and glucose balance, while a brisk 4.8–6.4 km/h pace builds aerobic endurance and burns more energy per minute with low joint impact.',
      },
      {
        heading: 'Health inputs order (BMI -> Calories -> Hydration)',
        detail:
          'Body measurements & BMI/WHR appear first, followed by Calories Taken & Burnt, and then your Daily Hydration Tracker right below.',
      },
    ],
    helpTopic: 'motion',
  },
  {
    id: 'sage',
    title: 'Sage AI Companion & 15-Minute Auto-Save',
    subtitle: 'How Sage chats, voice, meal photos, and saved history behave',
    imageSrc: SAGE_PORTRAIT_IMAGE.src,
    imageAlt: SAGE_PORTRAIT_IMAGE.alt,
    targetTab: 'health',
    targetLabel: 'Chat with Sage',
    sagePrompt: 'Give me a quick checkup on how I am doing across steps, water, and screen time.',
    points: [
      {
        heading: 'Fixed 15-minute idle auto-save',
        detail:
          'Conversations with Sage automatically save and close after 15 minutes of idle time so your health screen stays clean. You can also tap Save & Close anytime, or tap Saved Chats to browse earlier conversations whenever you are online.',
      },
      {
        heading: 'Voice, meal photos & one-tap actions',
        detail:
          'Attach meal or scale photos for Sage to inspect, record voice notes with the mic, listen to replies aloud, and tap suggested action buttons to log water, meals, or alarms directly.',
      },
    ],
  },
  {
    id: 'plans',
    title: 'Plans, Alarms & Lock-Screen Alerts',
    subtitle: 'Continuous schedule checks, 5-minute countdowns & Screen Rest Guard',
    imageSrc: TOOL_IMAGES.planner.src,
    imageAlt: TOOL_IMAGES.planner.alt,
    targetTab: 'planner',
    targetLabel: 'Open Plans & Goals',
    sagePrompt: 'Review my tasks and long-term goals and help me plan my next hour.',
    points: [
      {
        heading: 'Continuous schedule checks & 5-minute countdown',
        detail:
          'Terra Daily continuously monitors your armed task alarms. When an upcoming task is 5 minutes away, a live countdown appears on your Home Glance widget before triggering a chime and notification at the exact minute.',
      },
      {
        heading: '12-Hour Screen Rest Guard',
        detail:
          'If continuous screen time reaches 12 hours without a break, Terra Daily flags a rest advisory so you can pause, stretch, and reset the stretch timer.',
      },
      {
        heading: 'Weekly goal reminders & weather advisories',
        detail:
          'Monthly and yearly goals trigger weekly progress check-ins, and Open-Meteo weather alerts notify you about rain probability, heat, or UV exposure before outdoor walks.',
      },
    ],
    helpTopic: 'notifications',
  },
  {
    id: 'apps',
    title: 'Apps, Permissions & Browser vs. Native',
    subtitle: 'What Permissions & Sync controls and how 24h Apps works',
    imageSrc: TOOL_IMAGES.permissions.src,
    imageAlt: TOOL_IMAGES.permissions.alt,
    targetTab: 'permissions',
    targetLabel: 'Open Permissions & Sync',
    sagePrompt: 'Walk me through which permissions I should turn on for my device.',
    points: [
      {
        heading: '24/7 Step Counter',
        detail:
          'Reads your phone’s hardware step chip (CMPedometer / Android Step Counter + Health store) even while Terra Daily is closed. Web browsers pause motion sensors when locked.',
      },
      {
        heading: 'Screen Time & Data (Usage Access)',
        detail:
          'On Android native, Usage Access reads screen minutes, opens, foreground/background cellular MB, and Wi-Fi traffic across all installed apps. On web or iOS, browsers isolate other apps, so use Log App Session or CSV import.',
      },
      {
        heading: 'GPS & Weather / Alerts & Alarms',
        detail:
          'Location measures outdoor speed, distance, and local rain/UV alerts. Notifications deliver timed alarms, Sage health advisories, and lock-screen affirmations.',
      },
    ],
    helpTopic: 'location',
  },
  {
    id: 'maps',
    title: '3D Maps & Lamy Route Guide',
    subtitle: 'Real-time YOU pointer, Colored Route Outcomes, Lamy’s voice & street directions',
    imageSrc: TOOL_IMAGES.maps.src,
    imageAlt: TOOL_IMAGES.maps.alt,
    targetTab: 'maps',
    targetLabel: 'Open 3D Maps',
    sagePrompt: 'Tell me how Lamy helps me choose a route and read directions on 3D Maps.',
    points: [
      {
        heading: 'Live position & orientation',
        detail:
          '3D Maps displays your live GPS position and heading pointer (YOU) as you move across 3D buildings, Night 3D, Streets, 2D flat, or Earth Globe views. Follow mode keeps the camera locked on you while you walk, cycle, or drive.',
      },
      {
        heading: 'Colored Route Outcomes',
        detail:
          'When you choose a destination, Lamy draws color-coded routes on the map so you can compare Walk (Emerald), Bike (Cyan), Transit (Amber), and Drive (Sky Blue) side by side—calibrated automatically to your live speed—plus 3-stage highlights showing Start, Main Corridor, and Final Approach.',
      },
      {
        heading: 'Lamy’s map intelligence, road navigation & interactive chat',
        detail:
          'Lamy is Terra Daily’s navigation specialist who handles maps, geography, roads, and movements alone on the app. In the chat space, she has broad mapping intelligence to answer your road and navigation questions—comparing distances in km and miles, evaluating routes, and explaining highways—while providing speed-calibrated live turn-by-turn guidance and off-route recovery when you are on the move.',
      },
      {
        heading: 'Lost-user quick scans & custom pins',
        detail:
          'Tap Nearest Transit, Nearest Hospital, Nearest Police, or Safe Public Spot to locate nearby help right away, Shift + Click or use Drop Pin on Map anywhere, or tap Move YOU Here to test routes from any location worldwide.',
      },
    ],
    helpTopic: 'bluetooth',
  },
];

export function AppGuideView({
  onNavigateTab,
  onAskSageTopic,
}: AppGuideViewProps) {
  const [openSectionId, setOpenSectionId] = useState<string>('about');

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
            <img
              src={TOOL_IMAGES.guide.src}
              alt={TOOL_IMAGES.guide.alt}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-xl object-cover ring-1 ring-amber-500/40 shrink-0"
            />
            <span>Terra Daily App Guide</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Start with what Terra Daily is all about, then explore steps, Sage, alarms, permissions, and 3D Maps.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onAskSageTopic(
              'Give me a quick personalized tour of what I can do in Terra Daily right now.'
            )
          }
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <img
            src={SAGE_PORTRAIT_IMAGE.src}
            alt=""
            referrerPolicy="no-referrer"
            className="w-4 h-4 rounded-full object-cover ring-1 ring-white/60 shrink-0"
          />
          <span>Ask Sage Instead</span>
        </button>
      </div>

      <div className="space-y-3">
        {GUIDE_SECTIONS.map((section) => {
          const isOpen = openSectionId === section.id;
          return (
            <section
              key={section.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0D1F15]/88 backdrop-blur-md overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setOpenSectionId(isOpen ? '' : section.id)
                }
                className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={section.imageSrc}
                    alt={section.imageAlt}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-xl object-cover ring-1 ring-emerald-500/25 shrink-0 bg-slate-900"
                  />
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50">
                      {section.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {section.subtitle}
                    </p>
                  </div>
                </div>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {section.points.map((pt) => (
                      <div
                        key={pt.heading}
                        className="rounded-xl bg-slate-50/85 dark:bg-slate-900/55 p-3.5 space-y-1"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>{pt.heading}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {pt.detail}
                        </p>
                      </div>
                    ))}
                  </div>

                  {section.helpTopic && (
                    <GuidedSettingsHelp topic={section.helpTopic} compact />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(section.targetTab)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>{section.targetLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onAskSageTopic(section.sagePrompt)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-500/20 transition-colors"
                    >
                      <img
                        src={SAGE_PORTRAIT_IMAGE.src}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-4 h-4 rounded-full object-cover ring-1 ring-emerald-500/45 shrink-0"
                      />
                      <span>Ask Sage About This</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
