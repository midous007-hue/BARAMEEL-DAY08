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
function bearer(req:Request){const v=req.headers.get("Authorization")||"";return v.startsWith("Bearer ")?v.slice(7).trim():"";}
async function audit(admin:ReturnType<typeof adminClient>,userId:string,cashierId:string|null,event:string,details:Record<string,unknown>={}){
  const {error}=await admin.from("cashier_audit_events").insert({performed_by:userId,cashier_id:cashierId,event_type:event,details});
  if(error)console.error("[cashier-owner] audit write failed",error);
}
async function sha256(value:string){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({ok:false,code:"METHOD_NOT_ALLOWED"},405);
  const token=bearer(req);
  if(!token)return json({ok:false,code:"OWNER_AUTH_REQUIRED"},401);
  const admin=adminClient();
  const {data:userData,error:userError}=await admin.auth.getUser(token);
  const user=userData?.user;
  if(userError||!user)return json({ok:false,code:"OWNER_AUTH_REQUIRED"},401);
  let body:Record<string,unknown>;
  try{const value=await req.json();if(!value||typeof value!=="object"||Array.isArray(value))return json({ok:false,code:"INVALID_BODY"},400);body=value as Record<string,unknown>;}
  catch{return json({ok:false,code:"INVALID_BODY"},400);}
  const action=String(body.action||"status");

  if(action==="claim"){
    const bootstrap=String(body.bootstrap_code||"");
    if(bootstrap.length<32||bootstrap.length>128)return json({ok:false,code:"OWNER_BOOTSTRAP_INVALID"},400);
    const {data,error}=await admin.rpc("cashier_claim_first_owner",{p_auth_user_id:user.id,p_token_hash:await sha256(bootstrap)});
    if(error)return json({ok:false,code:"OWNER_BOOTSTRAP_INVALID",message:"Owner activation code is invalid, expired, or already used."},403);
    await audit(admin,user.id,null,"FIRST_OWNER_CLAIMED",{email:user.email||null});
    return json({ok:true,owner_user_id:data?.owner_user_id,email:user.email||null});
  }

  const {data:owner,error:ownerError}=await admin.from("cashier_owners")
    .select("auth_user_id").eq("auth_user_id",user.id).eq("is_active",true).maybeSingle();
  if(ownerError)return json({ok:false,code:"OWNER_CHECK_FAILED"},500);
  if(!owner)return json({ok:false,code:"OWNER_ONLY"},403);

  if(action==="status")return json({ok:true,owner:true,email:user.email||null});

  if(action==="list_cashiers"){
    const {data,error}=await admin.from("cashier_staff")
      .select("id,cashier_code,display_name,is_active,created_at,updated_at").order("created_at");
    if(error)return json({ok:false,code:"CASHIER_LIST_FAILED"},500);
    return json({ok:true,cashiers:data||[]});
  }

  if(action==="save_cashier"){
    const cashierId=body.cashier_id?String(body.cashier_id):null;
    const cashierCode=String(body.cashier_code||"");
    const name=String(body.display_name||"");
    const pin=body.pin==null||String(body.pin)===""?null:String(body.pin);
    const {data,error}=await admin.rpc("cashier_owner_save",{
      p_cashier_id:cashierId,p_cashier_code:cashierCode,p_display_name:name,p_pin:pin
    });
    if(error){
      const message=String(error.message||"");
      const code=(message.match(/CASHIER_[A-Z_]+/)||[])[0]||"CASHIER_SAVE_FAILED";
      return json({ok:false,code},400);
    }
    await audit(admin,user.id,data?.cashier_id||cashierId,cashierId?"CASHIER_UPDATED":"CASHIER_CREATED",{
      cashier_code:cashierCode.trim().toLowerCase(),pin_reset:pin!==null
    });
    return json({ok:true,cashier_id:data.cashier_id});
  }

  if(action==="set_cashier_active"){
    const cashierId=String(body.cashier_id||"");
    const active=body.is_active===true;
    const {data,error}=await admin.from("cashier_staff").update({is_active:active,updated_at:new Date().toISOString()})
      .eq("id",cashierId).select("id,cashier_code,display_name,is_active").maybeSingle();
    if(error||!data)return json({ok:false,code:"CASHIER_UPDATE_FAILED"},400);
    await audit(admin,user.id,cashierId,active?"CASHIER_ENABLED":"CASHIER_DISABLED",{cashier_code:data.cashier_code});
    return json({ok:true,cashier:data});
  }

  if(action==="list_items"){
    const {data,error}=await admin.from("items").select("code,name,name_ar,family,family_name,price_egp,marks,active,sort_order").order("sort_order");
    if(error)return json({ok:false,code:"ITEMS_LOAD_FAILED"},500);
    return json({ok:true,items:data||[]});
  }

  if(action==="save_item"){
    const code=String(body.code||"").trim().toUpperCase();
    const name=String(body.name||"").trim();
    const nameAr=String(body.name_ar||"").trim();
    const family=String(body.family||"").trim().toUpperCase()||null;
    const familyName=String(body.family_name||"").trim()||null;
    const marks=Number(body.marks);
    const sort=Number(body.sort_order||0);
    const {data:rate,error:rateError}=await admin.from("settings").select("value").eq("key","marks_per_egp").single();
    if(rateError)return json({ok:false,code:"MARKS_RATE_MISSING"},500);
    if(!/^[A-Z0-9][A-Z0-9_-]{1,14}$/.test(code)||!name||!Number.isFinite(marks)||marks<0||marks>100000)
      return json({ok:false,code:"ITEM_DATA_INVALID"},400);
    const {data,error}=await admin.from("items").upsert({
      code,name,name_ar:nameAr||null,family,family_name:familyName,
      marks,price_egp:Number((marks/Number(rate.value)).toFixed(2)),active:body.active!==false,
      sort_order:Number.isFinite(sort)?sort:0,updated_at:new Date().toISOString()
    }).select("code,name,name_ar,family,family_name,price_egp,marks,active,sort_order").single();
    if(error)return json({ok:false,code:"ITEM_SAVE_FAILED"},400);
    await audit(admin,user.id,null,"ITEM_SAVED",{code,marks});
    return json({ok:true,item:data});
  }

  if(action==="set_item_active"){
    const code=String(body.code||"").trim().toUpperCase();
    const {data,error}=await admin.from("items").update({active:body.active===true,updated_at:new Date().toISOString()})
      .eq("code",code).select("code,active").maybeSingle();
    if(error||!data)return json({ok:false,code:"ITEM_UPDATE_FAILED"},400);
    await audit(admin,user.id,null,"ITEM_ACTIVE_CHANGED",{code,active:data.active});
    return json({ok:true,item:data});
  }

  if(action==="list_audit"){
    const {data,error}=await admin.from("cashier_audit_events").select("event_type,details,created_at").order("created_at",{ascending:false}).limit(50);
    if(error)return json({ok:false,code:"AUDIT_LOAD_FAILED"},500);
    return json({ok:true,events:data||[]});
  }

  return json({ok:false,code:"ACTION_NOT_SUPPORTED"},400);
});