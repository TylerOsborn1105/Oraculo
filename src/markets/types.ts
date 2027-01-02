import type { DeckId } from '@/decks';

/**
 * Everything that changes between countries lives in a Market pack.
 * To launch a new country: copy src/markets/pt-BR, translate it, register it in
 * src/markets/index.ts, and add the matching server entry in
 * supabase/functions/_shared/markets.ts. No screen code changes.
 */
export type MarketId = 'pt-BR' | 'es-MX';
export type Focus = 'love' | 'work' | 'family' | 'self';
export type Relationship = 'single' | 'dating' | 'committed' | 'complicated';
export type PartOfDay = 'morning' | 'afternoon' | 'night';
/** Answers from the post-onboarding goal flow. Independent of the earlier onboarding focus. */
export type GoalTopic = 'love' | 'work' | 'self' | 'decision' | 'family';
export type GoalFrequency = 'daily' | 'few' | 'doubt';
export type GoalDeck = 'tarot' | 'cigano' | 'both';

export type Special = {
  id: string;
  /** Google Play in-app product id (consumable). Same id across markets. */
  productId: string;
  deck: DeckId;
  cards: number;
  /** Card shown as the thumbnail for this reading. */
  cardKey: string;
  title: string;
  blurb: string;
};

export type Market = {
  id: MarketId;
  /** BCP-47 tag used for date formatting. */
  locale: string;
  /** Post-reading goal and commitment screens. Brazil is on; Mexico stays off until asked. */
  goalFlowEnabled: boolean;
  persona: { name: string; title: string };
  deckNames: Record<string, string>;
  /** The 3-card question spread's labels (mirror of the server pack; used to rebuild a recovered reading). */
  askPositions: Record<DeckId, string[]>;
  deckLabels: Record<DeckId, string>;
  specials: Special[];
  links: { site: string; privacy: string; terms: string; storeUrl: string };
  /** Daily notification lines, in the persona's voice. `{name}` is replaced with the user's name. */
  /**
   * Seasonal banners on home. Either fixed dates (from/to as MM-DD, inclusive, may wrap the year end) or a
   * moving holiday (rule). Each opens a special reading, or the question screen with `question` filled in.
   */
  seasons: {
    id: string;
    from?: string;
    to?: string;
    rule?: 'carnaval' | 'maes';
    specialId?: string;
    question?: string;
    /** Card shown on the banner when it opens a question rather than a special reading. */
    cardKey?: string;
    kicker: string;
    title: string;
    body: string;
  }[];
  notifications: string[];
  /** 8pm "rescue" pings, only on days the card wasn't opened. */
  eveningNotifications: string[];
  strings: {
    onboarding: {
      welcomeTitle: string;
      welcomeBody: string;
      start: string;
      ageTitle: string;
      ageBody: string;
      ageYes: string;
      ageNo: string;
      ageDenied: string;
      nameTitle: string;
      namePlaceholder: string;
      birthTitle: string;
      birthHint: string;
      birthPlaceholder: string;
      birthInvalid: string;
      focusTitle: string;
      focus: Record<Focus, string>;
      relTitle: string;
      rel: Record<Relationship, string>;
      questionTitle: (name: string) => string;
      questionHint: string;
      suggestions: Record<Focus, string[]>;
      addressTitle: string;
      addressHint: string;
      notifTitle: string;
      notifBody: string;
      notifYes: string;
      notifNo: string;
      shuffling: string[];
      next: string;
      afterReading: string;
      /** Pull the free daily card before the paywall, so home opens with progress already made. */
      dailyTitle: string;
      dailyBody: string;
      dailyEarned: string;
      dailyError: string;
      dailySkip: string;
      dailyBridge: string;
    };
    goalFlow: {
      skip: string;
      topicTitle: string;
      topic: Record<GoalTopic, string>;
      frequencyTitle: string;
      frequency: Record<GoalFrequency, string>;
      deckTitle: string;
      deck: Record<GoalDeck, string>;
      commitTitle: string;
      commitTitleDoubt: string;
      commitBody: string;
      commitFine: string;
      commitYes: string;
      paywallTitle: (name: string, topic: GoalTopic) => string;
      paywallSubtitle: (deck: GoalDeck, frequency: GoalFrequency) => string;
      paywallBullets: (topic: GoalTopic, invitedBonus: boolean) => string[];
      paywallClose: string;
    };
    home: {
      greeting: (part: PartOfDay, name?: string) => string;
      streak: (days: number) => string;
      /** Small earned mark after the first daily card. Same words in onboarding and on home. */
      firstBadge: string;
      dailyKicker: string;
      dailyCta: string;
      dailyLoading: string;
      dailyRevealHint: string;
      askKicker: string;
      askTitle: string;
      askBody: string;
      askCta: string;
      specialsKicker: string;
      premiumCta: string;
      /** Soft card after the daily card is flipped, at most once every 3 days. */
      premiumNudge: string;
      premiumNudgeCta: string;
      premiumNudgeLater: string;
      /** Warm home card while a free or bonus question is still unused. */
      bonusKicker: string;
      bonusTitle: string;
      bonusBody: (n: number) => string;
      bonusCta: string;
      /** Day-1 lock for the second free question, or the Day-2 / install unlock. */
      secondKicker: string;
      secondLockedTitle: string;
      secondLockedBody: string;
      secondReadyTitle: string;
      secondReadyBody: string;
      secondCta: string;
      secondPix: (price: string) => string;
      comebackKicker: string;
      comebackDay2Title: string;
      comebackDay2Body: string;
      comebackYearTitle: string;
      comebackYearBody: string;
      comebackQuestionTitle: string;
      comebackQuestionBody: string;
      comebackCardTitle: string;
      comebackCardBody: string;
      comebackLater: string;
    };
    feedback: {
      kicker: string;
      title: string;
      body: string;
      liked: string;
      confusing: string;
      /** What would bring them back, or make them choose Premium. */
      comeBack: string;
      placeholder: string;
      rating: string;
      emailLabel: string;
      emailPlaceholder: string;
      /** Shown beside the optional email. Consent is never required to send the note. */
      consentBefore: string;
      /** Privacy-policy words inside the consent line. Rendered as a same-window link. */
      consentLink: string;
      consentAfter: string;
      /** Same-origin path, so the installed app stays in its own window. */
      consentHref: string;
      submit: string;
      dismiss: string;
      thanksTitle: string;
      thanksBody: string;
      emailInvalid: string;
      emailNeedsConsent: string;
      empty: string;
      error: string;
    };
    ask: {
      title: string;
      chooseDeck: string;
      placeholder: string;
      submit: string;
      drawing: string;
      freeLeft: (n: number) => string;
      unlimited: string;
      tooShort: string;
      packTitle: string;
      packBody: string;
      packCta: (price: string) => string;
      packNote: string;
      packPremium: string;
    };
    reading: {
      reversed: string;
      share: string;
      /** One quiet share action after a reading. Opens the phone share sheet. */
      shareAction: string;
      /** Quiet line under the cards while they turn and the reading is still arriving. */
      waiting: string;
      again: string;
      shareFooter: string;
      signature: string;
      copied: string;
      /** Shown on welcome and under readings: the persona is fictional and the text is AI. */
      aiNote: string;
      /** Local fallback when a crisis question never gets the server's support reply. */
      crisisNote: string;
      /** Calm line under a reading that contains A Morte / La Muerte. */
      deathReassurance: string;
      /** Same reassurance for Caixão/Foice or Ataúd/Guadaña, without naming the death card. */
      deathReassuranceThisCard: string;
    };
    specials: {
      buy: string;
      /** Short label for the single reading when the 3-pack is shown beside it. */
      buyOne: string;
      included: string;
      open: string;
      contextPlaceholder: string;
      useGift: string;
      /** Highlighted 3-pack, price already formatted. */
      bundle: (price: string) => string;
      /** Per-reading price under the 3-pack. */
      bundleEach: (price: string) => string;
    };
    invite: {
      welcomeFriend: (name: string | null) => string;
      welcomeCasal: (name: string | null) => string;
      casalBody: string;
      giftLine: string;
      casalQuestion: (name: string | null) => string;
      cardKicker: string;
      cardTitle: string;
      cardBody: string;
      cardCta: string;
      count: (n: number) => string;
      shareText: string;
      /** Primary one-tap share into WhatsApp. */
      whatsapp: string;
      casalSendTitle: string;
      casalSendBody: string;
      casalSendCta: string;
      casalShareText: string;
      shareDaily: string;
      shareGift: string;
      copied: string;
      storyCta: string;
      /** Warm growth-loop button after a reading. */
      friendShare: string;
      friendTeaser: string;
      friendMessage: (cardNames: string[]) => string;
      friendCopied: string;
      friendCopyFail: string;
      friendFallbackName: string;
      friendGenericTitle: string;
    };
    offer: {
      kicker: string;
      title: string;
      body: (price: string, was: string) => string;
      once: string;
      renewNote: (price: string) => string;
      card: string;
      pix: string;
      decline: string;
      /** Welcome-offer line, e.g. monthly equivalent and savings versus the regular year. */
      saveLine: (perMonth: string, saved: string) => string;
    };
    install: {
      cta: string;
      iosHint: string;
      title: string;
      body: string;
      now: string;
      later: string;
      iosSteps: string[];
      androidSteps: string[];
      inAppTitle: string;
      inAppSteps: string[];
      openInChrome: string;
      openInChromeHint: string;
      copyLink: string;
      copied: string;
      settings: string;
    };
    birthday: { kicker: string; title: (name?: string) => string; body: string };
    address: {
      title: string;
      hint: string;
      female: string;
      male: string;
      neutral: string;
      later: string;
      thanks: Record<'f' | 'm' | 'n', string>;
      settings: string;
      values: Record<'f' | 'm' | 'n', string>;
    };
    push: {
      askTitle: string;
      askBody: string;
      yes: string;
      later: string;
      iosFirst: string;
      denied: string;
      enabled: string;
      /** Warm opt-in right after the first daily card. */
      afterDailyTitle: string;
      afterDailyBody: string;
      afterReadingTitle: string;
      afterReadingBody: string;
      iosGuideTitle: string;
      iosGuideBody: string;
    };
    shared: {
      kicker: string;
      title: string;
      body: string;
      cta: string;
      shareText: string;
      days: (n: number, name: string) => string;
      /** Used when `days` wraps on a narrow phone. */
      daysShort: (n: number, name: string) => string;
      nudge: (name: string) => string;
      waiting: (name: string) => string;
      both: string;
      broken: string;
      idle: string;
      start: (name: string) => string;
      taken: string;
      unknown: string;
      self: string;
      paired: (name: string) => string;
      /** Shown next to the flame when the partner has no saved name. */
      unnamed: string;
      /** Same word when it starts a sentence. */
      unnamedCap: string;
      saved: string;
      savedBody: string;
      saveReady: string;
      saveUsed: string;
    };
    arcana: {
      kicker: string;
      /** e.g. "7/22 arcanos descobertos". */
      count: (n: number) => string;
      title: string;
      body: string;
      /** Name stand-in for a card that has not been drawn yet. Used for accessibility. */
      hidden: string;
    };
    /** Seasonal 3-card New Year reading and the shareable Card of the Year. */
    year2027: {
      kicker: string;
      title: string;
      body: string;
      cta: string;
      intro: string;
      positions: [string, string, string];
      draw: string;
      loading: string;
      reopen: string;
      cardKicker: string;
      cardTitle: string;
      blessingFallback: string;
      share: string;
      download: string;
      downloaded: string;
      shareText: string;
    };
    /** Always-on free 1-card 2027 hook, with the paid 12-month and 3-pack underneath. */
    yearCard: {
      kicker: string;
      title: string;
      body: string;
      cta: string;
      reopen: string;
      intro: string;
      position: string;
      draw: string;
      loading: string;
      blessingFallback: string;
      share: string;
      download: string;
      downloaded: string;
      shareText: string;
      upsellKicker: string;
      upsellTitle: string;
      upsellBody: string;
      months: (price: string) => string;
      pack: (price: string) => string;
      packHint: string;
    };
    ritual: {
      weekKicker: string;
      giftNames: { question: string; special: string };
      nextGift: (days: number, gift: string, doneToday: boolean) => string;
      giftTitle: string;
      giftBody: (streak: number, gift: string) => string;
      giftUseQuestion: string;
      giftUseSpecial: string;
      tomorrow: (hours: number) => string;
      teaser: string;
      giftProgress: (streak: number, daysLeft: number, gift: string) => string;
      day3Soon: string;
      savedTitle: string;
      savedBody: string;
      saveReady: string;
      saveUsed: string;
      broken: (best: number) => string;
      best: (n: number) => string;
      diaryTitle: string;
      diaryLink: string;
      diaryEmpty: string;
      diaryCount: (n: number) => string;
      /** WhatsApp label for a saved card that is not today's. */
      diaryShare: (date: string) => string;
      giftSpecialReady: string;
      colophon: string;
    };
    paywall: {
      kicker: string;
      title: string;
      subtitle: string;
      bullets: string[];
      timeline: [string, string][];
      trialLine: (price: string) => string;
      ctaTrial: string;
      cta: string;
      monthly: string;
      yearly: string;
      perMonth: (price: string) => string;
      bestValue: string;
      restore: string;
      restored: string;
      nothingToRestore: string;
      legal: string;
      legalWeb: string;
      close: string;
      /** Shown while prices are still loading. Never the unavailable line. */
      loading: string;
      unavailable: string;
      payPix: string;
      /** Brazil one-time pass: Pix and card on the same Stripe screen. */
      payPixCard?: string;
      pixNote: string;
      passNote?: string;
      confirming: string;
      /** Yearly title when the year is about half the cost of twelve months. */
      yearlySave: string;
      yearlyDetail: (perMonth: string, perYear: string) => string;
      monthlyLine: (price: string) => string;
      monthlyYearTotal: (total: string) => string;
      afterTrial: (perYear: string, perMonth: string) => string;
      /** Web fine print when the selected plan includes the free trial. */
      fairTerms: string;
      /** Web fine print when the selected plan has no trial. */
      fairTermsPlain: string;
      pixPrefers: (price: string, span: 'month' | 'year') => string;
      /** Short line under the Pix button: period and price, no auto-renew. */
      pixDetail?: (price: string, span: 'month' | 'year') => string;
      /** Shown under the Pix button when the card plan includes a trial. */
      trialCardOnly?: string;
      /** Card button label when Pix is the primary button. */
      ctaCard?: string;
      /** One-time consultas on the paywall. Omitted where that offer is not sold. */
      oneTime?: {
        title: string;
        hint: string;
        /** Short payment mark on the one-time buttons, e.g. Pix. */
        mark?: string;
        single: (price: string) => string;
        bundle: (price: string) => string;
      };
      /** Punchy yearly line, e.g. under R$5 a month. Omitted where it isn't true. */
      yearlyBadge?: string;
      /** Short AI / fictional / 18+ / entertainment line under the pay button. */
      checkoutNote?: string;
      softClose: string;
    };
    settings: {
      title: string;
      disclaimerTitle: string;
      disclaimer: string;
      notifications: string;
      notificationsOn: string;
      notificationsOff: string;
      privacy: string;
      terms: string;
      restore: string;
      manage: string;
      version: string;
      deleteData: string;
      deleteConfirm: string;
      deleted: string;
      /** Shown in Ajustes for anyone in distress. */
      support: string;
      /** Free users tapping "Gerenciar assinatura". */
      noSubscription: string;
      seePremium: string;
    };
    errors: { network: string; generic: string; busy: string; limit: string; rate: string; retry: string };
    notFound: { title: string; body: string; home: string };
  };
};
