import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface WorkoutNativePlugin {
  setKeepAwake(options: { enabled: boolean }): Promise<void>;
  setWorkoutAudio(options: { enabled: boolean }): Promise<void>;
  duckAudio(options: { durationMs: number }): Promise<void>;
  startVolumeButtons(): Promise<{ available: boolean }>;
  stopVolumeButtons(): Promise<void>;
  startProximity(): Promise<{ available: boolean }>;
  stopProximity(): Promise<void>;
  addListener(eventName: 'volumeUp' | 'volumeDown' | 'proximityNear', listenerFunc: (data: unknown) => void): Promise<PluginListenerHandle>;
}

const WorkoutNative = registerPlugin<WorkoutNativePlugin>('WorkoutNative');

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export async function setNativeKeepAwake(enabled: boolean): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await WorkoutNative.setKeepAwake({ enabled });
  } catch {
    // plugin ausente em builds antigos: o fallback é o Wake Lock do WebView
  }
}

export async function setNativeWorkoutAudio(enabled: boolean): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await WorkoutNative.setWorkoutAudio({ enabled });
  } catch {
    // ignora
  }
}

export async function duckNativeAudio(durationMs: number): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await WorkoutNative.duckAudio({ durationMs });
  } catch {
    // ignora
  }
}

/** Vibração/feedback tátil. Usa Haptics no app nativo e Vibration API no navegador (Android). */
export async function haptic(pattern: number | number[] = 20): Promise<void> {
  try {
    if (isNativeApp()) {
      const { Haptics, ImpactStyle, NotificationType } = await import('@capacitor/haptics');
      if (Array.isArray(pattern)) {
        if (pattern.length >= 4) {
          await Haptics.notification({ type: NotificationType.Success });
        } else {
          await Haptics.impact({ style: ImpactStyle.Medium });
        }
      } else if (pattern >= 80) {
        await Haptics.impact({ style: ImpactStyle.Heavy });
      } else if (pattern >= 40) {
        await Haptics.impact({ style: ImpactStyle.Medium });
      } else {
        await Haptics.impact({ style: ImpactStyle.Light });
      }
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // feedback tátil é opcional
  }
}

export interface NativeControlHandlers {
  onVolumeUp?: () => void;
  onProximity?: () => void;
}

export interface NativeControlSession {
  volumeAvailable: boolean;
  proximityAvailable: boolean;
  stop: () => Promise<void>;
}

/**
 * Liga os controles alternativos nativos (botões de volume e sensor de proximidade).
 * No navegador retorna indisponível — a UI oferece teclado e voz como alternativas.
 */
export async function startNativeControls(handlers: NativeControlHandlers): Promise<NativeControlSession> {
  if (!isNativeApp()) {
    return { volumeAvailable: false, proximityAvailable: false, stop: async () => undefined };
  }
  const handles: PluginListenerHandle[] = [];
  let volumeAvailable = false;
  let proximityAvailable = false;
  try {
    const handle = await WorkoutNative.addListener('volumeUp', () => handlers.onVolumeUp?.());
    handles.push(handle);
    const res = await WorkoutNative.startVolumeButtons();
    volumeAvailable = !!res.available;
  } catch {
    volumeAvailable = false;
  }
  try {
    const handle = await WorkoutNative.addListener('proximityNear', () => handlers.onProximity?.());
    handles.push(handle);
    const res = await WorkoutNative.startProximity();
    proximityAvailable = !!res.available;
  } catch {
    proximityAvailable = false;
  }
  return {
    volumeAvailable,
    proximityAvailable,
    stop: async () => {
      try {
        if (volumeAvailable) await WorkoutNative.stopVolumeButtons();
      } catch {
        /* ignora */
      }
      try {
        if (proximityAvailable) await WorkoutNative.stopProximity();
      } catch {
        /* ignora */
      }
      for (const h of handles) {
        try {
          await h.remove();
        } catch {
          /* ignora */
        }
      }
    },
  };
}

export { WorkoutNative };
