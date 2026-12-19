import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SageSlideItem } from '../lib/sageSlides';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import { NavTab } from '../types/telemetry';

export interface StoryScene {
  id: string;
  src: string;
  alt: string;
}

const IMAGE_CATALOG = {
  // Weather scenes (user-provided + crisp autumn breeze)
  weatherClear: {
    id: 'weather-clear-sky',
    src: '/assets/aistudio/clear_sky_96e7a7dd.png',
    alt: 'Runners, walkers, and a dog enjoying clear sunlit skies along a tree-lined riverside park',
  },
  weatherHeat: {
    id: 'weather-heat-sun',
    src: '/assets/aistudio/heat_844387f5.png',
    alt: 'Pedestrians walking with sun umbrellas along a bright palm-lined avenue in warm weather',
  },
  weatherRain: {
    id: 'weather-rain-city',
    src: '/assets/aistudio/rain_in_uk_47d22159.png',
    alt: 'Commuters carrying umbrellas beside a red city bus along a rain-slicked avenue',
  },
  weatherBreeze: {
    id: 'weather-crisp-breeze',
    src: '/src/assets/images/weather_crisp_breeze_1797327854017.jpg',
    alt: 'Walkers strolling in warm coats through golden autumn leaves on a crisp morning boulevard',
  },

  // Health, movement & nutrition scenes
  bridgeRunner: {
    id: 'health-bridge-runner',
    src: '/src/assets/images/athlete_runner_tracker_1796474220418.jpg',
    alt: 'Runner crossing a city bridge at blue hour checking a fitness smartwatch and smartphone',
  },
  morningStretch: {
    id: 'health-morning-stretch',
    src: '/src/assets/images/health_morning_stretch_1797327857007.jpg',
    alt: 'Morning outdoor stretching on a wooden deck beside calm water with a smartwatch',
  },
  trailJoggers: {
    id: 'health-trail-joggers',
    src: '/src/assets/images/trail_jogger_wearable_1796474223227.jpg',
    alt: 'Two runners jogging along a misty riverside trail wearing wrist fitness trackers',
  },
  eveningAthlete: {
    id: 'health-evening-athlete',
    src: '/src/assets/images/evening_athlete_telemetry_1796474221254.jpg',
    alt: 'Athlete pausing after an evening city run to review smartwatch and smartphone telemetry',
  },
  heartRateMonitor: {
    id: 'health-heart-rate',
    src: '/src/assets/images/tool_health_heartrate_1797325964119.jpg',
    alt: 'Live heart rate curve and biometric health pulse monitor',
  },
  wellnessNutrition: {
    id: 'health-wellness-nutrition',
    src: '/src/assets/images/wellness_nutrition_hydration_1796744841844.jpg',
    alt: 'Carafe of fresh water, balanced meal bowl, and fitness smartwatch on stone',
  },
  freshMeals: {
    id: 'health-fresh-meals',
    src: '/src/assets/images/health_fresh_meals_1797327856799.jpg',
    alt: 'Fresh grilled salmon, quinoa avocado bowl, mixed berries, and lemon water outdoors',
  },

  // Plans, weekly outlook & affirmations
  plannerMorning: {
    id: 'planner-morning-goals',
    src: '/src/assets/images/planner_morning_goals_1796744842407.jpg',
    alt: 'Open daily and monthly goal planner on a sunlit wooden desk',
  },
  plannerDiary: {
    id: 'planner-leather-diary',
    src: '/src/assets/images/tool_planner_diary_1797325965857.jpg',
    alt: 'Open leather-bound daily planner and pen ready for morning schedule planning',
  },
  weeklyHorizon: {
    id: 'weekly-horizon-view',
    src: '/src/assets/images/weekly_horizon_overview_1796744844380.jpg',
    alt: 'Balcony workspace overlooking misty rolling hills at sunrise',
  },
  weeklyChart: {
    id: 'weekly-chart-view',
    src: '/src/assets/images/tool_weekly_chart_1797325968034.jpg',
    alt: 'Weekly activity and health balance bars on a clean light workspace',
  },

  // Maps & navigation
  mapsTwilight: {
    id: 'maps-city-twilight',
    src: '/src/assets/images/maps_city_twilight_1797327855887.jpg',
    alt: 'Twilight coastal city skyline with illuminated bridges and waterfront walking trails',
  },
  mapsGlobe: {
    id: 'maps-earth-globe',
    src: '/src/assets/images/tool_maps_globe_1797325966345.jpg',
    alt: 'Detailed view of Earth from orbit highlighting continents and route horizons',
  },

  // Friends & social movement
  friendsWaterfront: {
    id: 'friends-waterfront-walk',
    src: '/src/assets/images/friends_waterfront_walk_1797327857957.jpg',
    alt: 'Four friends walking and laughing together along a sunlit coastal boardwalk',
  },
  friendsDuo: {
    id: 'friends-active-duo',
    src: '/src/assets/images/friends_active_duo_1796744843976.jpg',
    alt: 'Two athletic friends walking together along a sunlit lakeside trail',
  },
  friendsAvatars: {
    id: 'friends-circle-portraits',
    src: '/src/assets/images/tool_friends_avatars_1797325966044.jpg',
    alt: 'Group of smiling accountability friends sharing active outdoor milestones',
  },

  // Apps & digital balance
  calmBalance: {
    id: 'apps-calm-balance',
    src: '/src/assets/images/apps_calm_balance_1797327858019.jpg',
    alt: 'Smartphone resting face-down beside green tea and a linen notebook on a calm oak table',
  },
  appsBalance: {
    id: 'apps-screen-balance',
    src: '/src/assets/images/apps_screen_balance_1796744841845.jpg',
    alt: 'Smartphone resting on a walnut desk in calm twilight lighting',
  },
  appsPhone: {
    id: 'apps-clean-phone',
    src: '/src/assets/images/tool_apps_phone_1797325966733.jpg',
    alt: 'Modern smartphone tilted gently in clean studio lighting',
  },
  cloudDevices: {
    id: 'apps-cloud-devices',
    src: '/src/assets/images/cloud_device_sync_1796744843691.jpg',
    alt: 'Smartphone, fitness watch, and wireless earbuds resting on dark slate',
  },
  sageForestCanopy: {
    id: 'sage-forest-canopy',
    src: '/src/assets/images/sage_forest_canopy_1797584898149.jpg',
    alt: 'Sunlit emerald forest sanctuary clearing with twisting botanical vines and golden wildflowers',
  },
} satisfies Record<string, StoryScene>;

const ALL_UNIQUE_SCENES: StoryScene[] = Object.values(IMAGE_CATALOG);

export const STORY_SCENES_BY_TAB: Record<NavTab, StoryScene[]> = {
  home: [
    IMAGE_CATALOG.weatherClear,
    IMAGE_CATALOG.morningStretch,
    IMAGE_CATALOG.mapsTwilight,
    IMAGE_CATALOG.friendsWaterfront,
    IMAGE_CATALOG.plannerMorning,
    IMAGE_CATALOG.calmBalance,
  ],
  sage: [
    IMAGE_CATALOG.sageForestCanopy,
    IMAGE_CATALOG.weatherClear,
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.morningStretch,
  ],
  apps: [
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.appsBalance,
    IMAGE_CATALOG.appsPhone,
    IMAGE_CATALOG.cloudDevices,
  ],
  health: [
    IMAGE_CATALOG.morningStretch,
    IMAGE_CATALOG.freshMeals,
    IMAGE_CATALOG.wellnessNutrition,
    IMAGE_CATALOG.bridgeRunner,
    IMAGE_CATALOG.trailJoggers,
    IMAGE_CATALOG.heartRateMonitor,
  ],
  maps: [
    IMAGE_CATALOG.mapsTwilight,
    IMAGE_CATALOG.mapsGlobe,
    IMAGE_CATALOG.bridgeRunner,
    IMAGE_CATALOG.weatherRain,
  ],
  planner: [
    IMAGE_CATALOG.plannerMorning,
    IMAGE_CATALOG.plannerDiary,
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.weeklyHorizon,
  ],
  weather: [
    IMAGE_CATALOG.weatherClear,
    IMAGE_CATALOG.weatherHeat,
    IMAGE_CATALOG.weatherRain,
    IMAGE_CATALOG.weatherBreeze,
  ],
  friends: [
    IMAGE_CATALOG.friendsWaterfront,
    IMAGE_CATALOG.friendsDuo,
    IMAGE_CATALOG.friendsAvatars,
    IMAGE_CATALOG.weatherClear,
  ],
  weekly: [
    IMAGE_CATALOG.weeklyHorizon,
    IMAGE_CATALOG.weeklyChart,
    IMAGE_CATALOG.bridgeRunner,
    IMAGE_CATALOG.plannerMorning,
  ],
  permissions: [
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.cloudDevices,
    IMAGE_CATALOG.appsPhone,
    IMAGE_CATALOG.appsBalance,
  ],
  sync: [
    IMAGE_CATALOG.cloudDevices,
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.appsBalance,
    IMAGE_CATALOG.weeklyHorizon,
  ],
  settings: [
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.plannerDiary,
    IMAGE_CATALOG.cloudDevices,
    IMAGE_CATALOG.eveningAthlete,
  ],
  guide: [
    IMAGE_CATALOG.weatherClear,
    IMAGE_CATALOG.morningStretch,
    IMAGE_CATALOG.plannerMorning,
    IMAGE_CATALOG.friendsWaterfront,
    IMAGE_CATALOG.mapsTwilight,
  ],
};

const SLIDE_GALLERIES_BY_TOPIC: Record<SageSlideItem['id'], StoryScene[]> = {
  // 4 distinct weather vistas: Clear sky -> Warm sun -> UK rain -> Crisp breeze
  weather: [
    IMAGE_CATALOG.weatherClear,
    IMAGE_CATALOG.weatherHeat,
    IMAGE_CATALOG.weatherRain,
    IMAGE_CATALOG.weatherBreeze,
  ],
  // 4 active health & step scenes
  steps: [
    IMAGE_CATALOG.bridgeRunner,
    IMAGE_CATALOG.morningStretch,
    IMAGE_CATALOG.trailJoggers,
    IMAGE_CATALOG.eveningAthlete,
  ],
  // 4 nutrition, hydration & wellness scenes
  calories: [
    IMAGE_CATALOG.freshMeals,
    IMAGE_CATALOG.wellnessNutrition,
    IMAGE_CATALOG.morningStretch,
    IMAGE_CATALOG.heartRateMonitor,
  ],
  // 4 uplifting daily reflection & affirmation scenes
  affirmation: [
    IMAGE_CATALOG.weeklyHorizon,
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.weatherClear,
    IMAGE_CATALOG.friendsWaterfront,
  ],
  // 4 plans & daily agenda scenes
  planner: [
    IMAGE_CATALOG.plannerMorning,
    IMAGE_CATALOG.plannerDiary,
    IMAGE_CATALOG.weeklyHorizon,
    IMAGE_CATALOG.calmBalance,
  ],
  // 4 maps, cityscape & globe route scenes
  maps: [
    IMAGE_CATALOG.mapsTwilight,
    IMAGE_CATALOG.mapsGlobe,
    IMAGE_CATALOG.bridgeRunner,
    IMAGE_CATALOG.weatherRain,
  ],
  // 4 friends & social movement scenes
  friends: [
    IMAGE_CATALOG.friendsWaterfront,
    IMAGE_CATALOG.friendsDuo,
    IMAGE_CATALOG.friendsAvatars,
    IMAGE_CATALOG.weatherClear,
  ],
  // 4 apps & screen-time balance scenes
  usage: [
    IMAGE_CATALOG.calmBalance,
    IMAGE_CATALOG.appsBalance,
    IMAGE_CATALOG.appsPhone,
    IMAGE_CATALOG.cloudDevices,
  ],
};

export function resolveSceneForTab(tab: NavTab): string {
  return STORY_SCENES_BY_TAB[tab][0]?.id ?? IMAGE_CATALOG.morningStretch.id;
}

function useGentleTabSlideshow(
  activeTab: NavTab,
  count: number,
  intervalMs: number
): number {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [activeTab]);

  useEffect(() => {
    if (count <= 1) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeTab, count, intervalMs]);

  return activeIndex % Math.max(1, count);
}

export function StorytellingBackdrop({
  activeTab = 'health',
}: {
  activeTab?: NavTab;
  sceneId?: string;
}) {
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const scenes = STORY_SCENES_BY_TAB[activeTab] ?? STORY_SCENES_BY_TAB.health;
  const activeIndex = useGentleTabSlideshow(activeTab, scenes.length, 7500);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-[#FAF8F3] via-[#F4EFE2] to-[#EAF3EC] dark:from-[#06110B] dark:via-[#08170F] dark:to-[#0C2115]" />

      {scenes.map((scene, idx) => {
        if (failedIds[scene.id]) return null;
        const isCurrent = idx === activeIndex;
        return (
          <img
            key={`${activeTab}-${scene.id}`}
            src={scene.src}
            alt=""
            referrerPolicy="no-referrer"
            onError={() =>
              setFailedIds((prev) => ({ ...prev, [scene.id]: true }))
            }
            className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[1600ms] ease-in-out scale-[1.02] ${
              isCurrent ? 'opacity-22 dark:opacity-34' : 'opacity-0'
            }`}
          />
        );
      })}

      <div className="absolute inset-0 bg-gradient-to-b from-[#FAF8F3]/78 via-[#FAF8F3]/86 to-[#FAF8F3]/95 dark:from-[#07120C]/68 dark:via-[#07120C]/80 dark:to-[#07120C]/94" />
    </div>
  );
}

export function StorytellingBanner({
  activeTab = 'health',
  greetingHeadline,
  palMessage,
  affirmationText,
  slides,
  onSlideAction,
}: {
  activeTab?: NavTab;
  sceneId?: string;
  onSelectScene?: (id: string) => void;
  greetingHeadline: string;
  palMessage: string;
  affirmationText?: string;
  slides?: SageSlideItem[];
  onSlideAction?: (slide: SageSlideItem) => void;
}) {
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [slideIdx, setSlideIdx] = useState(0);
  const [cycleRound, setCycleRound] = useState(0);
  const [photoStep, setPhotoStep] = useState(0);
  const [paused, setPaused] = useState(false);

  const hasSlides = Boolean(slides && slides.length > 0);
  const slideCount = hasSlides ? slides!.length : 1;
  const safeSlideIdx = slideIdx % slideCount;
  const currentSlide = hasSlides ? slides![safeSlideIdx] : null;
  const constantAffirmation =
    affirmationText?.trim() ||
    'Today I move with intention, nourish my body, and protect my calm.';

  // Advance telemetry topic every 5.6 seconds and increment round when wrapping
  useEffect(() => {
    if (!hasSlides || slideCount <= 1 || paused) return;
    const id = window.setInterval(() => {
      setPhotoStep(0);
      setSlideIdx((prev) => {
        const next = (prev + 1) % slideCount;
        if (next === 0) {
          setCycleRound((r) => r + 1);
        }
        return next;
      });
    }, 5600);
    return () => window.clearInterval(id);
  }, [hasSlides, slideCount, paused]);

  // Rotate quietly across scenes within the current category every 2.8 seconds
  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      setPhotoStep((prev) => prev + 1);
    }, 2800);
    return () => window.clearInterval(id);
  }, [paused, safeSlideIdx]);

  const fallbackScenes =
    STORY_SCENES_BY_TAB[activeTab] ?? STORY_SCENES_BY_TAB.health;
  const currentGallery = currentSlide
    ? SLIDE_GALLERIES_BY_TOPIC[currentSlide.id] ?? fallbackScenes
    : fallbackScenes;
  const preferredOffset = currentSlide?.preferredPhotoIndex ?? 0;
  const activeGalleryIndex =
    (preferredOffset + cycleRound + photoStep) % currentGallery.length;
  const activeBgScene =
    currentGallery[activeGalleryIndex] ?? currentGallery[0] ?? fallbackScenes[0];

  const handlePrev = () => {
    setPhotoStep(0);
    setSlideIdx((prev) => {
      const next = (prev - 1 + slideCount) % slideCount;
      if (prev === 0) {
        setCycleRound((r) => Math.max(0, r + 1));
      }
      return next;
    });
  };

  const handleNext = () => {
    setPhotoStep(0);
    setSlideIdx((prev) => {
      const next = (prev + 1) % slideCount;
      if (next === 0) {
        setCycleRound((r) => r + 1);
      }
      return next;
    });
  };

  const handleSelectTopic = (idx: number) => {
    setPhotoStep((prev) => prev + 1);
    setSlideIdx(idx);
  };

    const uniqueTopics = hasSlides
      ? slides!.reduce<{ label: string; id: SageSlideItem['id']; index: number }[]>(
          (acc, slide, idx) => {
            if (!acc.some((t) => t.id === slide.id)) {
              acc.push({ id: slide.id, label: slide.label, index: idx });
            }
            return acc;
          },
          []
        )
      : [];

  return (
    <section
      aria-label="Live Sage telemetry and guidance slideshow"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative rounded-2xl overflow-hidden border border-amber-500/35 dark:border-amber-400/30 h-[17.5rem] sm:h-[16.25rem] flex flex-col justify-between bg-emerald-950 shadow-sm"
    >
      <div className="absolute inset-0 bg-gradient-to-r from-[#07190F] via-[#0D2B1B] to-[#143D24]" />

      {ALL_UNIQUE_SCENES.map((scene) => {
        if (failedIds[scene.id]) return null;
        const isCurrent = activeBgScene?.id === scene.id;
        return (
          <img
            key={scene.id}
            src={scene.src}
            alt={scene.alt}
            referrerPolicy="no-referrer"
            onError={() =>
              setFailedIds((prev) => ({ ...prev, [scene.id]: true }))
            }
            className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[1100ms] ease-in-out ${
              isCurrent ? 'opacity-100' : 'opacity-0'
            }`}
          />
        );
      })}

      <div className="absolute inset-0 bg-gradient-to-t from-[#05140C]/92 via-[#071A10]/60 to-[#071A10]/32" />

      {/* Top Greeting + Live Slide Controls */}
      <div className="relative z-20 pointer-events-none px-4 pt-3.5 sm:px-6 sm:pt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-200">
          <img
            src={SAGE_PORTRAIT_IMAGE.src}
            alt=""
            referrerPolicy="no-referrer"
            className="w-4 h-4 rounded-full object-cover ring-1 ring-amber-400/75 shrink-0"
          />
          <span className="truncate max-w-[16rem] sm:max-w-md">
            {greetingHeadline} · Live Sage Telemetry
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {hasSlides && slideCount > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous telemetry slide"
                className="min-h-[34px] min-w-[34px] rounded-lg bg-black/40 hover:bg-black/65 border border-white/15 text-white flex items-center justify-center transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next telemetry slide"
                className="min-h-[34px] min-w-[34px] rounded-lg bg-black/40 hover:bg-black/65 border border-white/15 text-white flex items-center justify-center transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Animated Slide Content */}
      <div className="relative z-20 pointer-events-none px-4 py-2 sm:px-6 sm:py-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3 flex-1 min-h-0">
        <div className="max-w-2xl space-y-1 min-w-0">
          <p className="text-xs sm:text-sm italic font-medium text-amber-200/95 leading-snug line-clamp-1">
            &ldquo;{constantAffirmation}&rdquo;
          </p>

          <div
            key={`${safeSlideIdx}-${currentSlide?.id ?? 'fallback'}`}
            className="space-y-1 animate-sage-slide"
          >
            <h2 className="font-display text-lg sm:text-2xl font-extrabold tracking-tight text-white line-clamp-1">
              {currentSlide ? currentSlide.headline : greetingHeadline}
            </h2>
            <p className="text-xs sm:text-sm text-slate-100/95 leading-snug line-clamp-2">
              {currentSlide ? currentSlide.advice : palMessage}
            </p>
          </div>
        </div>

        {currentSlide && (
          <div className="flex items-center sm:flex-col sm:items-end justify-between gap-2.5 shrink-0">
            <div className="rounded-xl border border-amber-400/25 bg-black/45 backdrop-blur-md px-3 py-1.5 text-left sm:text-right">
              <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-white leading-tight">
                {currentSlide.metricValue}
              </div>
              <div className="text-[11px] font-mono text-amber-300 leading-tight">
                {currentSlide.metricSub}
              </div>
            </div>

            {onSlideAction && currentSlide.actionLabel && (
              <button
                type="button"
                onClick={() => onSlideAction(currentSlide)}
                className="pointer-events-auto min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-emerald-950 font-display text-xs font-bold whitespace-nowrap transition-colors shadow-xs"
              >
                {currentSlide.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Interactive Topic Selector Strip */}
      {uniqueTopics.length > 0 && (
        <div className="relative z-20 pointer-events-none px-4 pb-3 sm:px-6 shrink-0">
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {uniqueTopics.map((topic) => {
              const active = currentSlide?.id === topic.id;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => handleSelectTopic(topic.index)}
                  className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-white text-slate-950'
                      : 'bg-black/40 text-slate-200 hover:bg-black/60 border border-white/10'
                  }`}
                >
                  {topic.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
