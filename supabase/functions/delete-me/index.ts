// POST /functions/v1/delete-me — deletes the caller's account and all their readings and reports (cascade).
// Required by Google Play's account-deletion policy.
import { createClient } from 'npm:@supabase/supabase-js@2';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data } = await supabase.auth.getUser(jwt);
  if (!data?.user) return new Response(JSON.stringify({ error: 'auth' }), { status: 401, headers: CORS });
  const { error } = await supabase.auth.admin.deleteUser(data.user.id);
  return new Response(JSON.stringify({ ok: !error }), { status: error ? 500 : 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
});
