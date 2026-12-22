import { createClient } from '@supabase/supabase-js';
const URL=(process.env.SUPABASE_URL||'https://bejgqjqjtvkqanzuihby.supabase.co').replace(/\/$/,'');
const KEY=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const json=(res,status,body)=>res.status(status).setHeader('Content-Type','application/json').json(body);
export default async function handler(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 if(!KEY)return json(res,500,{error:'Konfigurasi server Supabase belum lengkap.'});
 try{
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'').trim();
  if(!token)return json(res,401,{error:'Sesi login tidak ditemukan.'});
  const db=createClient(URL,KEY,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:{user},error:authError}=await db.auth.getUser(token);
  if(authError||!user)return json(res,401,{error:'Sesi login tidak valid.'});
  const body=req.body||{},action=body.action;
  const typeMap={'Barang':'barang','Jasa':'jasa','Barang + Jasa':'barang_jasa'};
  if(action==='create'){
   const name=String(body.name||'').trim();
   if(!name||name.length>160)return json(res,400,{error:'Nama perusahaan wajib diisi (maksimal 160 karakter).'});
   const {data:members,error:me}=await db.from('company_users').select('role').eq('user_id',user.id).eq('status','active');
   if(me)throw me;
   if(members?.length&&!members.some(m=>m.role==='owner'))return json(res,403,{error:'Hanya Owner yang dapat membuat perusahaan baru.'});
   const {data:company,error:ce}=await db.from('companies').insert({name,type:typeMap[body.type]||'barang_jasa',tax_percent:Math.max(0,Number(body.tax)||0),owner_id:user.id,phone:String(body.phone||''),email:String(body.email||''),address:String(body.address||'')}).select('*').single();
   if(ce)throw ce;
   const {error:me2}=await db.from('company_users').insert({company_id:company.id,user_id:user.id,role:'owner',status:'active'});
   if(me2){await db.from('companies').delete().eq('id',company.id);throw me2;}
   const {data:branch,error:be}=await db.from('branches').insert({company_id:company.id,name:'Main Branch',code:'MAIN',address:String(body.address||''),phone:String(body.phone||''),is_active:true}).select('*').single();
   if(be){await db.from('company_users').delete().eq('company_id',company.id).eq('user_id',user.id);await db.from('companies').delete().eq('id',company.id);throw be;}
   return json(res,200,{ok:true,company,branch});
  }
  if(action==='update'){
   const companyId=String(body.companyId||''),name=String(body.name||'').trim();
   if(!companyId||!name)return json(res,400,{error:'Data perusahaan tidak lengkap.'});
   const {data:membership,error:me}=await db.from('company_users').select('role').eq('company_id',companyId).eq('user_id',user.id).eq('status','active').maybeSingle();
   if(me)throw me;if(!membership||membership.role!=='owner')return json(res,403,{error:'Hanya Owner perusahaan yang dapat mengubah profil.'});
   const {data:company,error}=await db.from('companies').update({name,type:typeMap[body.type]||'barang_jasa',tax_percent:Math.max(0,Number(body.tax)||0),phone:String(body.phone||''),email:String(body.email||''),address:String(body.address||'')}).eq('id',companyId).select('*').single();
   if(error)throw error;
   return json(res,200,{ok:true,company});
  }
  return json(res,400,{error:'Aksi perusahaan tidak dikenal.'});
 }catch(e){console.error('companies API:',e);return json(res,500,{error:e.message||'Gagal menyimpan perusahaan.'});}
}
