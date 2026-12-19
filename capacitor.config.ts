import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.terradaily.mobile',
  appName: 'Terra Daily',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
  },
  plugins: {
    LocalNotifications: {
      iconColor: '#10B981',
      sound: 'default',
    },
  },
};

export default config;
