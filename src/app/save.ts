/*
 * Progress and settings, kept in localStorage on this device only. Storage can be missing or
 * full (private mode, quotas), so every access is guarded and the game works without it.
 */

export type Quality = 'high' | 'low';

export interface Settings {
  sound: boolean;
  vibration: boolean;
  quality: Quality;
  reducedMotion: boolean;
}

export interface Save {
  /** Highest campaign level the player may start (1-based). */
  unlocked: number;
  /** Level the Play button continues with. */
  current: number;
  endlessBest: number;
  seenIntro: boolean;
  settings: Settings;
}

const KEY = 'absolute-war/v1';

function defaults(): Save {
  // Phones and small machines start on low quality; the settings can change it.
  const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4 || matchMedia('(pointer: coarse)').matches;
  return {
    unlocked: 1,
    current: 1,
    endlessBest: 0,
    seenIntro: false,
    settings: {
      sound: true,
      vibration: true,
      quality: lowEnd ? 'low' : 'high',
      reducedMotion: matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    },
  };
}

export function load(): Save {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw) as Partial<Save>;
    return { ...d, ...s, settings: { ...d.settings, ...(s.settings ?? {}) } };
  } catch {
    return d;
  }
}

export function store(s: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Nothing to do: progress just isn't kept.
  }
}
