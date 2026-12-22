import { useEffect, useState } from 'react';

/** Relógio reativo: atualiza `Date.now()` no intervalo pedido. */
export function useNow(intervalMs = 100, active = true): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, active]);
  return now;
}
