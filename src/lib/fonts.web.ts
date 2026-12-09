/**
 * Web faces are declared in public/index.html (subset woff2, preloaded with the document).
 * The HTML loading screen stays up until the first real screen has painted with them.
 */
export function useAppFonts() {
  return true;
}
