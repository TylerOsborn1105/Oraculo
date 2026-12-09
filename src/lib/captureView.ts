import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

/** Native share sheet: a snapshot of the reading. Web draws its own story image instead. */
export async function shareCapturedView(ref: unknown, dialogTitle: string): Promise<boolean> {
  try {
    const uri = await captureRef(ref as never, { format: 'png', quality: 1 });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle });
      return true;
    }
  } catch {
    /* fall back to text */
  }
  return false;
}
