import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { initPurchases, isPremium } from './purchases';
import { ensureUser } from './supabase';

const AGE_KEY = 'age_ok_v1';
const FREE_KEY = 'free_left_v1';

type AppState = {
  loading: boolean;
  ageOk: boolean;
  premium: boolean;
  freeLeft: number;
  confirmAge: () => Promise<void>;
  refreshPremium: () => Promise<boolean>;
  setFreeLeft: (n: number) => void;
};

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [ageOk, setAgeOk] = useState(false);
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
        const [age, free] = await Promise.all([AsyncStorage.getItem(AGE_KEY), AsyncStorage.getItem(FREE_KEY)]);
        setAgeOk(age === '1');
        if (free != null) setFree(Number(free));
        await ensureUser().catch(() => {});
        await initPurchases();
        await refreshPremium();
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshPremium]);

  const value: AppState = {
    loading,
    ageOk,
    premium,
    freeLeft,
    confirmAge: async () => {
      await AsyncStorage.setItem(AGE_KEY, '1');
      setAgeOk(true);
    },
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
