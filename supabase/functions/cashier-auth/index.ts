import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const key = keys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SERVER_CONFIGURATION_ERROR");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function bearer(req: Request) {
  const value = req.headers.get("Authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7).trim() : "";
}
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "METHOD_NOT_ALLOWED" }, 405);

  let body: Record<string, unknown>;
  try {
    const value = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return json({ ok: false, code: "INVALID_BODY" }, 400);
    body = value as Record<string, unknown>;
  } catch { return json({ ok: false, code: "INVALID_BODY" }, 400); }

  let admin: ReturnType<typeof adminClient>;
  try { admin = adminClient(); }
  catch (error) { console.error("[cashier-auth] configuration", error); return json({ ok: false, code: "SERVER_CONFIGURATION_ERROR" }, 500); }

  const action = String(body.action || "login");
  const token = bearer(req);

  if (action === "login") {
    const code = String(body.cashier_code || "").trim().toLowerCase();
    const pin = String(body.pin || "").trim();
    if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(code) || !/^\d{4,12}$/.test(pin)) {
      return json({ ok: false, code: "INVALID_CREDENTIALS", message: "Check the cashier code and PIN." }, 400);
    }

    const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    const agent = String(req.headers.get("user-agent") || "").slice(0, 300);
    const fingerprint = await sha256(ip + "|" + agent);
    const { data: authResult, error: authError } = await admin.rpc("cashier_authenticate", {
      p_cashier_code: code,
      p_pin: pin,
      p_fingerprint: fingerprint,
    });
    if (authError) {
      console.error("[cashier-auth] verify", authError);
      return json({ ok: false, code: "AUTHENTICATION_UNAVAILABLE" }, 503);
    }
    if (!authResult?.ok) {
      const limited = authResult?.code === "RATE_LIMITED";
      return json({ ok: false, code: limited ? "RATE_LIMITED" : "INVALID_CREDENTIALS",
        message: limited ? "Too many attempts. Try again in 15 minutes." : "Cashier code or PIN is incorrect, or the account is disabled." }, limited ? 429 : 401);
    }

    const sessionToken = newToken();
    const tokenHash = await sha256(sessionToken);
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    const { error: insertError } = await admin.from("cashier_sessions").insert({
      cashier_id: authResult.cashier.id,
      token_hash: tokenHash,
      expires_at: expiresAt,
    });
    if (insertError) {
      console.error("[cashier-auth] session insert", insertError);
      return json({ ok: false, code: "SESSION_CREATE_FAILED" }, 500);
    }
    return json({ ok: true, session_token: sessionToken, expires_at: expiresAt, cashier: authResult.cashier });
  }

  if (!token || token.length > 200) return json({ ok: false, code: "SESSION_REQUIRED" }, 401);
  const tokenHash = await sha256(token);

  if (action === "logout") {
    const { error } = await admin.rpc("cashier_revoke_session", { p_token_hash: tokenHash });
    if (error) return json({ ok: false, code: "LOGOUT_FAILED" }, 500);
    return json({ ok: true });
  }

  if (action === "me") {
    const { data, error } = await admin.rpc("cashier_lookup_session", { p_token_hash: tokenHash });
    if (error) return json({ ok: false, code: "SESSION_LOOKUP_FAILED" }, 500);
    if (!data?.ok) return json({ ok: false, code: data?.code || "SESSION_INVALID" }, 401);
    return json(data);
  }

  return json({ ok: false, code: "ACTION_NOT_SUPPORTED" }, 400);
});