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
async function audit(admin: ReturnType<typeof adminClient>, userId: string, cashierId: string | null, event: string, details: Record<string, unknown> = {}) {
  const { error } = await admin.from("cashier_audit_events").insert({
    performed_by: userId, cashier_id: cashierId, event_type: event, details,
  });
  if (error) console.error("[cashier-owner] audit write failed", error);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "METHOD_NOT_ALLOWED" }, 405);

  const token = bearer(req);
  if (!token) return json({ ok: false, code: "OWNER_AUTH_REQUIRED" }, 401);

  let admin: ReturnType<typeof adminClient>;
  try { admin = adminClient(); }
  catch (error) { console.error("[cashier-owner] configuration", error); return json({ ok: false, code: "SERVER_CONFIGURATION_ERROR" }, 500); }

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return json({ ok: false, code: "OWNER_AUTH_REQUIRED" }, 401);

  const { data: owner, error: ownerError } = await admin.from("cashier_owners")
    .select("auth_user_id").eq("auth_user_id", user.id).eq("is_active", true).maybeSingle();
  if (ownerError) return json({ ok: false, code: "OWNER_CHECK_FAILED" }, 500);
  if (!owner) return json({ ok: false, code: "OWNER_ONLY" }, 403);

  let body: Record<string, unknown>;
  try {
    const value = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return json({ ok: false, code: "INVALID_BODY" }, 400);
    body = value as Record<string, unknown>;
  } catch { return json({ ok: false, code: "INVALID_BODY" }, 400); }

  const action = String(body.action || "status");

  if (action === "status") {
    return json({ ok: true, owner: true, email: user.email || null });
  }

  if (action === "list") {
    const { data, error } = await admin.from("cashier_staff")
      .select("id,cashier_code,display_name,is_active,created_at,updated_at")
      .order("created_at", { ascending: true });
    if (error) return json({ ok: false, code: "CASHIER_LIST_FAILED" }, 500);
    return json({ ok: true, cashiers: data || [] });
  }

  if (action === "save") {
    const cashierId = body.cashier_id ? String(body.cashier_id) : null;
    const cashierCode = String(body.cashier_code || "");
    const name = String(body.display_name || "");
    const pin = body.pin == null || String(body.pin) === "" ? null : String(body.pin);
    const { data, error } = await admin.rpc("cashier_owner_save", {
      p_cashier_id: cashierId,
      p_cashier_code: cashierCode,
      p_display_name: name,
      p_pin: pin,
    });
    if (error) {
      const message = String(error.message || "");
      const code = (message.match(/CASHIER_[A-Z_]+/) || [])[0] || "CASHIER_SAVE_FAILED";
      return json({ ok: false, code }, 400);
    }
    await audit(admin, user.id, data?.cashier_id || cashierId, cashierId ? "CASHIER_UPDATED" : "CASHIER_CREATED", {
      cashier_code: cashierCode.trim().toLowerCase(), name_changed: true, pin_reset: pin !== null,
    });
    return json({ ok: true, cashier_id: data.cashier_id });
  }

  if (action === "set_active") {
    const cashierId = String(body.cashier_id || "");
    const active = body.is_active === true;
    if (!/^[0-9a-f-]{36}$/i.test(cashierId)) return json({ ok: false, code: "CASHIER_ID_INVALID" }, 400);
    const { data, error } = await admin.from("cashier_staff")
      .update({ is_active: active, updated_at: new Date().toISOString() })
      .eq("id", cashierId).select("id,cashier_code,display_name,is_active").maybeSingle();
    if (error || !data) return json({ ok: false, code: "CASHIER_UPDATE_FAILED" }, 400);
    await audit(admin, user.id, cashierId, active ? "CASHIER_ENABLED" : "CASHIER_DISABLED", { cashier_code: data.cashier_code });
    return json({ ok: true, cashier: data });
  }

  return json({ ok: false, code: "ACTION_NOT_SUPPORTED" }, 400);
});