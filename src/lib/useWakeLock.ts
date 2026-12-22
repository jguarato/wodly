import { useEffect } from 'react';
import { isNativeApp, setNativeKeepAwake } from './native';

/**
 * Mantém a tela acesa durante o treino.
 * Nativo: plugin WorkoutNative (FLAG_KEEP_SCREEN_ON / isIdleTimerDisabled).
 * Web: Screen Wake Lock API, re-adquirido ao voltar para a aba.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;
    const native = isNativeApp();

    const acquire = async () => {
      if (cancelled) return;
      if (native) {
        await setNativeKeepAwake(true);
      } else if (typeof navigator !== 'undefined' && navigator.wakeLock && document.visibilityState === 'visible') {
        try {
          const s = await navigator.wakeLock.request('screen');
          if (cancelled) {
            void s.release();
            return;
          }
          sentinel = s;
        } catch {
          // Wake Lock pode ser negado (bateria baixa, política do navegador); o timer continua.
        }
      }
    };

    const release = () => {
      if (sentinel) {
        void sentinel.release().catch(() => undefined);
        sentinel = null;
      }
      if (native) void setNativeKeepAwake(false);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [active]);
}
