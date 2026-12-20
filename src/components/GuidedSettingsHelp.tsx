import { useState } from 'react';
import {
  Bell,
  Bluetooth,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Lock,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { firebaseProjectInfo } from '../lib/firebase';

export type GuidedHelpTopic =
  | 'location'
  | 'motion'
  | 'bluetooth'
  | 'notifications'
  | 'cloud_verify'
  | 'cloud_sync_permission'
  | 'recent_login'
  | 'safari_auth';

interface GuidePlatformSteps {
  label: string;
  steps: string[];
}

interface GuideDefinition {
  title: string;
  summary: string;
  platforms: GuidePlatformSteps[];
}

const GUIDES: Record<GuidedHelpTopic, GuideDefinition> = {
  location: {
    title: 'How to Turn On Location (GPS) Access',
    summary:
      'Terra Daily needs browser/device Location access to compute walking distance, walking speed, and local weather.',
    platforms: [
      {
        label: 'iPhone / iPad (Safari)',
        steps: [
          'Open your iPhone Settings app -> Privacy & Security -> Location Services, and switch Location Services ON.',
          'Scroll down to Safari Websites -> select "While Using the App" and enable "Precise Location".',
          'Return to Safari, tap the "aA" or page settings icon in the address bar -> Website Settings -> Location -> choose "Allow", then tap Retry below.',
        ],
      },
      {
        label: 'Android (Chrome)',
        steps: [
          'Pull down Quick Settings and ensure your phone Location toggle is turned ON.',
          'In Chrome, tap the lock / sliders icon at the left of the address bar -> Permissions -> Location -> Allow.',
          'If still blocked, open Android Settings -> Apps -> Chrome -> Permissions -> Location -> "Allow only while using the app", then reload.',
        ],
      },
      {
        label: 'Desktop (Chrome / Edge / Safari)',
        steps: [
          'Click the sliders / lock icon in the left side of the browser address bar.',
          'Switch Location to "Allow" (or open Site Settings -> Location -> Allow).',
          'On macOS/Windows, ensure System Settings -> Privacy & Security -> Location Services allows your browser, then tap Retry.',
        ],
      },
    ],
  },
  motion: {
    title: 'How to Enable Motion & Pedometer Sensors',
    summary:
      'iOS Safari and mobile browsers ask permission before reading step cadence from your phone accelerometer.',
    platforms: [
      {
        label: 'iPhone / iPad (Safari)',
        steps: [
          'If you tapped "Cancel" on the iOS motion prompt, Safari caches that choice until the tab reloads.',
          'Reload this page once, then tap "Start Pedometer" and choose "Allow" when Safari asks for Motion & Orientation Access.',
          'On iOS 12–13+, check Settings -> Safari -> Privacy & Security -> Motion & Orientation Access if the toggle exists.',
        ],
      },
      {
        label: 'Android / Native App',
        steps: [
          'Open Android Settings -> Apps -> your browser (or Terra Daily) -> Permissions -> Physical Activity -> Allow.',
          'Ensure Battery Saver mode is not suspending background motion sensors while walking.',
        ],
      },
    ],
  },
  bluetooth: {
    title: 'How to Connect a Bluetooth Heart-Rate Strap',
    summary:
      'Web Bluetooth pairs directly with chest straps and watches broadcasting the standard BLE Heart Rate service.',
    platforms: [
      {
        label: 'Android / Windows / macOS Chrome & Edge',
        steps: [
          'Turn Bluetooth ON in your device Settings and wake up your chest strap or wearable.',
          'Ensure the strap is not locked to another fitness app in the background.',
          'Open Terra Daily in Chrome or Edge, tap "Pair HR Strap", pick your device, and confirm Pairing.',
        ],
      },
      {
        label: 'iPhone / iPad Note',
        steps: [
          'Apple Safari does not support Web Bluetooth inside a browser tab.',
          'Use the Terra Daily native iOS app (which uses CoreBluetooth & HealthKit) or record resting/active BPM from your wearable.',
        ],
      },
    ],
  },
  notifications: {
    title: 'How to Enable Lock-Screen & Alarm Notifications',
    summary:
      'Required for your 5-minute pre-goal countdown alerts, hydration reminders, and lock-screen words of affirmation.',
    platforms: [
      {
        label: 'Android / Desktop Chrome or Edge',
        steps: [
          'Tap the lock / sliders icon in the browser address bar -> Permissions -> Notifications -> Allow.',
          'Open OS Settings -> Notifications -> select Chrome/Edge -> allow Banners and "Show on Lock Screen".',
          'Turn OFF Do Not Disturb or add your browser as an allowed app so timed alarms break through.',
        ],
      },
      {
        label: 'iPhone / iPad',
        steps: [
          'In Safari, tap Share -> "Add to Home Screen" first so iOS unlocks Web Push & Lock-Screen notifications.',
          'Open Terra Daily from your Home Screen icon, then grant Notification access in Settings -> Notifications -> Terra Daily -> Lock Screen ON.',
        ],
      },
    ],
  },
  cloud_verify: {
    title: 'Verify Your Email to Unlock Cloud Sync',
    summary:
      'Email/Password accounts must confirm their email link once before cloud storage writes unlock. (Google Sign-In accounts are already verified and never receive a verification email.)',
    platforms: [
      {
        label: 'How to Verify Your Email',
        steps: [
          `Check Inbox, Spam, Junk, and Gmail Promotions for a message from noreply@${firebaseProjectInfo.authDomain || `${firebaseProjectInfo.projectId}.firebaseapp.com`}.`,
          'Open the verification link in your browser until confirmed, then return here and tap "I Verified · Sync Now".',
          'If you tapped "Resend Email" repeatedly within 60 seconds, Firebase pauses sending briefly — wait 1 minute before trying again.',
        ],
      },
      {
        label: 'No Email Arriving? Alternative Fixes',
        steps: [
          'For instant verified Cloud Sync with no email needed, sign out and tap "Continue with Google" — Google accounts are pre-verified automatically.',
          'If you see an "operation-not-allowed" notice, Email/Password must be enabled in Firebase Console -> Authentication -> Sign-in method -> Email/Password.',
          'Ensure your email provider does not block automated verification links from firebaseapp.com.',
        ],
      },
    ],
  },
  cloud_sync_permission: {
    title: 'Refresh Cloud Sync Session',
    summary:
      'Your email is already verified, so no verification email is needed — this sync issue usually means your session token or cloud record needs a quick refresh.',
    platforms: [
      {
        label: 'Quick 3-Step Sync Fix',
        steps: [
          'Tap "Retry Sync" to refresh your authentication token and upload your latest health and planner records.',
          'If your session has been open for a while, tap "Sign Out" and sign straight back in with Google or your email to issue a fresh verified token.',
          'All entries remain safely saved on this device until Cloud Sync confirms "Cloud Synced".',
        ],
      },
    ],
  },
  recent_login: {
    title: 'Refresh Sign-In Before Sensitive Account Changes',
    summary:
      'Changing your login email or deleting your account requires a fresh sign-in within the last few minutes.',
    platforms: [
      {
        label: 'How to Re-Authenticate Safely',
        steps: [
          'Tap "Log Out" in the bottom section of Settings.',
          'Sign straight back in with Google or your email & password.',
          'Return to Settings and immediately complete your email change or account deletion.',
        ],
      },
    ],
  },
  safari_auth: {
    title: 'Fix Safari, Home Screen & Tester Sign-In',
    summary:
      'Safari pop-up blocking, iOS Home Screen storage isolation, or Firebase domain/provider settings can interrupt Google, Apple, or Email sign-in.',
    platforms: [
      {
        label: 'iPhone / iPad Safari & Home Screen App',
        steps: [
          'Home Screen apps and Safari do not share login sessions—sign in separately inside the Home Screen app after adding it.',
          'For Google/Apple inside iPhone Home Screen mode, open Settings -> Safari -> turn OFF "Block Pop-ups", then retry.',
          'If pop-ups are still blocked in Home Screen mode, use Email & Password sign-in directly inside the app (zero pop-ups needed once enabled in Firebase Console).',
        ],
      },
      {
        label: 'For App Testers & Shared Links (Admin Setup)',
        steps: [
          'In Firebase Console -> Authentication -> Settings -> Authorized domains, add your live app hostname (for example your .vercel.app domain, custom domain, or preview URL).',
          'In Firebase Console -> Authentication -> Sign-in method, turn ON Email/Password (and Apple if offering Apple ID).',
          'In Google Cloud Console -> APIs & Services -> OAuth consent screen, Publish the app or list testers under Test users.',
        ],
      },
    ],
  },
};

function topicIcon(topic: GuidedHelpTopic) {
  switch (topic) {
    case 'location':
      return (
        <MapPin
          className="w-4 h-4 text-[#284B38] dark:text-[#91AD94] shrink-0"
          aria-hidden="true"
        />
      );
    case 'motion':
      return (
        <Smartphone
          className="w-4 h-4 text-[#284B38] dark:text-[#91AD94] shrink-0"
          aria-hidden="true"
        />
      );
    case 'bluetooth':
      return (
        <Bluetooth
          className="w-4 h-4 text-[#284B38] dark:text-[#91AD94] shrink-0"
          aria-hidden="true"
        />
      );
    case 'notifications':
      return (
        <Bell
          className="w-4 h-4 text-[#7E622B] dark:text-[#CFB57E] shrink-0"
          aria-hidden="true"
        />
      );
    case 'cloud_verify':
      return (
        <ShieldAlert
          className="w-4 h-4 text-[#7E622B] dark:text-[#CFB57E] shrink-0"
          aria-hidden="true"
        />
      );
    case 'cloud_sync_permission':
      return (
        <RefreshCw
          className="w-4 h-4 text-[#284B38] dark:text-[#91AD94] shrink-0"
          aria-hidden="true"
        />
      );
    case 'recent_login':
      return (
        <Lock
          className="w-4 h-4 text-[#8F3F3F] dark:text-[#E2A9A9] shrink-0"
          aria-hidden="true"
        />
      );
    case 'safari_auth':
      return (
        <Smartphone
          className="w-4 h-4 text-[#7E622B] dark:text-[#CFB57E] shrink-0"
          aria-hidden="true"
        />
      );
  }
}

export function inferHelpTopicFromMessage(
  message: string | null | undefined,
  options?: { isEmailVerified?: boolean }
): GuidedHelpTopic | null {
  if (!message) return null;
  const lower = message.toLowerCase();
  if (
    lower.includes('requires-recent-login') ||
    lower.includes('re-authenticate') ||
    lower.includes('recent sign-in')
  ) {
    return 'recent_login';
  }
  if (
    lower.includes('location') ||
    lower.includes('gps') ||
    lower.includes('geolocation')
  ) {
    return 'location';
  }
  if (lower.includes('motion') || lower.includes('accelerometer')) {
    return 'motion';
  }
  if (lower.includes('bluetooth') || lower.includes('ble')) {
    return 'bluetooth';
  }
  if (
    lower.includes('notification') ||
    lower.includes('lock-screen') ||
    lower.includes('lock screen')
  ) {
    return 'notifications';
  }
  if (
    lower.includes('verify your email') ||
    lower.includes('email is not verified') ||
    lower.includes('email is not marked as verified') ||
    lower.includes('verification link') ||
    lower.includes('too many attempts') ||
    lower.includes('rate-limited')
  ) {
    return 'cloud_verify';
  }
  if (
    lower.includes('pop-up') ||
    lower.includes('popup') ||
    lower.includes('safari') ||
    lower.includes('home screen') ||
    lower.includes('authorized domains') ||
    lower.includes('operation-not-allowed') ||
    lower.includes('sign-in method') ||
    lower.includes('consent screen')
  ) {
    return 'safari_auth';
  }
  if (
    lower.includes('permission') ||
    lower.includes('verification') ||
    lower.includes('cloud sync')
  ) {
    return options?.isEmailVerified ? 'cloud_sync_permission' : 'cloud_verify';
  }
  return null;
}

export function GuidedSettingsHelp({
  topic,
  defaultOpen = false,
  onActionClick,
  actionLabel,
  compact = false,
}: {
  topic: GuidedHelpTopic;
  defaultOpen?: boolean;
  onActionClick?: () => void;
  actionLabel?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const guide = GUIDES[topic];
  const gridColsClass =
    guide.platforms.length === 1
      ? 'grid-cols-1'
      : guide.platforms.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

  return (
    <div
      className={`rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] text-left ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="mt-0.5 shrink-0">{topicIcon(topic)}</span>
          <div className="min-w-0 space-y-0.5">
            <div
              className={`font-[family-name:var(--font-botanical)] font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8] ${
                compact ? 'text-sm' : 'text-[15px]'
              }`}
            >
              {guide.title}
            </div>
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
              {guide.summary}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onActionClick && actionLabel && (
            <button
              type="button"
              onClick={onActionClick}
              className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{actionLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <HelpCircle
              className="w-3.5 h-3.5 text-[#284B38] dark:text-[#91AD94]"
              aria-hidden="true"
            />
            <span>{open ? 'Hide Guide' : 'Show Step-by-Step Guide'}</span>
            {open ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {open && (
        <div
          className={`mt-4 pt-4 border-t border-[#DEDCCF] dark:border-[#24352B] grid ${gridColsClass} gap-4`}
        >
          {guide.platforms.map((platform) => (
            <div key={platform.label} className="space-y-2 min-w-0">
              <div className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-1.5">
                <CheckCircle2
                  className="w-3.5 h-3.5 text-[#284B38] dark:text-[#91AD94] shrink-0"
                  aria-hidden="true"
                />
                <span>{platform.label}</span>
              </div>
              <ol className="space-y-2 text-xs text-[#4A564C] dark:text-[#DDE3DC] list-decimal pl-4 marker:font-mono marker:text-[11px] marker:text-[#525F54] dark:marker:text-[#91AD94]">
                {platform.steps.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
