import { type ReactNode, useEffect, useState } from 'react';
import { CloudCog } from 'lucide-react';

export type AppLogoSize = 'xs' | 'sm' | 'md' | 'lg';

interface AppLogoProps {
  appId?: string;
  name: string;
  packageName?: string;
  accentColor?: string;
  size?: AppLogoSize;
}

const SIZE_CLASSES: Record<AppLogoSize, string> = {
  xs: 'w-5 h-5 rounded-md text-[10px]',
  sm: 'w-6 h-6 rounded-lg text-[10px]',
  md: 'w-10 h-10 rounded-xl text-sm',
  lg: 'w-12 h-12 rounded-2xl text-base',
};

const KNOWN_DOMAIN_MAP: Record<string, string> = {
  uber: 'uber.com',
  ubercab: 'uber.com',
  lyft: 'lyft.com',
  airbnb: 'airbnb.com',
  dropbox: 'dropbox.com',
  zoom: 'zoom.us',
  linkedin: 'linkedin.com',
  pinterest: 'pinterest.com',
  threads: 'threads.net',
  messenger: 'messenger.com',
  chatgpt: 'chatgpt.com',
  openai: 'openai.com',
  claude: 'claude.ai',
  applemusic: 'music.apple.com',
  safari: 'apple.com',
  firefox: 'mozilla.org',
  amazon: 'amazon.com',
  kindle: 'amazon.com',
  fitbit: 'fitbit.com',
  garmin: 'garmin.com',
  myfitnesspal: 'myfitnesspal.com',
  headspace: 'headspace.com',
  calm: 'calm.com',
  nike: 'nike.com',
  nikerunclub: 'nike.com',
  microsoftteams: 'teams.microsoft.com',
  teams: 'teams.microsoft.com',
  outlook: 'outlook.live.com',
  onedrive: 'onedrive.live.com',
  googledrive: 'drive.google.com',
  drive: 'drive.google.com',
  canva: 'canva.com',
  figma: 'figma.com',
  github: 'github.com',
  paypal: 'paypal.com',
  venmo: 'venmo.com',
  cashapp: 'cash.app',
  revolut: 'revolut.com',
  monzo: 'monzo.com',
  wise: 'wise.com',
  robinhood: 'robinhood.com',
  coinbase: 'coinbase.com',
  roblox: 'roblox.com',
  minecraft: 'minecraft.net',
  clashroyale: 'supercell.com',
  clashofclans: 'supercell.com',
  pokemongo: 'pokemongolive.com',
  audible: 'audible.com',
  hulu: 'hulu.com',
  disneyplus: 'disneyplus.com',
  primevideo: 'primevideo.com',
};

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function resolveBuiltInBrand(appId?: string, name?: string, packageName?: string): string | null {
  const keys = [appId, name, packageName]
    .filter(Boolean)
    .map((v) => normalizeKey(v!));

  for (const k of keys) {
    if (k === 'youtube' || k.includes('youtube')) return 'youtube';
    if (k === 'instagram' || k.includes('instagram')) return 'instagram';
    if (k === 'whatsapp' || k.includes('whatsapp')) return 'whatsapp';
    if (k === 'spotify' || k.includes('spotify')) return 'spotify';
    if (k === 'chrome' || k === 'googlechrome' || k.includes('androidchrome')) return 'chrome';
    if (k === 'googlemaps' || k === 'maps' || k.includes('appsmaps')) return 'google_maps';
    if (k === 'slack' || k === 'comslack') return 'slack';
    if (k === 'strava' || k.includes('comstrava')) return 'strava';
    if (k === 'tiktok' || k.includes('tiktok') || k.includes('musically')) return 'tiktok';
    if (k === 'notion' || k === 'notionid') return 'notion';
    if (k === 'gmail' || k.includes('androidgm')) return 'gmail';
    if (k === 'brawlstars' || k.includes('brawlstars')) return 'brawl_stars';
    if (k === 'xsocial' || k === 'x' || k === 'twitter' || k.includes('twitter')) return 'x_social';
    if (k === 'systemsync' || k === 'systemcloudsync' || k.includes('androidproviders')) {
      return 'system_sync';
    }
    if (k === 'netflix' || k.includes('netflix')) return 'netflix';
    if (k === 'facebook' || k.includes('katana') || k.includes('facebook')) return 'facebook';
    if (k === 'telegram' || k.includes('telegram')) return 'telegram';
    if (k === 'discord' || k.includes('discord')) return 'discord';
    if (k === 'snapchat' || k.includes('snapchat')) return 'snapchat';
    if (k === 'reddit' || k.includes('reddit')) return 'reddit';
    if (k === 'twitch' || k.includes('twitch')) return 'twitch';
    if (k === 'duolingo' || k.includes('duolingo')) return 'duolingo';
  }
  return null;
}

function guessDomain(name: string, packageName?: string): string | null {
  const normName = normalizeKey(name);
  if (KNOWN_DOMAIN_MAP[normName]) return KNOWN_DOMAIN_MAP[normName];

  if (packageName && packageName.includes('.')) {
    const parts = packageName
      .toLowerCase()
      .split('.')
      .filter((p) => p && !['com', 'org', 'net', 'io', 'app', 'android', 'google', 'mobile', 'client'].includes(p));
    for (const part of parts) {
      const normPart = normalizeKey(part);
      if (KNOWN_DOMAIN_MAP[normPart]) return KNOWN_DOMAIN_MAP[normPart];
    }
    if (parts.length > 0) {
      const candidate = parts[0].replace(/[^a-z0-9-]/g, '');
      if (candidate.length >= 3) return `${candidate}.com`;
    }
  }

  if (normName.length >= 3 && !normName.startsWith('app')) {
    return `${normName}.com`;
  }
  return null;
}

function renderBuiltInSvg(brand: string): ReactNode {
  switch (brand) {
    case 'youtube':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FF0000" />
          <path
            d="M31.6 14.3a3.2 3.2 0 0 0-2.25-2.26C27.36 11.5 20 11.5 20 11.5s-7.36 0-9.35.54A3.2 3.2 0 0 0 8.4 14.3C7.86 16.3 7.86 20 7.86 20s0 3.7.54 5.7a3.2 3.2 0 0 0 2.25 2.26c1.99.54 9.35.54 9.35.54s7.36 0 9.35-.54a3.2 3.2 0 0 0 2.25-2.26c.54-2 .54-5.7.54-5.7s0-3.7-.54-5.7Z"
            fill="#FFFFFF"
          />
          <polygon points="17.5,16.4 24.1,20 17.5,23.6" fill="#FF0000" />
        </svg>
      );

    case 'instagram':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="td-ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FED373" />
              <stop offset="28%" stopColor="#F15245" />
              <stop offset="62%" stopColor="#D92E7F" />
              <stop offset="100%" stopColor="#515BD4" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill="url(#td-ig-grad)" />
          <rect
            x="10.2"
            y="10.2"
            width="19.6"
            height="19.6"
            rx="5.6"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
          />
          <circle
            cx="20"
            cy="20"
            r="4.7"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
          />
          <circle cx="25.7" cy="14.3" r="1.4" fill="#FFFFFF" />
        </svg>
      );

    case 'whatsapp':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#25D366" />
          <path
            d="M20 8.5a11.3 11.3 0 0 0-9.75 17.02L8.8 31.2l5.84-1.53A11.3 11.3 0 1 0 20 8.5Zm0 20.6a9.24 9.24 0 0 1-4.7-1.29l-.34-.2-3.47.91.93-3.38-.22-.35A9.25 9.25 0 1 1 20 29.1Z"
            fill="#FFFFFF"
          />
          <path
            d="M25.05 22.2c-.28-.14-1.64-.81-1.9-.9-.25-.1-.44-.14-.62.14-.19.28-.72.9-.88 1.09-.16.18-.33.2-.6.07a7.65 7.65 0 0 1-2.25-1.39 8.43 8.43 0 0 1-1.55-1.93c-.16-.28-.02-.43.12-.57.12-.12.28-.32.42-.49.14-.16.18-.28.28-.46.09-.19.04-.35-.02-.49-.07-.14-.63-1.5-.86-2.06-.22-.54-.45-.47-.62-.48h-.53c-.19 0-.49.07-.74.35-.26.28-.98.95-.98 2.32 0 1.36 1 2.68 1.14 2.86.14.19 1.96 3 4.75 4.2.66.29 1.18.46 1.58.59.67.21 1.27.18 1.75.11.53-.08 1.64-.67 1.87-1.32.23-.65.23-1.2.16-1.32-.07-.12-.25-.19-.53-.32Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'spotify':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#121212" />
          <circle cx="20" cy="20" r="13" fill="#1DB954" />
          <path
            d="M13.2 16.4c4.3-1.28 10.1-1.05 14 .74"
            fill="none"
            stroke="#121212"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path
            d="M14.3 20.1c3.55-1.02 8.2-.82 11.45.65"
            fill="none"
            stroke="#121212"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M15.4 23.6c2.78-.75 6.45-.58 9.05.55"
            fill="none"
            stroke="#121212"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'chrome':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FFFFFF" />
          <circle cx="20" cy="20" r="13" fill="#34A853" />
          <path d="M9.1 13.1A13 13 0 0 1 31.3 13.5H20Z" fill="#EA4335" />
          <path d="M20 13.5h11.3A13 13 0 0 1 20 33l-4.5-6.5Z" fill="#FBBC05" />
          <path d="M9.1 13.1 15.5 26.5 20 33A13 13 0 0 1 9.1 13.1Z" fill="#34A853" />
          <circle cx="20" cy="20" r="6.3" fill="#FFFFFF" />
          <circle cx="20" cy="20" r="4.8" fill="#4285F4" />
        </svg>
      );

    case 'google_maps':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#F8FAFC" />
          <path
            d="M20 7.5c-5.4 0-9.7 4.3-9.7 9.7 0 2.3.8 4.4 2.1 6.1L20 33l7.6-9.7c1.3-1.7 2.1-3.8 2.1-6.1 0-5.4-4.3-9.7-9.7-9.7Z"
            fill="#4285F4"
          />
          <path d="M20 7.5c-3.1 0-5.9 1.5-7.7 3.8l5 4.2 5.4-6.9A9.7 9.7 0 0 0 20 7.5Z" fill="#EA4335" />
          <path d="M12.3 11.3a9.6 9.6 0 0 0-2 5.9c0 2.3.8 4.4 2.1 6.1l4.9-7.8-5-4.2Z" fill="#FBBC05" />
          <path d="M20 33l7.6-9.7c1.3-1.7 2.1-3.8 2.1-6.1 0-1.6-.4-3.1-1-4.4L20 24.4V33Z" fill="#34A853" />
          <circle cx="20" cy="17.1" r="3.7" fill="#FFFFFF" />
        </svg>
      );

    case 'slack':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FFFFFF" />
          {/* Cyan */}
          <rect x="8.5" y="16" width="8.5" height="3.2" rx="1.6" fill="#36C5F0" />
          <path d="M15.4 10.6a1.6 1.6 0 1 1 1.6 1.6h-1.6v-1.6Z" fill="#36C5F0" />
          {/* Green */}
          <rect x="20.8" y="8.5" width="3.2" height="8.5" rx="1.6" fill="#2EB67D" />
          <path d="M29.4 15.4a1.6 1.6 0 1 1-1.6 1.6v-1.6h1.6Z" fill="#2EB67D" />
          {/* Yellow */}
          <rect x="23" y="20.8" width="8.5" height="3.2" rx="1.6" fill="#ECB22E" />
          <path d="M24.6 29.4a1.6 1.6 0 1 1-1.6-1.6h1.6v1.6Z" fill="#ECB22E" />
          {/* Pink/Red */}
          <rect x="16" y="23" width="3.2" height="8.5" rx="1.6" fill="#E01E5A" />
          <path d="M10.6 24.6a1.6 1.6 0 1 1 1.6-1.6v1.6h-1.6Z" fill="#E01E5A" />
        </svg>
      );

    case 'strava':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FC4C02" />
          <polygon points="18.2,8.5 10.6,23.2 15.1,23.2 18.2,17.2 21.3,23.2 25.8,23.2" fill="#FFFFFF" />
          <polygon points="24.2,23.2 22.1,27.3 20,23.2 16.8,23.2 22.1,33.2 27.4,23.2" fill="#FFD3BF" />
        </svg>
      );

    case 'tiktok':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#09090B" />
          <path
            d="M23 9.5v13.2a4.3 4.3 0 1 1-3.4-4.2v3a1.5 1.5 0 1 0 1 1.4V9.5h2.4c.4 2.5 2.3 4.4 4.8 4.7v2.7a7.3 7.3 0 0 1-4.8-1.8Z"
            fill="#25F4EE"
            transform="translate(-1.1,-0.9)"
          />
          <path
            d="M23 9.5v13.2a4.3 4.3 0 1 1-3.4-4.2v3a1.5 1.5 0 1 0 1 1.4V9.5h2.4c.4 2.5 2.3 4.4 4.8 4.7v2.7a7.3 7.3 0 0 1-4.8-1.8Z"
            fill="#FE2C55"
            transform="translate(1.1,0.9)"
          />
          <path
            d="M23 9.5v13.2a4.3 4.3 0 1 1-3.4-4.2v3a1.5 1.5 0 1 0 1 1.4V9.5h2.4c.4 2.5 2.3 4.4 4.8 4.7v2.7a7.3 7.3 0 0 1-4.8-1.8Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'notion':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FFFFFF" />
          <path
            d="M11.2 11.4 25.5 10l4.1 2.7v16.1l-15.2 1.1-3.2-2.6V11.4Z"
            fill="#FFFFFF"
            stroke="#0D1F15"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M11.2 11.4 14.4 13.7l15.2-1" fill="none" stroke="#0D1F15" strokeWidth="1.6" />
          <path d="M17.2 26.8v-9.6h2.2l4.8 6.8v-6.8h2v9.6h-2l-5-7v7h-2Z" fill="#0D1F15" />
        </svg>
      );

    case 'gmail':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FFFFFF" />
          <path d="M8.5 14.5v13.8c0 .9.7 1.7 1.7 1.7h3.3V18.7L8.5 14.5Z" fill="#4285F4" />
          <path d="M31.5 14.5v13.8c0 .9-.7 1.7-1.7 1.7h-3.3V18.7l5-4.2Z" fill="#34A853" />
          <path d="M26.5 18.7V11l-6.5 5-6.5-5v7.7l6.5 5 6.5-5Z" fill="#EA4335" />
          <path
            d="M31.5 11.8c0-1-.9-1.8-1.9-1.8-.5 0-1 .2-1.4.5l-1.7 1.3v6.9l5-4.2v-2.7Z"
            fill="#FBBC05"
          />
          <path
            d="M8.5 11.8c0-1 .9-1.8 1.9-1.8.5 0 1 .2 1.4.5l1.7 1.3v6.9l-5-4.2v-2.7Z"
            fill="#C5221F"
          />
        </svg>
      );

    case 'brawl_stars':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FFC800" />
          <path
            d="M20 8.5c-5.8 0-10 4-10 9.4 0 3.2 1.5 5.9 3.9 7.4V29c0 1.4 1.1 2.5 2.5 2.5h7.2c1.4 0 2.5-1.1 2.5-2.5v-3.7c2.4-1.5 3.9-4.2 3.9-7.4 0-5.4-4.2-9.4-10-9.4Z"
            fill="#18181B"
          />
          <circle cx="15.8" cy="18.2" r="2.7" fill="#FFC800" />
          <circle cx="24.2" cy="18.2" r="2.7" fill="#FFC800" />
          <polygon points="20,21 21.8,24.2 18.2,24.2" fill="#FFC800" />
          <path d="M16 28.4h8" stroke="#FFC800" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case 'x_social':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#09090B" />
          <path
            d="M22.2 18.4 30 9.5h-1.9l-6.8 7.7-5.4-7.7H9.6l8.2 11.7-8.2 9.3h1.9l7.1-8.1 5.7 8.1h6.3l-8.4-12.1Zm-2.6 2.9-.8-1.2-6.6-9.2h2.8l5.3 7.4.8 1.2 6.9 9.7h-2.8l-5.6-7.9Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'netflix':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#141414" />
          <rect x="12" y="8.5" width="4.4" height="23" fill="#B20710" />
          <rect x="23.6" y="8.5" width="4.4" height="23" fill="#B20710" />
          <polygon points="12,8.5 16.4,8.5 28,31.5 23.6,31.5" fill="#E50914" />
        </svg>
      );

    case 'facebook':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#1877F2" />
          <path
            d="M25.8 25.5 26.7 20h-5.2v-3.6c0-1.5.7-3 3.1-3H27V8.7s-2.2-.4-4.3-.4c-4.4 0-7.2 2.7-7.2 7.5V20h-4.8v5.5h4.8V39h6V25.5h4.3Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'telegram':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#26A5E4" />
          <path
            d="M30 11.4 9.7 19.2c-1.4.6-1.4 1.4-.2 1.7l5.2 1.6 12-7.6c.6-.4 1.1-.2.7.2l-9.7 8.8-.4 5.3c.6 0 .8-.3 1.1-.6l2.6-2.5 5.4 4c1 .5 1.7.3 2-.9l3.5-16.4c.4-1.5-.6-2.1-1.9-1.4Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'discord':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#5865F2" />
          <path
            d="M28.3 13.4a17 17 0 0 0-4.2-1.3l-.5 1a15.8 15.8 0 0 0-7.2 0l-.5-1a17 17 0 0 0-4.2 1.3c-2.7 4-3.4 7.9-3 11.7a17.3 17.3 0 0 0 5.2 2.6l1.1-1.8a11 11 0 0 1-1.8-.9l.4-.3a12.3 12.3 0 0 0 12.8 0l.4.3c-.6.3-1.2.6-1.8.9l1.1 1.8a17.3 17.3 0 0 0 5.2-2.6c.5-4.4-.8-8.2-3-11.7ZM16.3 22.8c-1 0-1.9-.9-1.9-2.1s.8-2.1 1.9-2.1 1.9.9 1.9 2.1-.8 2.1-1.9 2.1Zm7.4 0c-1 0-1.9-.9-1.9-2.1s.8-2.1 1.9-2.1 1.9.9 1.9 2.1-.8 2.1-1.9 2.1Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'snapchat':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FFFC00" />
          <path
            d="M20 9.8c-3.7 0-6.2 2.5-6.2 6.1v2.7c-.6.2-1.5 0-2 .6-.3.4 0 1 .7 1.3 1 .4 1.3.8 1 1.6-.7 1.8-2.5 3-4.2 3.4-.5.1-.7.6-.4 1 .7.8 2.3 1.2 3.3 1.5.4.1.6.9.9 1.3.4.5 1.1.2 2.2.2 1.1 0 2.3 1.3 4.7 1.3s3.6-1.3 4.7-1.3c1.1 0 1.8.3 2.2-.2.3-.4.5-1.2.9-1.3 1-.3 2.6-.7 3.3-1.5.3-.4.1-.9-.4-1-1.7-.4-3.5-1.6-4.2-3.4-.3-.8 0-1.2 1-1.6.7-.3 1-.9.7-1.3-.5-.6-1.4-.4-2-.6v-2.7c0-3.6-2.5-6.1-6.2-6.1Z"
            fill="#FFFFFF"
            stroke="#0D1F15"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'reddit':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FF4500" />
          <circle cx="20" cy="22.5" r="8.8" fill="#FFFFFF" />
          <circle cx="11.5" cy="19.5" r="2.2" fill="#FFFFFF" />
          <circle cx="28.5" cy="19.5" r="2.2" fill="#FFFFFF" />
          <path d="M20 13.7 21.8 9l4.2 1" fill="none" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="26.5" cy="10.1" r="1.8" fill="#FFFFFF" />
          <circle cx="16.8" cy="21.5" r="1.4" fill="#FF4500" />
          <circle cx="23.2" cy="21.5" r="1.4" fill="#FF4500" />
          <path d="M16.8 25.5c1.8 1.2 4.6 1.2 6.4 0" fill="none" stroke="#FF4500" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );

    case 'twitch':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#9146FF" />
          <path d="M10.5 9.5 9 13.4V28h5.5v3.5h3.2l3.4-3.5h4.6l6.3-6.3V9.5H10.5Z" fill="#FFFFFF" />
          <rect x="23" y="14.5" width="2.4" height="6.2" fill="#9146FF" />
          <rect x="17" y="14.5" width="2.4" height="6.2" fill="#9146FF" />
        </svg>
      );

    case 'duolingo':
      return (
        <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#58CC02" />
          <circle cx="14.8" cy="19.5" r="4.8" fill="#FFFFFF" />
          <circle cx="25.2" cy="19.5" r="4.8" fill="#FFFFFF" />
          <circle cx="15.4" cy="19.5" r="2.2" fill="#1E293B" />
          <circle cx="24.6" cy="19.5" r="2.2" fill="#1E293B" />
          <polygon points="17.8,24.5 22.2,24.5 20,28.5" fill="#F59E0B" />
        </svg>
      );

    case 'system_sync':
      return (
        <div className="w-full h-full bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center text-emerald-400">
          <CloudCog className="w-[58%] h-[58%]" />
        </div>
      );

    default:
      return null;
  }
}

export function AppLogo({
  appId,
  name,
  packageName,
  accentColor = '#38BDF8',
  size = 'md',
}: AppLogoProps) {
  const brand = resolveBuiltInBrand(appId, name, packageName);
  const domain = !brand ? guessDomain(name, packageName) : null;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [appId, name, packageName]);

  const sizeClass = SIZE_CLASSES[size];

  if (brand) {
    return (
      <div
        className={`${sizeClass} overflow-hidden shrink-0 shadow-xs ring-1 ring-black/10 dark:ring-white/10`}
        title={name}
      >
        {renderBuiltInSvg(brand)}
      </div>
    );
  }

  if (domain && !imgFailed) {
    const faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(
      domain
    )}&sz=128`;
    return (
      <div
        className={`${sizeClass} overflow-hidden shrink-0 bg-white dark:bg-slate-800 flex items-center justify-center shadow-xs ring-1 ring-black/10 dark:ring-white/10`}
        title={name}
      >
        <img
          src={faviconUrl}
          alt={`${name} logo`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={(e) => {
            // Google S2 returns a 16x16 generic globe when no real favicon exists.
            if (e.currentTarget.naturalWidth <= 16) {
              setImgFailed(true);
            }
          }}
          onError={() => setImgFailed(true)}
          className="w-[74%] h-[74%] object-contain"
        />
      </div>
    );
  }

  return (
    <div
      style={{ backgroundColor: `${accentColor}20`, color: accentColor }}
      className={`${sizeClass} flex items-center justify-center font-display font-bold shrink-0 ring-1 ring-black/5 dark:ring-white/10`}
      title={name}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}
