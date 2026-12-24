import { useCallback, useState } from 'react';

const KEY = 'bosphorus-pulse.sentinel.trust';
const MIN = 0.2;
const MAX = 3;

export type Trust = Record<string, number>;

/** A false alarm makes the detector calmer for that series; a confirmed one, more alert. */
export function applyFeedback(trust: Trust, series: string, real: boolean): Trust {
  const next = (trust[series] ?? 1) * (real ? 1.15 : 0.7);
  return { ...trust, [series]: Math.min(MAX, Math.max(MIN, next)) };
}

export function readTrust(storage: Pick<Storage, 'getItem'>): Trust {
  try {
    const data = JSON.parse(storage.getItem(KEY) ?? '{}');
    return Object.fromEntries(
      Object.entries(data ?? {}).filter(([, v]) => typeof v === 'number' && v >= MIN && v <= MAX)
    ) as Trust;
  } catch {
    return {};
  }
}

/** Feedback is kept in this browser only. */
export function useFeedback() {
  const [trust, setTrust] = useState<Trust>(() => readTrust(window.localStorage));
  const save = useCallback((next: Trust) => {
    setTrust(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private windows can refuse storage; the feedback then lasts until reload.
    }
  }, []);
  return { trust, save };
}
