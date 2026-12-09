// Web reminders go through web push (src/lib/webpush.ts), not local scheduled notifications.
// This shim keeps the native module — and expo-notifications — out of the web bundle.

export async function askPermission(): Promise<boolean> {
  return false;
}

export async function scheduleDaily(_name?: string, _doneToday = false) {}

export async function clearTonight() {}

export async function cancelDaily() {}
