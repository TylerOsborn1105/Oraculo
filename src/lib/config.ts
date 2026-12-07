// Public client config. The publishable key is safe to ship in the app (Row Level Security protects data).
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://csmekqfbekigmgmmpsgw.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_RPC7wrUx1K0gZxmKMVi_wQ_Pr6ZRGcz';
export const REVENUECAT_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY || '';
