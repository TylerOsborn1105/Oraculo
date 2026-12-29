import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { scheduleDaily } from './notifications';
import { loadProfile, storeProfile, type LocalProfile } from './profile';
import { initPurchases, isPremium } from './purchases';
import { noteFeedbackSession } from './feedback';
import { ensureUser } from './supabase';
import { getRitual, reportPwaInstall, type Ritual } from './api';
import { isStandalone, onAppInstalled } from './pwa';
import { capturePremiumParam, clearCompNotice, redeemStoredPremium } from './premiumComp';
import { captureRef } from './track';
import { captureReadingIntent } from './readingIntent';
import { loadGoalFlow } from './goalFlow';
import { captureTransferParam, redeemPendingTransfer } from './webBilling';
import { refreshPush } from './webpush';
import { prefetchVisitorCountry } from './visitorCountry';

const FREE_KEY = 'free_left_v1';
// Remembered between visits so a returning person sees home at once while the real status loads behind it.
const RITUAL_CACHE_KEY = 'ritual_cache_v1';
const PREMIUM_CACHE_KEY = 'premium_cache_v1';
const dayKey = () => new Date().toDateString();

type AppState = {
  loading: boolean;
  profile: LocalProfile;
  premium: boolean;
  freeLeft: number;
  updateProfile: (patch: Partial<LocalProfile>) => Promise<void>;
  refreshPremium: () => Promise<boolean>;
  compNotice: string | null;
  dismissCompNotice: () => void;
  setFreeLeft: (n: number) => void;
  ritual: Ritual | null;
  refreshRitual: () => Promise<Ritual | null>;
  goalPending: boolean;
  setGoalPending: (pending: boolean) => void;
};

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<LocalProfile>({ onboarded: false, ageOk: false, notifications: false });
  const latest = useRef(profile);
  const [premium, setPremium] = useState(false);
  const [compNotice, setCompNotice] = useState<string | null>(null);
  const [freeLeft, setFree] = useState(1);

  const [ritual, setRitual] = useState<Ritual | null>(null);
  const [goalPending, setGoalPending] = useState(false);

  const setFreeLeft = useCallback((n: number) => {
    setFree(n);
    AsyncStorage.setItem(FREE_KEY, String(n)).catch(() => {});
  }, []);

  const refreshRitual = useCallback(async () => {
    const r = await getRitual();
    if (r) {
      setRitual(r);
      AsyncStorage.setItem(RITUAL_CACHE_KEY, JSON.stringify({ day: dayKey(), ritual: r })).catch(() => {});
      setFreeLeft(r.freeLeft);
    }
    return r;
  }, [setFreeLeft]);

  const refreshPremium = useCallback(async () => {
    const p = await isPremium();
    setPremium(p);
    AsyncStorage.setItem(PREMIUM_CACHE_KEY, p ? '1' : '0').catch(() => {});
    return p;
  }, []);

  const dismissCompNotice = useCallback(() => {
    setCompNotice(null);
    clearCompNotice().catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [p, free, goal] = await Promise.all([loadProfile(), AsyncStorage.getItem(FREE_KEY), loadGoalFlow(), capturePremiumParam(), prefetchVisitorCountry()]);
        latest.current = p;
        setProfile(p);
        setGoalPending(goal?.status === 'pending');
        await noteFeedbackSession(p.onboarded);
        if (free != null) setFree(Number(free));
        await captureRef();
        await captureReadingIntent();
        await captureTransferParam();
        // First visit: the welcome screen doesn't need the session. Open it while auth finishes.
        // Returning visitors wait for premium and today's ritual so the paywall gate stays accurate.
        const warm = async () => {
          await ensureUser().catch(() => {});
          const notice = await redeemStoredPremium();
          if (notice) setCompNotice(notice);
          await redeemPendingTransfer().catch(() => false); // arrived via "open in browser" with her code
          if (isStandalone()) await reportPwaInstall().catch(() => null);
          refreshPush().catch(() => {});
          await initPurchases();
          // initPurchases is native-only; refreshPremium is the one billing status read on boot.
          // getWebStatus coalesces any overlapping callers onto that same in-flight request.
          await refreshPremium();
        };
        if (!p.onboarded) {
          setLoading(false);
          void warm();
          return;
        }
        // Returning visitor: if we already know today's ritual, show home now and refresh behind it.
        const [cachedRitual, cachedPremium] = await Promise.all([
          AsyncStorage.getItem(RITUAL_CACHE_KEY).catch(() => null),
          AsyncStorage.getItem(PREMIUM_CACHE_KEY).catch(() => null),
        ]);
        let cached: { day?: string; ritual?: Ritual } | null = null;
        try {
          cached = cachedRitual ? JSON.parse(cachedRitual) : null;
        } catch {
          cached = null;
        }
        if (cached?.ritual && cached.day === dayKey()) {
          setRitual(cached.ritual);
          if (cachedPremium === '1') setPremium(true);
          setLoading(false);
        }
        // Premium status and today's ritual are independent: ask for both at once.
        const [, r] = await Promise.all([warm(), refreshRitual()]);
        if (p.notifications) scheduleDaily(p.name, r?.doneToday ?? false);
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshPremium, refreshRitual]);

  const updateProfile = useCallback(async (patch: Partial<LocalProfile>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setProfile(next);
    await storeProfile(next);
  }, []);

  // Signed in on a fresh install (or another browser): take the saved way of addressing them from their profile.
  useEffect(() => {
    if (ritual?.address && !profile.address) updateProfile({ address: ritual.address, addressAsked: true });
  }, [ritual, profile.address, updateProfile]);

  // Home-screen install (including the Android appinstalled event) unlocks the 2nd free question once.
  useEffect(() => {
    const report = () => {
      reportPwaInstall().then((r) => {
        if (typeof r?.freeLeft === 'number') setFreeLeft(r.freeLeft);
        refreshRitual();
      }).catch(() => {});
    };
    if (isStandalone()) report();
    return onAppInstalled(report);
  }, [refreshRitual, setFreeLeft]);

  const value: AppState = {
    loading,
    profile,
    premium,
    freeLeft,
    updateProfile,
    refreshPremium,
    compNotice,
    dismissCompNotice,
    setFreeLeft,
    ritual,
    refreshRitual,
    goalPending,
    setGoalPending,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}
