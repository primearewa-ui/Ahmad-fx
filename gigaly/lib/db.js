import { createClient } from "@supabase/supabase-js";
export const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
export const bad = (res, code, msg, c) => res.status(code).json({ error: msg, code: c });
// Returns the logged-in user's profile from the Bearer token, or null.
export async function userFrom(req) {
  const t = (req.headers.authorization || "").replace("Bearer ", "");
  if (!t) return null;
  const { data } = await admin.auth.getUser(t);
  if (!data || !data.user) return null;
  const { data: p } = await admin.from("profiles").select("*").eq("id", data.user.id).single();
  return p || null;
}
