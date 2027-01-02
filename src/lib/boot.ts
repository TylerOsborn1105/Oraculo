/** Faces the first screen actually draws. The splash stays until these are ready to paint. */
const CRITICAL_FONTS = [
  '16px IMFellEnglish_400Regular',
  '16px IMFellEnglishSC_400Regular',
  '16px EBGaramond_400Regular',
  '16px EBGaramond_400Regular_Italic',
];

/**
 * Removes the inline HTML loading screen after the real UI has painted, so the
 * cream page is already underneath and nothing flashes white.
 */
export function dismissBoot() {
  if (typeof document === 'undefined') return;
  const boot = document.getElementById('boot');
  if (!boot || boot.getAttribute('data-leaving') === '1') return;
  boot.setAttribute('data-leaving', '1');
  const reveal = () => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.body.classList.add('app-ready');
      boot.remove();
    }));
  };
  const fonts = document.fonts;
  if (!fonts) {
    reveal();
    return;
  }
  const timeout = window.setTimeout(reveal, 2500);
  Promise.all(CRITICAL_FONTS.map((face) => fonts.load(face).catch(() => undefined))).then(() => {
    window.clearTimeout(timeout);
    reveal();
  });
}
