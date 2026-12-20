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
function errCode(error: unknown) {
  const message = String((error as any)?.message || error || "");
  const match = message.match(/(?:P0001:\s*)?([A-Z][A-Z0-9_]{2,})/);
  return match?.[1] || "REQUEST_FAILED";
}
async function requireCashier(req: Request, admin: ReturnType<typeof adminClient>) {
  const token = bearer(req);
  if (!token || token.length > 200) return { error: "SESSION_REQUIRED" as const };
  const { data, error } = await admin.rpc("cashier_lookup_session", { p_token_hash: await sha256(token) });
  if (error || !data?.ok || !data.cashier?.id) return { error: String(data?.code || "SESSION_INVALID") as const };
  return { token, cashier: data.cashier };
}
async function currentShift(admin: ReturnType<typeof adminClient>, cashierId: string) {
  const { data, error } = await admin.from("shifts")
    .select("id,cashier_id,started_at,ended_at,opening_float")
    .eq("cashier_id", cashierId).is("ended_at", null).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { data: books, error: booksError } = await admin.from("cashier_shift_notebooks")
    .select("notebook_serial,is_current,notebooks(serial,next_paper_no)")
    .eq("shift_id", data.id).is("released_at", null).order("assigned_at", { ascending: true });
  if (booksError) throw booksError;
  const currentBook = (books || []).find((b: any) => b.is_current) || (books || [])[0] || null;
  const bookData = currentBook?.notebooks
    ? (Array.isArray(currentBook.notebooks) ? currentBook.notebooks[0] : currentBook.notebooks)
    : null;
  const currentNotebook = currentBook?.notebook_serial || null;
  const firstOrderNo = Number(bookData?.serial || currentNotebook || 0);
  const currentPaperNo = Number(bookData?.next_paper_no || 1);
  return {
    ...data,
    notebooks: books || [],
    current_notebook: currentNotebook,
    current_paper_no: currentPaperNo,
    current_order_no: firstOrderNo ? firstOrderNo + currentPaperNo - 1 : null
  };
}
async function shiftSummary(admin: ReturnType<typeof adminClient>, shiftId: string, cashierId: string) {
  const [{ data: shift, error: se }, { data: orders, error: oe }, { data: withdrawals, error: we }] = await Promise.all([
    admin.from("shifts").select("id,started_at,ended_at,opening_float,cash_counted_egp,cash_count").eq("id", shiftId).eq("cashier_id", cashierId).single(),
    admin.from("orders").select("id,order_no,printed_order_no,paper_no,notebook_serial,status,items_qty,total_egp,total_marks,discount_egp,marks_redeemed,redeem_egp,paid_egp,change_egp,created_at,paid_at").eq("shift_id", shiftId).order("created_at"),
    admin.from("cashier_withdrawals").select("id,reason,amount_egp,created_at").eq("shift_id", shiftId).order("created_at"),
  ]);
  if (se) throw se; if (oe) throw oe; if (we) throw we;
  const paid = (orders || []).filter((o: any) => o.status === "paid");
  const sum = (rows: any[], key: string) => rows.reduce((n, x) => n + Number(x[key] || 0), 0);
  const totalDue = paid.reduce((n: number, o: any) => n + Number(o.total_egp || 0) - Number(o.discount_egp || 0) - Number(o.redeem_egp || 0), 0);
  const received = sum(paid, "paid_egp");
  const change = sum(paid, "change_egp");
  const withdrawalsTotal = sum(withdrawals || [], "amount_egp");
  return {
    shift,
    orders: orders || [],
    withdrawals: withdrawals || [],
    issued_orders: paid.length,
    cancelled_orders: (orders || []).filter((o: any) => o.status === "void").length,
    pending_orders: (orders || []).filter((o: any) => o.status === "pending").length,
    total_items: sum(paid, "items_qty"),
    total_marks: sum(paid, "total_marks"),
    total_due_egp: Number(totalDue.toFixed(2)),
    total_received_egp: Number(received.toFixed(2)),
    total_change_egp: Number(change.toFixed(2)),
    expected_sales_cash_egp: Number((received - change).toFixed(2)),
    opening_float_egp: Number(shift.opening_float || 0),
    total_withdrawals_egp: Number(withdrawalsTotal.toFixed(2)),
  };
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
  try { admin = adminClient(); } catch (error) { console.error("[cashier-api] config", error); return json({ ok: false, code: "SERVER_CONFIGURATION_ERROR" }, 500); }
  const auth = await requireCashier(req, admin);
  if ("error" in auth) return json({ ok: false, code: auth.error }, 401);
  const cashierId = auth.cashier.id;
  const action = String(body.action || "");

  try {
    if (action === "me") {
      const shift = await currentShift(admin, cashierId);
      return json({ ok: true, cashier: auth.cashier, shift });
    }

    if (action === "items") {
      const { data, error } = await admin.from("items")
        .select("code,name,name_ar,family,family_name,price_egp,marks,active,sort_order")
        .eq("active", true).order("sort_order");
      if (error) throw error;
      const rateRow = await admin.from("settings").select("value").eq("key", "marks_per_egp").single();
      if (rateRow.error) throw rateRow.error;
      return json({ ok: true, items: data || [], marks_per_egp: Number(rateRow.data.value) });
    }

    if (action === "start_shift") {
      const notebooks = Array.isArray(body.notebooks) ? body.notebooks.map(x => String(x || "").trim()).filter(Boolean) : [];
      const { data, error } = await admin.rpc("cashier_start_shift", {
        p_cashier_id: cashierId,
        p_opening_float: Number(body.opening_float || 0),
        p_notebook_serials: notebooks,
      });
      if (error) throw error;
      return json(data);
    }

    const shift = await currentShift(admin, cashierId);
    if (action !== "start_shift" && action !== "items" && !shift) {
      return json({ ok: false, code: "SHIFT_NOT_ACTIVE", message: "Start a shift first." }, 409);
    }

    if (action === "add_notebook") {
      const { data, error } = await admin.rpc("cashier_add_notebook", {
        p_cashier_id: cashierId, p_shift_id: shift!.id, p_notebook_serial: String(body.serial || ""),
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "set_notebook") {
      const { data, error } = await admin.rpc("cashier_set_current_notebook", {
        p_cashier_id: cashierId, p_shift_id: shift!.id, p_notebook_serial: String(body.serial || ""),
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "skip_paper_form") {
      const { data, error } = await admin.rpc("cashier_skip_notebook_form", {
        p_cashier_id: cashierId,
        p_shift_id: shift!.id,
        p_notebook_serial: String(body.notebook_serial || shift!.current_notebook || ""),
        p_reason: String(body.reason || "DAMAGED_FORM"),
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "withdraw") {
      const { data, error } = await admin.rpc("cashier_add_withdrawal", {
        p_cashier_id: cashierId, p_shift_id: shift!.id,
        p_reason: String(body.reason || ""), p_amount_egp: Number(body.amount_egp || 0),
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "lookup_marks") {
      const raw = String(body.qr_value || "").trim();
      const code = raw.match(/BM-[A-Z0-9]{8}/i)?.[0]?.toUpperCase() || raw.toUpperCase();
      if (!/^BM-[A-Z0-9]{8}$/.test(code)) return json({ ok: false, code: "CUSTOMER_QR_INVALID", message: "This is not a BARAMEEL customer QR." }, 400);
      const { data: player, error } = await admin.from("players")
        .select("id,player_code,nickname,marks").eq("player_code", code).maybeSingle();
      if (error) throw error;
      if (!player) return json({ ok: false, code: "CUSTOMER_NOT_FOUND" }, 404);
      const { data: rate, error: rateError } = await admin.from("settings").select("value").eq("key", "marks_per_egp").single();
      if (rateError) throw rateError;
      const balance = Number(player.marks || 0);
      return json({ ok: true, customer: { id: player.id, code: player.player_code, name: player.nickname || "BARAMEEL PLAYER" },
        marks: balance, value_egp: Number((balance / Number(rate.value)).toFixed(2)), marks_per_egp: Number(rate.value) });
    }

    if (action === "load_qr_order") {
      const raw = String(body.order_id || body.qr_value || "").trim();
      const orderId = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i)?.[0];
      if (!orderId) return json({ ok: false, code: "ORDER_QR_INVALID" }, 400);
      const { data: order, error } = await admin.from("orders")
        .select("id,order_no,customer_id,items_qty,total_egp,total_marks,status,qr_expires_at,created_at")
        .eq("id", orderId).eq("method", "qr").maybeSingle();
      if (error) throw error;
      if (!order) return json({ ok: false, code: "ORDER_NOT_FOUND" }, 404);
      if (order.status !== "pending") return json({ ok: false, code: order.status === "expired" ? "ORDER_EXPIRED" : "ORDER_NOT_PENDING" }, 409);
      if (order.qr_expires_at && new Date(order.qr_expires_at).getTime() <= Date.now()) {
        await admin.from("orders").update({ status: "expired" }).eq("id", order.id).eq("status", "pending");
        return json({ ok: false, code: "ORDER_EXPIRED" }, 409);
      }
      const { data: lines, error: lineError } = await admin.from("order_items")
        .select("item_code,qty,unit_egp,unit_marks,line_egp,line_marks")
        .eq("order_id", order.id);
      if (lineError) throw lineError;
      const codes = (lines || []).map((x: any) => x.item_code);
      const { data: productRows, error: productError } = await admin.from("items")
        .select("code,name,name_ar").in("code", codes);
      if (productError) throw productError;
      const products = new Map((productRows || []).map((x: any) => [x.code, x]));
      return json({ ok: true, order: { ...order, items: (lines || []).map((x: any) => ({ ...x, ...(products.get(x.item_code) || {}) })) } });
    }

    if (action === "create_cd_order") {
      const { data, error } = await admin.rpc("cashier_create_cd_order", {
        p_cashier_id: cashierId, p_shift_id: shift!.id,
        p_notebook_serial: String(body.notebook_serial || shift!.current_notebook || ""),
        p_items: Array.isArray(body.items) ? body.items : [],
        p_paid_egp: Number(body.paid_egp || 0),
        p_discount_egp: Number(body.discount_egp || 0),
        p_redeem_player_id: body.redeem_player_id ? String(body.redeem_player_id) : null,
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "finalize_qr_order") {
      const { data, error } = await admin.rpc("cashier_finalize_qr_order", {
        p_cashier_id: cashierId, p_shift_id: shift!.id,
        p_notebook_serial: String(body.notebook_serial || shift!.current_notebook || ""),
        p_order_id: String(body.order_id || ""),
        p_paid_egp: Number(body.paid_egp || 0),
        p_discount_egp: Number(body.discount_egp || 0),
        p_redeem_player_id: body.redeem_player_id ? String(body.redeem_player_id) : null,
      });
      if (error) throw error;
      if (!data?.ok) return json(data, 409);
      return json(data);
    }

    if (action === "cancel_cd_order") {
      const { data, error } = await admin.rpc("cashier_cancel_cd_order", {
        p_cashier_id: cashierId,
        p_shift_id: shift!.id,
        p_items: Array.isArray(body.items) ? body.items : [],
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "cancel_qr_order") {
      const orderId = String(body.order_id || "");
      const { data, error } = await admin.from("orders").update({
        status: "void", cashier_id: cashierId, shift_id: shift!.id
      })
        .eq("id", orderId).eq("status", "pending")
        .select("id").maybeSingle();
      if (error) throw error;
      return json({ ok: true, cancelled: !!data });
    }

    if (action === "order") {
      const orderId = String(body.order_id || "");
      const { data: order, error } = await admin.from("orders")
        .select("id,order_no,printed_order_no,paper_no,notebook_serial,items_qty,total_egp,total_marks,discount_egp,marks_redeemed,redeem_egp,paid_egp,change_egp,status,method,created_at,paid_at")
        .eq("id", orderId).eq("cashier_id", cashierId).maybeSingle();
      if (error) throw error;
      if (!order) return json({ ok: false, code: "ORDER_NOT_FOUND" }, 404);
      const { data: lines, error: lineError } = await admin.from("order_items")
        .select("item_code,qty,unit_egp,unit_marks,line_egp,line_marks").eq("order_id", orderId);
      if (lineError) throw lineError;
      const codes = (lines || []).map((x: any) => x.item_code);
      const { data: productRows, error: productError } = await admin.from("items")
        .select("code,name,name_ar").in("code", codes);
      if (productError) throw productError;
      const products = new Map((productRows || []).map((x: any) => [x.code, x]));
      return json({ ok: true, order: { ...order, items: (lines || []).map((x: any) => ({ ...x, ...(products.get(x.item_code) || {}) })) } });
    }

    if (action === "summary") {
      return json({ ok: true, ...(await shiftSummary(admin, shift!.id, cashierId)) });
    }

    if (action === "end_shift") {
      const summary = await shiftSummary(admin, shift!.id, cashierId);
      const { data, error } = await admin.rpc("cashier_end_shift", {
        p_cashier_id: cashierId, p_shift_id: shift!.id,
        p_cash_count: body.cash_count && typeof body.cash_count === "object" ? body.cash_count : {},
        p_cash_counted_egp: Number(body.cash_counted_egp || 0),
        p_notes: String(body.notes || ""),
      });
      if (error) throw error;
      return json({ ...data, summary });
    }

    return json({ ok: false, code: "ACTION_NOT_SUPPORTED" }, 400);
  } catch (error) {
    console.error("[cashier-api] action failed", action, error);
    const code = errCode(error);
    const status = ["SHIFT_ALREADY_ACTIVE","NOTEBOOK_ALREADY_IN_USE","NOTEBOOK_NOT_ASSIGNED","NOTEBOOK_FULL","NOTEBOOK_ORDER_RANGE_OVERLAP","NOTEBOOK_START_NUMBER_INVALID","SHIFT_NOT_ACTIVE",
      "ORDER_NOT_PENDING","ORDER_EXPIRED","PAYMENT_BELOW_DUE","ITEM_INVALID","ORDER_ITEMS_REQUIRED"].includes(code) ? 409 : 400;
    return json({ ok: false, code, message: code.replaceAll("_"," ") }, status);
  }
});