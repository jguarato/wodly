import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.wodly.app',
  appName: 'WODly',
  webDir: 'dist',
  backgroundColor: '#0c0d0b',
  android: {
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#0c0d0b',
  },
  plugins: {
    // O aviso de "app de treino" fica por conta do plugin nativo WorkoutNative.
  },
};

export default config;
