// Brazil (no env var) keeps app.json exactly. The Mexico Vercel project sets
// EXPO_PUBLIC_FORCE_MARKET=es-MX and gets Doña Lupe's name, lang, favicon and icons.
// Expo inlines that same variable into the client, so the bundle also stays on es-MX.

const MX = process.env.EXPO_PUBLIC_FORCE_MARKET === 'es-MX';

/** @param {{ config: import('expo/config').ExpoConfig }} ctx */
module.exports = ({ config }) => {
  if (!MX) return config;
  return {
    ...config,
    name: 'Doña Lupe',
    icon: './markets/es-MX/brand/icon.png',
    android: {
      ...config.android,
      adaptiveIcon: {
        ...config.android?.adaptiveIcon,
        foregroundImage: './markets/es-MX/brand/android-icon-foreground.png',
      },
    },
    web: {
      ...config.web,
      favicon: './markets/es-MX/brand/favicon.png',
      name: 'Doña Lupe — Tarot y Baraja Gitana',
      shortName: 'Doña Lupe',
      description:
        'Tarot y Baraja Gitana con Doña Lupe, un personaje. Primera lectura gratis, textos escritos por inteligencia artificial. Solo para mayores de 18 años.',
      lang: 'es-MX',
    },
  };
};
