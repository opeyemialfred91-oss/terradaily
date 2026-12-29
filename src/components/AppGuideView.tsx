import { ReactNode, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
} from 'lucide-react';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import { NavTab } from '../types/telemetry';
import { GuidedHelpTopic, GuidedSettingsHelp } from './GuidedSettingsHelp';

interface AppGuideViewProps {
  onNavigateTab: (tab: NavTab) => void;
  onAskSageTopic: (prompt: string) => void;
}

interface GuideChapter {
  id: string;
  num: string;
  title: string;
  shortTitle: string;
  targetTab?: NavTab;
  targetLabel?: string;
  sagePrompt?: string;
  helpTopic?: GuidedHelpTopic;
  content: ReactNode;
}

function StepList({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2.5 my-3">
      {items.map((item, idx) => (
        <li key={idx} className="flex items-start gap-3 text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed">
          <span className="mt-0.5 w-5 h-5 rounded-full bg-[#284B38] dark:bg-[#78977B] text-[#F6F5EF] dark:text-[#0D1611] text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
            {idx + 1}
          </span>
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ol>
  );
}

function BulletList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2 my-3">
      {items.map((item, idx) => (
        <li key={idx} className="flex items-start gap-2.5 text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed">
          <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#78977B] shrink-0" aria-hidden="true" />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Callout({
  title,
  children,
  warm = false,
}: {
  title: string;
  children: ReactNode;
  warm?: boolean;
}) {
  return (
    <div
      className={`my-4 rounded-xl border p-3.5 text-xs sm:text-sm leading-relaxed ${
        warm
          ? 'bg-[#F9F6EE] dark:bg-[#231D12] border-[#E2D2AF] dark:border-[#6B5427] border-l-4 border-l-[#9A7B3B] text-[#343B35] dark:text-[#EFE7D4]'
          : 'bg-[#F0F4F0] dark:bg-[#14231A] border-[#C1D5C2] dark:border-[#2C4636] border-l-4 border-l-[#284B38] dark:border-l-[#78977B] text-[#343B35] dark:text-[#E5EBE3]'
      }`}
    >
      <div
        className={`font-semibold mb-1 ${
          warm
            ? 'text-[#634C20] dark:text-[#DBC189]'
            : 'text-[#1F3C2C] dark:text-[#B9CEBA]'
        }`}
      >
        {title}
      </div>
      <div>{children}</div>
    </div>
  );
}

function GuideFigure({
  src,
  alt,
  caption,
  narrow = false,
}: {
  src: string;
  alt: string;
  caption: string;
  narrow?: boolean;
}) {
  return (
    <figure className="my-4 p-3 rounded-xl bg-[#F6F5EF] dark:bg-[#0E1812] border border-[#DEDCCF] dark:border-[#24352B] text-center">
      <img
        src={src}
        alt={alt}
        className={`mx-auto rounded-lg border border-[#DEDCCF] dark:border-[#2A3F32] object-contain ${
          narrow ? 'max-h-[280px] w-auto' : 'max-w-full h-auto'
        }`}
      />
      <figcaption className="mt-2 text-xs italic text-[#525F54] dark:text-[#A9B7AA] leading-snug">
        {caption}
      </figcaption>
    </figure>
  );
}

function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: 'ready' | 'limited' | 'upcoming';
}) {
  const styles =
    tone === 'ready'
      ? 'bg-[#DFEADF] dark:bg-[#1F3A2A] text-[#1F3C2C] dark:text-[#B9CEBA]'
      : tone === 'limited'
      ? 'bg-[#F9F6EE] dark:bg-[#2E2513] text-[#634C20] dark:text-[#DBC189]'
      : 'bg-[#ECEAE0] dark:bg-[#1E2A22] text-[#525F54] dark:text-[#A9B7AA]';
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${styles}`}>
      {label}
    </span>
  );
}

const SUBHEAD =
  'font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#284B38] dark:text-[#B9CEBA] mt-5 mb-2';

const CHAPTERS: GuideChapter[] = [
  {
    id: 'ch1',
    num: 'Chapter 1',
    title: 'Welcome to Terra Daily',
    shortTitle: '1. Welcome to Terra Daily',
    targetTab: 'home',
    targetLabel: 'Open Home',
    sagePrompt: 'Explain how all my measurements in Terra Daily work together for my health.',
    content: (
      <>
        <p className="text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed mb-3">
          Terra Daily is your everyday wellness and lifestyle companion. Instead of making you juggle five separate apps, it brings movement, meals, water, sleep, medical reference profiles, daily planning, local weather, friend accountability, screen balance, and 3D map navigation into one calm, warm space.
        </p>
        <h3 className={SUBHEAD}>How Your Measurements Work Together</h3>
        <p className="text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed mb-3">
          Health rarely changes from a single number alone. Your steps, walking speed, heart rate, BMI and waist-to-hip ratio, calories taken versus burnt, raw versus net hydration, overnight sleep, local weather, and 24-hour screen time each capture one part of your daily energy load. Bringing them together lets Sage spot patterns—such as low hydration on hot days or light meals after short sleep—and offer clear next steps.
        </p>
        <h3 className={SUBHEAD}>How to Move Around the App</h3>
        <BulletList
          items={[
            <><strong>Top Navigation Bar:</strong> Quick tabs for <strong>Home</strong>, <strong>Sage</strong>, <strong>Health</strong>, <strong>Maps</strong>, <strong>Apps</strong>, <strong>Plans</strong>, <strong>Weather</strong>, <strong>Friends</strong>, and <strong>Cloud+</strong>.</>,
            <><strong>Full Menu Drawer:</strong> Tap the menu icon at the top-left corner to reach every section, including <strong>Weekly Report</strong>, <strong>Permissions &amp; Sync</strong>, <strong>Settings</strong>, and the built-in <strong>App Guide</strong>.</>,
            <><strong>Week Calendar Strip:</strong> A clean Sunday–Sunday strip sits at the top. Tap arrows to move week by week, or tap the calendar icon to jump to any past or future date.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'ch2',
    num: 'Chapter 2',
    title: 'Getting Started: Onboarding & Sign-In',
    shortTitle: '2. Getting Started: Onboarding & Sign-In',
    targetTab: 'sync',
    targetLabel: 'Open Cloud Sync',
    sagePrompt: 'Walk me through setting up my Terra Daily account and verifying my email.',
    content: (
      <>
        <h3 className={SUBHEAD}>Five-Step First-Time Setup</h3>
        <StepList
          items={[
            <><strong>Plant Your Daily Goals:</strong> Pick the areas you care about most (calories, medical checkups, maps &amp; road guidance, weather, daily steps, or screen balance).</>,
            <><strong>Set Your Calorie Focus:</strong> Choose whether you want to <em>Maintain Balance</em>, <em>Reduce Net Surplus</em>, or <em>Increase Net Surplus</em>.</>,
            <><strong>Personalize Your Roots:</strong> Enter your nickname, birthday, sex, optional profile photo, and optional body measurements (height, weight, waist, hips) in metric or imperial units.</>,
            <><strong>Connect Nature &amp; GPS:</strong> Grant optional permissions for background steps, location/weather, notifications, and (on Android) Usage Access. You can change any of these later.</>,
            <><strong>Ready to Flourish:</strong> Finish setup to open your Home dashboard.</>,
          ]}
        />
        <h3 className={SUBHEAD}>Creating an Account or Signing In</h3>
        <StepList
          items={[
            <>Open the sign-in window or go to <strong>Cloud Sync &amp; Account</strong> (<strong>Cloud+</strong> tab → <strong>Cloud Sync</strong>).</>,
            <><strong>New account:</strong> Register with your <strong>email address and password</strong> first to start onboarding.</>,
            <><strong>Existing account:</strong> Choose <strong>Sign In with Google</strong>, <strong>Sign In with Apple ID</strong>, or your email and password once your account has been created and verified.</>,
            <><strong>Verify email:</strong> Terra Daily sends a verification link from <span className="font-mono text-xs">firebaseapp.com</span>. Open your Inbox, Spam, or Promotions folder, tap the link, then return to <strong>Cloud Sync</strong> and tap <strong>I Verified · Sync Now</strong> (or <strong>Sync Now</strong>).</>,
            <>If you forget your password, tap the password reset option on the sign-in card to receive a reset email.</>,
          ]}
        />
        <Callout title="Using without an account">
          Your data still saves locally on your current device if you skip sign-in or wait to verify your email.
        </Callout>
      </>
    ),
  },
  {
    id: 'ch3',
    num: 'Chapter 3',
    title: 'Your Home Dashboard',
    shortTitle: '3. Your Home Dashboard',
    targetTab: 'home',
    targetLabel: 'Open Home',
    sagePrompt: 'Give me a quick overview of what my Home dashboard is showing today.',
    content: (
      <>
        <p className="text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed mb-3">
          Every visit starts on <strong>Home</strong>—a clean overview of your day without visual clutter.
        </p>
        <GuideFigure
          src="/user-guide/images/screen-home-greeting.png"
          alt="Terra Daily Home greeting with quick Log Water and Log Meal buttons"
          caption="Actual Terra Daily Home greeting showing the local date, weather summary, and Log Water / Log Meal buttons (captured Dec 27, 2026)."
        />
        <StepList
          items={[
            <>Check the top bar for today’s date, your current city temperature, and your personal time-of-day greeting.</>,
            <>Use <strong>Log Water</strong> or <strong>Log Meal</strong> (with the + icon) to record drinks and meals in seconds without leaving Home.</>,
            <>Read any caring check-in banner at the top and tap <strong>Let Sage Advise Me</strong> whenever you want tailored feedback.</>,
            <>Review your glance cards for hydration, meals/calories, and daily progress, or scroll down to jump straight into any tool group (<em>Daily wellness</em>, <em>Explore &amp; balance</em>, and <em>Account &amp; guide</em>).</>,
          ]}
        />
        <GuideFigure
          src="/user-guide/images/screen-checkin-banner.png"
          alt="Caring check-in banner with Let Sage Advise Me button"
          caption="Actual Terra Daily caring check-in alert highlighting energy balance and offering a direct button to chat with Sage (captured Dec 26, 2026)."
        />
      </>
    ),
  },
  {
    id: 'ch4',
    num: 'Chapter 4',
    title: 'Activity, Steps, Body & Sleep',
    shortTitle: '4. Activity, Steps, Body & Sleep',
    targetTab: 'health',
    targetLabel: 'Open Health & Body',
    sagePrompt: 'Explain my current step count, walking speed, and sleep balance.',
    helpTopic: 'motion',
    content: (
      <>
        <p className="text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed mb-3">
          Open the <strong>Health</strong> tab to see your key cards first (<strong>Calories</strong>, <strong>Hydration</strong>, and <strong>Sleep</strong>) and scroll to <strong>More Health Tools</strong> for <strong>Body Measurements</strong>, <strong>Medical Records</strong> (with the stethoscope-and-document icon), and <strong>Steps &amp; Sensors</strong>.
        </p>
        <h3 className={SUBHEAD}>Counting Steps Accurately</h3>
        <StepList
          items={[
            <>Open <strong>Health → Steps &amp; Sensors</strong>.</>,
            <><strong>On the installed iPhone or Android app:</strong> Grant Motion / Physical Activity permission once. Your phone’s built-in hardware pedometer chip then counts steps 24/7—even when Terra Daily is closed—and refreshes automatically when you return.</>,
            <><strong>In a web browser (Chrome or Safari):</strong> Start live motion tracking while keeping the screen awake in your pocket. Terra Daily uses <em>adaptive 3-beat gait detection</em> (85–160 steps/min) so shaking or picking up your phone is filtered out. Gentle walks run around 3.0–4.2 km/h; brisk aerobic walks run around 4.8–6.4 km/h.</>,
            <><strong>Optional Apple Health Import:</strong> Tap <strong>Import Apple Health (.xml/.csv)</strong> to load past steps, energy, heart rate, or body records exported from iPhone Health (<em>Profile → Export All Health Data</em>).</>,
          ]}
        />
        <h3 className={SUBHEAD}>Body Measurements, Sleep &amp; Medical Records</h3>
        <BulletList
          items={[
            <><strong>Body Measurements:</strong> Log weight, height, waist, and hips to automatically track BMI, waist-to-hip ratio (WHR), and 12-month history.</>,
            <><strong>Sleep:</strong> Log overnight sleep and daytime naps separately. Naps are displayed alongside your day without distorting your overnight sleep average.</>,
            <><strong>Medical Records:</strong> Optionally record kidney stage/filtration (eGFR), liver status, glycemic/blood-sugar status, and any doctor-prescribed daily fluid limit so Terra Daily can calibrate smarter fluid balance. (This section stores structured health status values rather than uploaded PDFs or document files.)</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'ch5',
    num: 'Chapter 5',
    title: 'Hydration & Meals',
    shortTitle: '5. Hydration & Meals',
    targetTab: 'health',
    targetLabel: 'Open Hydration & Meals',
    sagePrompt: 'Review my water intake and meals logged today.',
    content: (
      <>
        <h3 className={SUBHEAD}>Logging Water &amp; Drinks</h3>
        <GuideFigure
          src="/user-guide/images/screen-hydration.png"
          alt="Terra Daily Hydration Tracker vessel with quick-add water buttons"
          caption="Hydration Tracker captured from an earlier build (Dec 26, 2026) showing +250 ml / +500 ml labels. The current app displays +25 cl / +50 cl (and +75 cl in the Hydration card)."
        />
        <StepList
          items={[
            <>Tap <strong>Log Water</strong> on Home or open <strong>Health → Hydration</strong>.</>,
            <>Use <strong>+25 cl</strong> or <strong>+50 cl</strong> (equal to 250 ml / 500 ml; <strong>+75 cl</strong> is also available inside the Hydration card) for quick plain-water entries, or tap <strong>More drinks</strong> to log coffee, tea, juice, milk, electrolyte drinks, soda, or other beverages.</>,
            <>Choose your preferred volume unit (such as ml, cl, or L), adjust the time if needed, and optionally add a note.</>,
            <>Terra Daily tracks both <strong>raw volume</strong> and <strong>net hydration</strong>, adjusting for sugary, caffeinated, or alcoholic drinks—and scales your daily target band with live weather and activity.</>,
          ]}
        />
        <h3 className={SUBHEAD}>Logging &amp; Editing Meals</h3>
        <GuideFigure
          src="/user-guide/images/screen-meals.png"
          alt="Terra Daily logged meal entries showing Synced badge, Edit, and delete controls"
          caption="Actual meal log list with portion sizes, calorie estimates, Synced badge, Edit button, and Saved Logs access (captured Dec 27, 2026)."
        />
        <StepList
          items={[
            <>Tap <strong>Log Meal</strong> on Home or open <strong>Health → Calories</strong>.</>,
            <>Enter what you ate and your portion size (for example, “Jollof rice and chicken, 4 serving spoons”).</>,
            <>Tap <strong>Edit</strong> next to any entry to adjust calories or portions, tap the trash icon to remove an entry, or tap <strong>Saved Logs</strong> to review earlier days.</>,
            <>When online, you can also attach a meal photo inside Sage chat for quick calorie and portion guidance.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'ch6',
    num: 'Chapter 6',
    title: 'Sage AI Wellness Companion',
    shortTitle: '6. Sage AI Wellness Companion',
    targetTab: 'sage',
    targetLabel: 'Open Sage',
    sagePrompt: 'Give me a quick checkup on how I am doing across steps, water, and sleep.',
    content: (
      <>
        <p className="text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed mb-3">
          <strong>Sage</strong> connects the dots across your steps, sleep, hydration, meals, weather, and screen habits—turning raw numbers into friendly, plain-English next steps.
        </p>
        <GuideFigure
          src="/user-guide/images/screen-sage-briefing.png"
          alt="Actual Sage daily briefing showing Rest, Energy, Do More, and Do Less cards"
          caption="Actual Sage daily briefing summarizing sleep and energy patterns with practical Do More and Do Less recommendations (captured Dec 27, 2026)."
        />
        <StepList
          items={[
            <>Open the <strong>Sage</strong> tab (or tap <strong>Let Sage Advise Me</strong> from a check-in banner).</>,
            <>Pick a focus pill if you want specific help: <strong>Ask Anything</strong>, <strong>App Help</strong>, <strong>World &amp; Ideas</strong>, <strong>Plans &amp; Goals</strong>, or <strong>Health &amp; Body</strong>.</>,
            <>Type a question, tap the microphone to record a voice note, listen to replies read aloud, or attach a meal or scale photo.</>,
            <>Tap any suggested action button inside Sage’s reply to log water, meals, or alarms right away.</>,
            <>When you finish, tap <strong>Save &amp; Close</strong>—or let Terra Daily’s automatic <strong>15-minute idle auto-save</strong> archive the chat cleanly into <strong>Saved Chats</strong>.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'ch7',
    num: 'Chapter 7',
    title: '3D Maps & Lamy Route Guidance',
    shortTitle: '7. 3D Maps & Lamy Route Guidance',
    targetTab: 'maps',
    targetLabel: 'Open 3D Maps',
    sagePrompt: 'Tell me how Lamy helps me choose a route and read directions on 3D Maps.',
    content: (
      <>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-7">
            <p className="text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed mb-3">
              <strong>Lamy</strong> is Terra Daily’s dedicated navigation specialist. She handles maps, geography, roads, and live directions while Sage stays focused on health and daily life.
            </p>
            <StepList
              items={[
                <>Open the <strong>Maps</strong> tab to view your live GPS <strong>YOU</strong> pointer and direction cone.</>,
                <>Choose a map view (<strong>Street 3D</strong>, <strong>Globe</strong>, or <strong>2D</strong>) and surface style (3D City, Night 3D, Streets, or Satellite).</>,
                <>Use the <strong>Terrain</strong> and <strong>Buildings</strong> buttons to toggle 3D hills or real-height buildings (buildings start hidden by default so streets stay clean and uncluttered).</>,
                <>Pick a destination to compare color-coded routes: <strong>Walk</strong> (emerald), <strong>Bike</strong> (cyan), <strong>Transit</strong> (amber), and <strong>Drive</strong> (sky blue). Follow the clean live next-turn banner at the top.</>,
                <>Tap <strong>Nearest Transit</strong>, <strong>Nearest Hospital</strong>, <strong>Nearest Police</strong>, or <strong>Safe Public Spot</strong> anytime you need quick local help.</>,
              ]}
            />
          </div>
          <div className="md:col-span-5">
            <GuideFigure
              src="/user-guide/images/lamy-guide.png"
              alt="Lamy navigation specialist character artwork"
              caption="Lamy, Terra Daily’s route and geography guide."
              narrow
            />
          </div>
        </div>
        <GuideFigure
          src="/user-guide/images/screen-lamy-bar.png"
          alt="Lamy route question bar inside 3D Maps"
          caption="Ask Lamy about roads, landmarks, or travel distances directly inside the Maps tab. Attribution credits OpenStreetMap, OpenFreeMap, and AWS Terrain Tiles (captured Dec 26, 2026)."
        />
        <Callout title="Good to know about Satellite view" warm>
          Free cloudless satellite imagery (EOX Sentinel-2) is sharpest up to zoom level 14. Street outlines stay crisp at closer zoom without floating vector box borders over roofs.
        </Callout>
      </>
    ),
  },
  {
    id: 'ch8',
    num: 'Chapter 8',
    title: 'Plans, Weather, Friends & 24h Apps',
    shortTitle: '8. Plans, Weather, Friends & 24h Apps',
    targetTab: 'planner',
    targetLabel: 'Open Plans & Goals',
    sagePrompt: 'Help me organize my tasks, goals, and screen balance for today.',
    helpTopic: 'notifications',
    content: (
      <BulletList
        items={[
          <><strong>Plans &amp; Goals:</strong> Organized into <strong>Tasks &amp; Alarms</strong> (with 5-minute countdown lock-screen alerts when notification permission is granted), <strong>Monthly &amp; Yearly Goals</strong> (with weekly reminders), and <strong>Mindset → Words of Affirmation</strong>. (Weather &amp; City and Screen Rest Guard are no longer listed in this directory—weather lives cleanly in its own tab.)</>,
          <><strong>Weather &amp; Gear:</strong> Open the <strong>Weather</strong> tab for live Open-Meteo forecasts, rain/heat/UV advisories, city search, GPS refresh, and outdoor gear suggestions.</>,
          <><strong>Friends:</strong> Search for friends, send or accept requests, cheer daily progress, create shared goals, and send friendly nudges.</>,
          <><strong>24h Apps:</strong> Track daily screen time, app launches, and mobile/Wi-Fi data totals. On native Android with Usage Access enabled, stats sync automatically; on Web or iPhone, use manual session logging or file import.</>,
        ]}
      />
    ),
  },
  {
    id: 'ch9',
    num: 'Chapter 9',
    title: 'iPhone vs. Android vs. Web Comparison',
    shortTitle: '9. iPhone vs. Android vs. Web Guide',
    targetTab: 'permissions',
    targetLabel: 'Open Permissions & Sync',
    helpTopic: 'location',
    content: (
      <div className="overflow-x-auto my-2">
        <table className="w-full text-xs sm:text-sm border-collapse">
          <thead>
            <tr className="bg-[#ECEAE0] dark:bg-[#1B2A20] text-[#1F3C2C] dark:text-[#D5E4D6] text-left">
              <th className="p-2.5 font-semibold">Feature</th>
              <th className="p-2.5 font-semibold">Web / Home Screen PWA</th>
              <th className="p-2.5 font-semibold">iPhone Native App</th>
              <th className="p-2.5 font-semibold">Android Native App</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] text-[#343B35] dark:text-[#E5EBE3]">
            <tr>
              <td className="p-2.5 font-semibold">Step Counting</td>
              <td className="p-2.5">Foreground only while app is open (Safari may ask to tap to resume).</td>
              <td className="p-2.5">24/7 background via Apple <span className="font-mono text-xs">CMPedometer</span> &amp; HealthKit.</td>
              <td className="p-2.5">24/7 background via hardware step sensor &amp; Health Connect.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Health Store Sync</td>
              <td className="p-2.5">Manual Apple Health <span className="font-mono text-xs">.xml/.csv</span> import only.</td>
              <td className="p-2.5">Direct Apple HealthKit read sync + XML/CSV import.</td>
              <td className="p-2.5">Direct Health Connect read sync (Android 8.0 / API 26+).</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">24h Screen Time &amp; Data</td>
              <td className="p-2.5">Manual log or CSV/JSON import (browsers isolate other apps).</td>
              <td className="p-2.5">Manual log or import (iOS sandboxes other apps’ data).</td>
              <td className="p-2.5">Automatic system sync after enabling <em>Usage Access</em>.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">GPS &amp; Weather</td>
              <td className="p-2.5">Works with browser location permission.</td>
              <td className="p-2.5">CoreLocation GPS &amp; local weather.</td>
              <td className="p-2.5">Android Fine Location GPS &amp; local weather.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Alarms &amp; Notifications</td>
              <td className="p-2.5">In-app chimes &amp; browser alerts (where supported).</td>
              <td className="p-2.5">Native local notifications &amp; scheduled alarms.</td>
              <td className="p-2.5">Native notifications &amp; exact alarm scheduling.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Offline Policy Screen</td>
              <td className="p-2.5">Web Privacy Policy page (<span className="font-mono text-xs">privacypolicy.html</span>).</td>
              <td className="p-2.5">System HealthKit permission prompts &amp; privacy text.</td>
              <td className="p-2.5">Offline-ready <span className="font-mono text-xs">privacypolicy.html</span> inside Health Connect.</td>
            </tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: 'ch10',
    num: 'Chapter 10',
    title: 'History, Weekly Reports & Exports',
    shortTitle: '10. History, Weekly Reports & Exports',
    targetTab: 'weekly',
    targetLabel: 'Open Weekly Report',
    content: (
      <StepList
        items={[
          <><strong>Browse Past Days:</strong> Use the top Sunday–Sunday week strip or tap the calendar icon to open any past date and inspect meals, drinks, steps, and notes.</>,
          <><strong>Open Weekly Report:</strong> Open the left menu drawer and select <strong>Weekly Report</strong> to review 7-day steps, energy balance, macro breakdowns (protein, carbs, fat, fiber, sugar), and screen-time trends.</>,
          <><strong>Export Your Data:</strong> Inside <strong>Weekly Report</strong>, tap <strong>Export CSV</strong> or <strong>Export JSON</strong> to download a copy of your records. You can also export a summary from <strong>Cloud+ → Gear, Teams &amp; Support</strong> via <strong>Export Wellness Summary</strong>.</>,
        ]}
      />
    ),
  },
  {
    id: 'ch11',
    num: 'Chapter 11',
    title: 'Settings, Privacy & Cloud Sync',
    shortTitle: '11. Settings, Privacy & Cloud Sync',
    targetTab: 'settings',
    targetLabel: 'Open Settings',
    content: (
      <>
        <h3 className={SUBHEAD}>Settings Sections</h3>
        <BulletList
          items={[
            <><strong>Name, Bio &amp; Profile:</strong> Update your display name, nickname, photo, birthday, and bio.</>,
            <><strong>Daily Goals, Affirmation &amp; Theme:</strong> Daily goals appear first for quick access, followed by your Daily Words of Affirmation and Display Access settings, light/dark theme, accent color, and the <strong>Show scroll guide</strong> toggle.</>,
            <><strong>Security &amp; Accounts:</strong> Manage sign-in providers and account access.</>,
            <><strong>Permissions &amp; Alerts:</strong> Quick links to motion, location, notification, and device settings.</>,
          ]}
        />
        <h3 className={SUBHEAD}>Cloud Sync &amp; Privacy</h3>
        <StepList
          items={[
            <>Open <strong>Cloud+ → Cloud Sync</strong> to see your <strong>Cloud Account Status</strong>, email verification prompt, <strong>Sync State</strong>, and <strong>Last Cloud Sync</strong> time.</>,
            <>Use the checkbox labeled <strong>Automatically push live sensor and usage updates to cloud storage when signed in</strong> to control automatic sensor/usage pushes. Tap <strong>Sync Now</strong> anytime to attempt a manual sync (or <strong>I Verified · Sync Now</strong> after confirming your email; <strong>Retry Sync</strong> appears if blocked).</>,
            <>If you want to clear local metrics on one device, use <strong>Reset All Telemetry to 0</strong> in <strong>Cloud Sync</strong> (or <strong>Reset All Telemetry Metrics to 0</strong> in <strong>Settings</strong>), which resets steps, app usage, calories, and heart rate to 0 locally.</>,
            <>Terra Daily <strong>never sells your health data</strong>, never shares it with ad brokers, and lets you revoke sensor permissions anytime. On Android, Health Connect’s built-in privacy dialog opens <span className="font-mono text-xs">privacypolicy.html</span>.</>,
          ]}
        />
        <Callout title="Known cloud sync limitation (observed Dec 29, 2026)" warm>
          Cloud sync is not guaranteed to succeed on every session. A live diagnostics export from an iOS standalone PWA session recorded <span className="font-mono text-xs">permission-denied</span> errors on <span className="font-mono text-xs">dailySnapshots</span> and <span className="font-mono text-xs">sageReports</span> writes even while online and email-verified. When this happens, <strong>Cloud Sync</strong> displays <strong>Sync Blocked</strong>, <strong>Sync Diagnostics</strong> inside <strong>Settings</strong> records the error, and your entries stay saved locally on your device.
        </Callout>
      </>
    ),
  },
  {
    id: 'ch12',
    num: 'Chapter 12',
    title: 'Ready Today vs. Limited or Upcoming',
    shortTitle: '12. Ready Today vs. Limited or Upcoming',
    targetTab: 'sync',
    targetLabel: 'Open Cloud+',
    content: (
      <div className="overflow-x-auto my-2">
        <table className="w-full text-xs sm:text-sm border-collapse">
          <thead>
            <tr className="bg-[#ECEAE0] dark:bg-[#1B2A20] text-[#1F3C2C] dark:text-[#D5E4D6] text-left">
              <th className="p-2.5 font-semibold">Area</th>
              <th className="p-2.5 font-semibold">Status</th>
              <th className="p-2.5 font-semibold">What to Expect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] text-[#343B35] dark:text-[#E5EBE3]">
            <tr>
              <td className="p-2.5">Core local tracking (steps, hydration, meals, sleep, body metrics, structured medical status)</td>
              <td className="p-2.5"><StatusBadge label="Implemented" tone="ready" /></td>
              <td className="p-2.5">Active today with local device saving. Structured Medical Records store eGFR/kidney, liver, glycemic status, and fluid caps (no file uploads).</td>
            </tr>
            <tr>
              <td className="p-2.5">Cloud sync across devices (Firestore)</td>
              <td className="p-2.5"><StatusBadge label="Known Issue" tone="limited" /></td>
              <td className="p-2.5">Implemented, but a Dec 29, 2026 iOS PWA diagnostics export recorded <span className="font-mono text-xs">permission-denied</span> write errors even with a verified email. Local saving remains available while sync may show <strong>Sync Blocked</strong>.</td>
            </tr>
            <tr>
              <td className="p-2.5">Sage AI briefings, chat, voice, photos &amp; 15-min auto-save</td>
              <td className="p-2.5"><StatusBadge label="Implemented" tone="ready" /></td>
              <td className="p-2.5">Available when online with saved chat history.</td>
            </tr>
            <tr>
              <td className="p-2.5">3D Maps, Lamy route guidance, Weather &amp; Gear, Friends, Weekly Report CSV/JSON</td>
              <td className="p-2.5"><StatusBadge label="Implemented" tone="ready" /></td>
              <td className="p-2.5">Active using free OpenFreeMap, AWS Terrain, and Open-Meteo services.</td>
            </tr>
            <tr>
              <td className="p-2.5">24/7 background steps inside web browsers / PWA</td>
              <td className="p-2.5"><StatusBadge label="Platform Limit" tone="limited" /></td>
              <td className="p-2.5">Browsers pause motion sensors when the screen locks; requires the native iOS/Android app.</td>
            </tr>
            <tr>
              <td className="p-2.5">App Store &amp; Play Store downloadable releases</td>
              <td className="p-2.5"><StatusBadge label="Ready to Package" tone="limited" /></td>
              <td className="p-2.5">Native Capacitor iOS and Android projects are configured, but not yet verified as published store builds; signing and submission happen via Xcode / Android Studio.</td>
            </tr>
            <tr>
              <td className="p-2.5">Multi-year cloud add-ons &amp; team licensing</td>
              <td className="p-2.5"><StatusBadge label="Upcoming" tone="upcoming" /></td>
              <td className="p-2.5">Shown as optional waitlist / inquiry options inside <strong>Cloud+</strong>. Core features remain free.</td>
            </tr>
            <tr>
              <td className="p-2.5">Direct Fitbit, Garmin, or Oura cloud OAuth connections</td>
              <td className="p-2.5"><StatusBadge label="Not Active" tone="upcoming" /></td>
              <td className="p-2.5">Not connected in the current app version. Use native HealthKit / Health Connect or Apple Health file import instead.</td>
            </tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: 'ch13',
    num: 'Chapter 13',
    title: 'Troubleshooting Common Issues',
    shortTitle: '13. Troubleshooting Common Issues',
    targetTab: 'permissions',
    targetLabel: 'Open Permissions & Sync',
    content: (
      <div className="overflow-x-auto my-2">
        <table className="w-full text-xs sm:text-sm border-collapse">
          <thead>
            <tr className="bg-[#ECEAE0] dark:bg-[#1B2A20] text-[#1F3C2C] dark:text-[#D5E4D6] text-left">
              <th className="p-2.5 font-semibold w-[36%]">Problem</th>
              <th className="p-2.5 font-semibold">Quick Fix</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] text-[#343B35] dark:text-[#E5EBE3]">
            <tr>
              <td className="p-2.5 font-semibold">Steps stay at 0 or ask “tap to resume”</td>
              <td className="p-2.5">On iPhone Safari, tap the resume prompt once after reopening the tab (Apple requires a tap per browser session). For automatic 24/7 counting with the screen locked, use the native iPhone or Android app and allow Motion / Physical Activity permission.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">HealthKit / Health Connect shows no data</td>
              <td className="p-2.5">Open <strong>Permissions &amp; Sync</strong>, tap <strong>Sync Device</strong>, and verify Terra Daily has read access for Steps inside Apple Health (<em>Sharing → Apps</em>) or Android Health Connect.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Cloud sync says offline, Sync Blocked, or verification needed</td>
              <td className="p-2.5">Confirm internet access, check Inbox/Spam/Promotions for the <span className="font-mono text-xs">firebaseapp.com</span> link, click it, then tap <strong>I Verified · Sync Now</strong> (or <strong>Retry Sync</strong>). If <strong>Sync Blocked</strong> persists with a <span className="font-mono text-xs">permission-denied</span> message (observed Dec 29, 2026), open <strong>Settings → Sync Diagnostics</strong> to review or export the error log; your local data stays saved on the device.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Weather or GPS location won’t update</td>
              <td className="p-2.5">Allow Location permission in your browser or phone Settings, or open the <strong>Weather</strong> tab and search for your city manually.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Alarms or reminders make no sound</td>
              <td className="p-2.5">Allow Notifications for Terra Daily, check Focus / Do Not Disturb mode, and keep volume on.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Android 24h Apps list is empty</td>
              <td className="p-2.5">Open <strong>Permissions &amp; Sync → Screen Time &amp; Data</strong>, open Android <em>Usage Access</em> settings, switch <em>Permit usage access</em> ON for Terra Daily, and tap <strong>Sync Device</strong>.</td>
            </tr>
            <tr>
              <td className="p-2.5 font-semibold">Maps look blurry or load slowly</td>
              <td className="p-2.5">Check mobile data or Wi-Fi strength. Free satellite imagery is sharpest up to zoom 14; switch to <strong>Streets</strong> or <strong>3D City</strong> for crisp street-level names.</td>
            </tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: 'ch14',
    num: 'Chapter 14',
    title: 'Frequently Asked Questions',
    shortTitle: '14. Frequently Asked Questions',
    sagePrompt: 'I have a quick question about how Terra Daily works.',
    content: (
      <div className="space-y-3.5 text-sm text-[#343B35] dark:text-[#E5EBE3] leading-relaxed">
        {[
          {
            q: '1. Is Terra Daily free to use?',
            a: <>Yes. Every core wellness, mapping, planning, and sync feature implemented today is free. Optional partner gear picks, team inquiries, and future add-on waitlists live separately under <strong>Cloud+</strong>.</>,
          },
          {
            q: '2. Do I have to make an account to start?',
            a: <>No. You can use Terra Daily locally on your device right away. Registering with email and password and verifying your email is required before cloud sync can run, though note the known <span className="font-mono text-xs">permission-denied</span> sync limitation described in Chapter 11.</>,
          },
          {
            q: '3. Why did my step counter stop when I locked my phone in Chrome or Safari?',
            a: 'Mobile web browsers pause motion sensors when the screen locks to save battery. The installed native iOS and Android apps use your phone’s dedicated hardware step chip to count 24/7.',
          },
          {
            q: '4. Can I import my past Apple Health history?',
            a: <>Yes. Export <em>export.xml</em> from Apple Health on your iPhone, then open <strong>Health → Steps &amp; Sensors → Import Apple Health (.xml/.csv)</strong>.</>,
          },
          {
            q: '5. Does Sage automatically save our conversations?',
            a: <>Yes. Sage saves and closes idle chats after 15 minutes so your screen stays tidy. You can also tap <strong>Save &amp; Close</strong> anytime and revisit conversations under <strong>Saved Chats</strong>.</>,
          },
          {
            q: '6. What is the difference between Sage and Lamy?',
            a: <>Sage is your health, nutrition, planning, and daily wellness companion. Lamy lives inside <strong>3D Maps</strong> and focuses solely on roads, geography, places, and turn-by-turn navigation.</>,
          },
          {
            q: '7. Can I hide the scrolling guide helper?',
            a: <>Yes. Open <strong>Settings → Daily Goals, Affirmation &amp; Theme</strong> and toggle <strong>Show scroll guide</strong> off.</>,
          },
          {
            q: '8. How do I download a copy of my wellness history?',
            a: <>Open the left menu drawer → <strong>Weekly Report</strong>, then tap <strong>Export CSV</strong> or <strong>Export JSON</strong>.</>,
          },
        ].map((item) => (
          <div key={item.q}>
            <div className="font-semibold text-[#1F3C2C] dark:text-[#D5E4D6] mb-0.5">{item.q}</div>
            <div>{item.a}</div>
          </div>
        ))}
      </div>
    ),
  },
];

export function AppGuideView({
  onNavigateTab,
  onAskSageTopic,
}: AppGuideViewProps) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(['ch1', 'ch2', 'ch3']));

  const toggleChapter = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const jumpToChapter = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    window.setTimeout(() => {
      document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const allExpanded = openIds.size === CHAPTERS.length;

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-8">
      {/* Cover Header */}
      <header className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] border-t-4 border-t-[#284B38] bg-[#FAF9F5] dark:bg-[#111E17] px-6 py-8 sm:px-10 sm:py-10 text-center space-y-4">
        <img
          src="/user-guide/images/terra-daily-logo.png"
          alt="Terra Daily official emblem"
          className="w-28 h-28 sm:w-36 sm:h-36 mx-auto object-contain rounded-2xl"
        />
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#9A7B3B] dark:text-[#DBC189]">
          Official User Manual · Edition 1.1
        </div>
        <h1 className="font-[family-name:var(--font-botanical)] text-3xl sm:text-4xl font-semibold tracking-tight text-[#1F3C2C] dark:text-[#F2F0E8]">
          Terra Daily User Guide
        </h1>
        <p className="max-w-xl mx-auto text-sm sm:text-base text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
          A calm, everyday manual for tracking steps, hydration, meals, sleep, plans, weather, live routes, and wellness insights—written for real people, with zero technical jargon.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <a
            href="/user-guide/terra-daily-user-guide.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Open PDF Guide (10 Pages)</span>
          </a>
          <button
            type="button"
            onClick={() =>
              onAskSageTopic(
                'Give me a quick personalized tour of what I can do in Terra Daily right now.'
              )
            }
            className="min-h-[40px] px-4 py-2 rounded-full border border-[#284B38]/30 dark:border-[#78977B]/45 bg-transparent hover:bg-[#284B38]/6 dark:hover:bg-[#78977B]/12 text-[#284B38] dark:text-[#E5EBE3] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <img
              src={SAGE_PORTRAIT_IMAGE.src}
              alt=""
              referrerPolicy="no-referrer"
              className="w-4 h-4 rounded-full object-cover ring-1 ring-[#78977B]/60 shrink-0"
            />
            <span>Ask Sage Instead</span>
          </button>
        </div>
        <div className="pt-4 border-t border-[#DEDCCF] dark:border-[#24352B] flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
          <span><strong>App ID:</strong> <span className="font-mono">app.terradaily.mobile</span></span>
          <span><strong>Platforms:</strong> Web / PWA · iPhone · Android</span>
          <span><strong>Updated:</strong> December 29, 2026</span>
        </div>
      </header>

      {/* Table of Contents */}
      <nav
        aria-label="Guide Table of Contents"
        className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#111E17] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9A7B3B] dark:text-[#DBC189]">
              Table of Contents
            </div>
            <h2 className="font-[family-name:var(--font-botanical)] text-xl font-medium text-[#1F3C2C] dark:text-[#F2F0E8]">
              Inside This Guide
            </h2>
          </div>
          <button
            type="button"
            onClick={() =>
              setOpenIds(allExpanded ? new Set(['ch1']) : new Set(CHAPTERS.map((c) => c.id)))
            }
            className="text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline underline-offset-4"
          >
            {allExpanded ? 'Collapse all chapters' : 'Expand all 14 chapters'}
          </button>
        </div>
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
          {CHAPTERS.map((ch) => (
            <li key={ch.id} className="border-b border-dotted border-[#DEDCCF] dark:border-[#24352B]">
              <button
                type="button"
                onClick={() => jumpToChapter(ch.id)}
                className="w-full py-1.5 text-left text-xs sm:text-sm font-medium text-[#284B38] dark:text-[#B9CEBA] hover:underline underline-offset-2"
              >
                {ch.shortTitle}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {/* Chapters */}
      <div className="space-y-3">
        {CHAPTERS.map((ch) => {
          const isOpen = openIds.has(ch.id);
          return (
            <section
              key={ch.id}
              id={`guide-${ch.id}`}
              className="scroll-mt-20 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#111E17] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleChapter(ch.id)}
                className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#ECEAE0]/45 dark:hover:bg-[#17281F] transition-colors"
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#9A7B3B] dark:text-[#DBC189] whitespace-nowrap">
                    {ch.num}
                  </span>
                  <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium text-[#1F3C2C] dark:text-[#F2F0E8]">
                    {ch.title}
                  </h2>
                </div>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="px-5 pb-5 pt-2 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-3">
                  {ch.content}
                  {ch.helpTopic && (
                    <div className="pt-1">
                      <GuidedSettingsHelp topic={ch.helpTopic} compact />
                    </div>
                  )}
                  {(ch.targetTab || ch.sagePrompt) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DEDCCF]/70 dark:border-[#24352B]">
                      {ch.targetTab && ch.targetLabel ? (
                        <button
                          type="button"
                          onClick={() => onNavigateTab(ch.targetTab!)}
                          className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A68C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>{ch.targetLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span />
                      )}
                      {ch.sagePrompt && (
                        <button
                          type="button"
                          onClick={() => onAskSageTopic(ch.sagePrompt!)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-[#284B38]/30 dark:border-[#78977B]/45 bg-[#F0F4F0] dark:bg-[#14231A] text-[#1F3C2C] dark:text-[#B9CEBA] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#DFEADF] dark:hover:bg-[#1D3225] transition-colors"
                        >
                          <img
                            src={SAGE_PORTRAIT_IMAGE.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 rounded-full object-cover ring-1 ring-[#78977B]/60 shrink-0"
                          />
                          <span>Ask Sage About This</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Closing Banner */}
      <footer className="rounded-2xl bg-[#1F3C2C] text-[#F6F5EF] px-6 py-8 text-center space-y-2 border-t-4 border-t-[#9A7B3B]">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#CFB57E]">
          Live Healthy · Live Better · Live Longer
        </div>
        <h2 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium text-[#F6F5EF]">
          Steady Habits, Calm Progress
        </h2>
        <p className="max-w-lg mx-auto text-sm text-[#DFEADF] leading-relaxed">
          Start small each day: log a glass of water, check your steps, set one clear task alarm, and ask Sage or Lamy whenever you want a second pair of eyes.
        </p>
        <p className="text-xs text-[#A8C2AA] pt-1">
          Terra Daily User Guide · Edition 1.1 · December 29, 2026
        </p>
      </footer>
    </div>
  );
}
