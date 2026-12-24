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
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok",{headers:cors});
  if (req.method !== "POST") return json({ok:false,code:"METHOD_NOT_ALLOWED"},405);
  const authorization=req.headers.get("Authorization")||"";
  const token=authorization.startsWith("Bearer ")?authorization.slice(7).trim():"";
  if (!token) return json({ok:false,code:"AUTH_REQUIRED"},401);
  const admin=adminClient();
  const {data:userData,error:userError}=await admin.auth.getUser(token);
  const user=userData?.user;
  if(userError||!user) return json({ok:false,code:"AUTH_REQUIRED"},401);
  let body:Record<string,unknown>;
  try{const value=await req.json();if(!value||typeof value!=="object"||Array.isArray(value))return json({ok:false,code:"INVALID_BODY"},400);body=value as Record<string,unknown>;}
  catch{return json({ok:false,code:"INVALID_BODY"},400);}
  if(body.action==="catalog"){
    const {data:items,error:itemError}=await admin.from("items")
      .select("code,name,name_ar,family,family_name,price_egp,marks,active,sort_order")
      .eq("active",true).order("sort_order");
    if(itemError){console.error("[customer-orders:catalog]",itemError);return json({ok:false,code:"CATALOG_UNAVAILABLE"},500);}
    const {data:rateRow,error:rateError}=await admin.from("settings").select("value").eq("key","marks_per_egp").single();
    if(rateError)return json({ok:false,code:"CATALOG_UNAVAILABLE"},500);
    return json({ok:true,items:items||[],marks_per_egp:Number(rateRow.value||10)});
  }
  if(body.action!=="create")return json({ok:false,code:"INVALID_ACTION"},400);
  const {data:player,error:playerError}=await admin.from("players").select("id").eq("auth_user_id",user.id).maybeSingle();
  if(playerError||!player)return json({ok:false,code:"PLAYER_NOT_INITIALIZED"},409);
  const {data,error}=await admin.rpc("cashier_customer_create_pending_order",{
    p_customer_id:player.id,
    p_items:Array.isArray(body.items)?body.items:[],
    p_idempotency_key:body.idempotency_key?String(body.idempotency_key):crypto.randomUUID(),
  });
  if(error){console.error("[customer-orders]",error);return json({ok:false,code:String(error.message||"ORDER_CREATE_FAILED").replace(/^P0001:\\s*/,"")},400);}
  return json(data);
});