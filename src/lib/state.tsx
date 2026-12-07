import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { scheduleDaily } from './notifications';
import { loadProfile, storeProfile, type LocalProfile } from './profile';
import { initPurchases, isPremium } from './purchases';
import { ensureUser } from './supabase';

const FREE_KEY = 'free_left_v1';

type AppState = {
  loading: boolean;
  profile: LocalProfile;
  premium: boolean;
  freeLeft: number;
  updateProfile: (patch: Partial<LocalProfile>) => Promise<void>;
  refreshPremium: () => Promise<boolean>;
  setFreeLeft: (n: number) => void;
};

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<LocalProfile>({ onboarded: false, ageOk: false, notifications: false });
  const latest = useRef(profile);
  const [premium, setPremium] = useState(false);
  const [freeLeft, setFree] = useState(1);

  const refreshPremium = useCallback(async () => {
    const p = await isPremium();
    setPremium(p);
    return p;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [p, free] = await Promise.all([loadProfile(), AsyncStorage.getItem(FREE_KEY)]);
        latest.current = p;
        setProfile(p);
        if (free != null) setFree(Number(free));
        await ensureUser().catch(() => {});
        await initPurchases();
        await refreshPremium();
        if (p.notifications) scheduleDaily(p.name);
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshPremium]);

  const updateProfile = useCallback(async (patch: Partial<LocalProfile>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setProfile(next);
    await storeProfile(next);
  }, []);

  const value: AppState = {
    loading,
    profile,
    premium,
    freeLeft,
    updateProfile,
    refreshPremium,
    setFreeLeft: (n) => {
      setFree(n);
      AsyncStorage.setItem(FREE_KEY, String(n)).catch(() => {});
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}
