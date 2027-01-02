// "Papel e tinta": cream paper, ink, oxblood. Taken from the 1799/1909 decks the app is built on.
export const colors = {
  paper: '#F3EBDD',
  paperDeep: '#E9DDC8',
  paperEdge: '#D8C7A8',
  ink: '#211B17',
  inkSoft: '#5A4E44',
  inkFaint: '#6A5D52',
  oxblood: '#7E2A26',
  oxbloodDeep: '#5E1E1B',
  brass: '#A27B3B',
  danger: '#9A2F2A',
};

export const fonts = {
  display: 'IMFellEnglish_400Regular',
  displayItalic: 'IMFellEnglish_400Regular_Italic',
  caps: 'IMFellEnglishSC_400Regular',
  body: 'EBGaramond_400Regular',
  bodyItalic: 'EBGaramond_400Regular_Italic',
  bodyMedium: 'EBGaramond_500Medium',
  bodyBold: 'EBGaramond_600SemiBold',
};

export const space = (n: number) => n * 4;
export const radius = 3;

/** Two stationery heights: cards sit just above the page, sheets sit higher. */
export const lift = {
  card: {
    shadowColor: '#211B17',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
    boxShadow: '0 1px 1px rgba(33,27,23,0.05), 0 4px 12px rgba(33,27,23,0.08)',
  },
  sheet: {
    shadowColor: '#211B17',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
    boxShadow: '0 1px 2px rgba(33,27,23,0.06), 0 10px 24px rgba(33,27,23,0.14)',
  },
} as const;
