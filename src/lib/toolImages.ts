import { NavTab } from '../types/telemetry';

export interface ToolImageAsset {
  src: string;
  alt: string;
}

export const SAGE_PORTRAIT_IMAGE: ToolImageAsset = {
  src: '/assets/aistudio/979495e6-ee41-451c-bc5a-985b010ed2bf_decf51b3.JPG',
  alt: 'Sage health companion portrait',
};

export const SAGE_FOREST_CANOPY_IMAGE: ToolImageAsset = {
  src: '/src/assets/images/sage_forest_canopy_1797584898149.jpg',
  alt: 'Sunlit emerald forest clearing with twisting botanical vines and golden wildflowers',
};

export const LAMY_PORTRAIT_IMAGE: ToolImageAsset = {
  src: '/assets/aistudio/lamy_55fc132b.png',
  alt: 'Lamy 3D maps and navigation specialist portrait',
};

export const TOOL_IMAGES: Record<NavTab, ToolImageAsset> = {
  home: {
    src: '/assets/aistudio/terra_daily_new_logo_50c47092.png',
    alt: 'Terra Daily home crest',
  },
  sage: {
    src: SAGE_PORTRAIT_IMAGE.src,
    alt: 'Ask Sage forest sanctuary chat',
  },
  health: {
    src: '/src/assets/images/tool_health_heartrate_1797325964119.jpg',
    alt: 'Heart rate monitor display',
  },
  maps: {
    src: '/src/assets/images/tool_maps_globe_1797325966345.jpg',
    alt: 'Earth globe',
  },
  apps: {
    src: '/src/assets/images/tool_apps_phone_1797325966733.jpg',
    alt: 'Modern smartphone',
  },
  planner: {
    src: '/src/assets/images/tool_planner_diary_1797325965857.jpg',
    alt: 'Open daily planner diary',
  },
  weather: {
    src: '/assets/aistudio/clear_sky_96e7a7dd.png',
    alt: 'Clear sunlit outdoor weather forecast scene',
  },
  friends: {
    src: '/src/assets/images/tool_friends_avatars_1797325966044.jpg',
    alt: 'Friend profile avatars',
  },
  weekly: {
    src: '/src/assets/images/tool_weekly_chart_1797325968034.jpg',
    alt: 'Weekly trend chart',
  },
  permissions: {
    src: '/src/assets/images/apps_calm_balance_1797327858019.jpg',
    alt: 'Device permissions and sensor access',
  },
  sync: {
    src: '/src/assets/images/cloud_device_sync_1796744843691.jpg',
    alt: 'Smartphone, smartwatch, and wireless earbuds',
  },
  settings: {
    src: '/src/assets/images/tool_settings_gear_spanner_1797413677552.jpg',
    alt: 'Gold gear and silver spanner settings icon',
  },
  guide: {
    src: '/assets/aistudio/terra_daily_new_logo_50c47092.png',
    alt: 'Terra Daily guide crest',
  },
};
