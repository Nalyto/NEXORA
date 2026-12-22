import { createClient } from '@supabase/supabase-js';

const URL=(process.env.SUPABASE_URL||'https://bejgqjqjtvkqanzuihby.supabase.co').replace(/\/$/,'');
const KEY=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const send=(res,status,body)=>res.status(status).setHeader('Content-Type','application/json').json(body);
const dbClient=()=>createClient(URL,KEY,{auth:{autoRefreshToken:false,persistSession:false}});
async function staffFor(db,req,companyId,branchId,allowed=['owner','manajer','kasir']){
 const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'').trim();
 if(!token)throw Object.assign(new Error('Sesi login diperlukan.'),{status:401});
 const {data:{user},error}=await db.auth.getUser(token);
 if(error||!user)throw Object.assign(new Error('Sesi login tidak valid.'),{status:401});
 const {data:m,error:e}=await db.from('company_users').select('id,role,status').eq('company_id',companyId).eq('user_id',user.id).maybeSingle();
 if(e)throw e;
 const role=String(m?.role||'').toLowerCase();
 if(!m||m.status!=='active'||!allowed.includes(role))throw Object.assign(new Error('Akun tidak memiliki izin untuk tindakan ini.'),{status:403});
 if(branchId&&role!=='owner'){
  const {data:link,error:le}=await db.from('company_user_branches').select('branch_id').eq('company_user_id',m.id).eq('branch_id',branchId).maybeSingle();
  if(le)throw le;if(!link)throw Object.assign(new Error('Akun tidak memiliki akses ke cabang ini.'),{status:403});
 }
 return {user,role};
}
const money=n=>Math.round((Number(n)||0)*100)/100;
const proofBucket='pre-order-proofs';
async function ensureProofBucket(db){const {data,error}=await db.storage.getBucket(proofBucket);if(!data){const {error:createError}=await db.storage.createBucket(proofBucket,{public:false,fileSizeLimit:5*1024*1024,allowedMimeTypes:['image/jpeg','image/png','image/webp','application/pdf']});if(createError&& !String(createError.message||'').toLowerCase().includes('already'))throw createError;}}
async function saveProof(db,companyId,orderNumber,proof){if(!proof)return null;const match=String(proof.data||'').match(/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/);if(!match)throw Object.assign(new Error('Format bukti pembayaran harus JPG, PNG, WEBP, atau PDF.'),{status:400});const mime=match[1],buffer=Buffer.from(match[2],'base64');if(!buffer.length||buffer.length>5*1024*1024)throw Object.assign(new Error('Ukuran bukti pembayaran maksimal 5 MB.'),{status:400});await ensureProofBucket(db);const ext=mime==='application/pdf'?'pdf':mime.split('/')[1].replace('jpeg','jpg');const path=companyId+'/'+orderNumber+'/'+Date.now()+'.'+ext;const {error}=await db.storage.from(proofBucket).upload(path,buffer,{contentType:mime,upsert:false});if(error)throw error;return path;}

function validDate(value){const d=new Date(value);return Number.isFinite(d.getTime())&&d.getTime()>Date.now()+60000?d:null;}
export default async function handler(req,res){
 if(req.method!=='POST')return send(res,405,{error:'Method not allowed'});
 if(!KEY)return send(res,500,{error:'Konfigurasi server Supabase belum lengkap.'});
 const db=dbClient(),body=req.body||{},action=String(body.action||'');
 try{
  if(action==='public_catalog'){
   const companyId=String(body.companyId||''),branchId=String(body.branchId||'');
   if(!companyId||!branchId)return send(res,400,{error:'Link Pre-Order tidak valid.'});
   const {data:branch,error:be}=await db.from('branches').select('id,name,company_id').eq('id',branchId).eq('company_id',companyId).maybeSingle();if(be)throw be;if(!branch)return send(res,404,{error:'Cabang tidak ditemukan.'});
   const {data:company,error:ce}=await db.from('companies').select('id,name').eq('id',companyId).maybeSingle();if(ce)throw ce;if(!company)return send(res,404,{error:'Perusahaan tidak ditemukan.'});
   const {data:products,error:pe}=await db.from('products').select('legacy_id,name,price,is_active').eq('company_id',companyId).eq('is_active',true).order('name');if(pe)throw pe;
   return send(res,200,{ok:true,company:{name:company.name},branch:{id:branch.id,name:branch.name},products:(products||[]).map(p=>({id:p.legacy_id,name:p.name,price:Number(p.price)||0}))});
  }
  if(action==='public_create'){
   const companyId=String(body.companyId||''),branchId=String(body.branchId||''),customerName=String(body.customerName||'').trim(),customerPhone=String(body.customerPhone||'').trim(),note=String(body.note||'').trim(),items=Array.isArray(body.items)?body.items:[];
   const readyAt=validDate(body.requestedReadyAt);
   if(!companyId||!branchId)return send(res,400,{error:'Link Pre-Order tidak valid.'});
   if(!customerName||customerName.length>100||!customerPhone||customerPhone.length>30||note.length>500)return send(res,400,{error:'Periksa nama, nomor WhatsApp, dan catatan.'});
   if(!readyAt)return send(res,400,{error:'Pilih tanggal dan waktu yang masih akan datang.'});
   if(!items.length||items.length>50)return send(res,400,{error:'Pilih minimal satu menu.'});
   const {data:branch,error:be}=await db.from('branches').select('id,company_id').eq('id',branchId).eq('company_id',companyId).maybeSingle();if(be)throw be;if(!branch)return send(res,404,{error:'Cabang tidak ditemukan.'});
   const ids=[...new Set(items.map(x=>String(x.productId||'')))];if(ids.some(x=>!x))return send(res,400,{error:'Menu pesanan tidak valid.'});
   const {data:products,error:pe}=await db.from('products').select('legacy_id,name,price,is_active').eq('company_id',companyId).eq('is_active',true).in('legacy_id',ids);if(pe)throw pe;
   if((products||[]).length!==ids.length)return send(res,409,{error:'Ada menu yang sudah tidak tersedia. Muat ulang halaman.'});
   const byId=Object.fromEntries(products.map(p=>[p.legacy_id,p]));let lines=[],subtotal=0;
   for(const item of items){const p=byId[String(item.productId)],qty=Math.floor(Number(item.quantity));if(!p||!Number.isFinite(qty)||qty<1||qty>99)return send(res,400,{error:'Jumlah menu tidak valid.'});const line=money(Number(p.price)*qty);subtotal=money(subtotal+line);lines.push({source_product_id:p.legacy_id,product_name:p.name,unit_price:p.price,quantity:qty,line_total:line});}
   const orderNumber='PO-'+new Date().toISOString().slice(0,10).replace(/-/g,'')+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
   const paymentMethod=body.paymentMethod==='qris'?'qris':'cash',deposit=money(body.downPayment);
   if(deposit<0||deposit>subtotal)return send(res,400,{error:'Nominal DP tidak valid.'});
   if(paymentMethod==='qris'&&deposit>0&&!body.paymentProof)return send(res,400,{error:'Unggah bukti pembayaran QRIS untuk DP yang sudah dibayar.'});
   const proofPath=await saveProof(db,companyId,orderNumber,body.paymentProof);
   const paymentStatus=proofPath?'unpaid':deposit>=subtotal&&subtotal>0?'paid':deposit>0?'dp_paid':'unpaid';
   const {data:order,error:oe}=await db.from('pre_orders').insert({company_id:companyId,branch_id:branchId,order_number:orderNumber,customer_name:customerName,customer_phone:customerPhone,customer_note:note||null,fulfillment_type:body.fulfillmentType==='delivery'?'delivery':'pickup',requested_ready_at:readyAt.toISOString(),payment_method:paymentMethod,payment_status:paymentStatus,subtotal,discount:0,total:subtotal,down_payment:deposit,amount_paid:proofPath?0:deposit,payment_proof_path:proofPath,payment_proof_status:proofPath?'pending_review':null}).select('id,order_number,total,payment_status').single();if(oe){if(proofPath)await db.storage.from(proofBucket).remove([proofPath]);throw oe;}
   const {error:ie}=await db.from('pre_order_items').insert(lines.map(x=>({...x,pre_order_id:order.id})));if(ie){await db.from('pre_orders').delete().eq('id',order.id);throw ie;}
   return send(res,200,{ok:true,order:{orderNumber:order.order_number,total:Number(order.total),paymentStatus:order.payment_status}});
  }
  if(action==='list'||action==='create'||action==='update_status'||action==='record_payment'){
   const companyId=String(body.companyId||''),branchId=body.branchId?String(body.branchId):null;
   if(!companyId)return send(res,400,{error:'Perusahaan belum dipilih.'});
   const {user,role}=await staffFor(db,req,companyId,branchId,['owner','manajer','kasir']);
   if(action==='list'){
    let q=db.from('pre_orders').select('id,branch_id,order_number,customer_name,customer_phone,customer_note,fulfillment_type,requested_ready_at,status,payment_method,payment_status,subtotal,discount,total,down_payment,amount_paid,payment_proof_path,payment_proof_status,created_at').eq('company_id',companyId).order('requested_ready_at',{ascending:true}).limit(500);
    if(branchId)q=q.eq('branch_id',branchId);
    if(body.status&&body.status!=='all')q=q.eq('status',String(body.status));
    const {data:orders,error}=await q;if(error)throw error;
    const ids=(orders||[]).map(x=>x.id);let items=[];
    if(ids.length){const {data,error:ie}=await db.from('pre_order_items').select('pre_order_id,source_product_id,product_name,unit_price,quantity,line_total').in('pre_order_id',ids);if(ie)throw ie;items=data||[];}
    const grouped={};for(const x of items)(grouped[x.pre_order_id] ||= []).push(x);
    const withProof=await Promise.all((orders||[]).map(async o=>{let paymentProofUrl=null;if(o.payment_proof_path){const {data}=await db.storage.from(proofBucket).createSignedUrl(o.payment_proof_path,3600);paymentProofUrl=data?.signedUrl||null;}return {...o,paymentProofUrl,items:grouped[o.id]||[]};}));return send(res,200,{ok:true,orders:withProof});
   }
   if(action==='create'){
    const customerName=String(body.customerName||'').trim(),customerPhone=String(body.customerPhone||'').trim(),note=String(body.note||'').trim();
    const readyAt=validDate(body.requestedReadyAt),items=Array.isArray(body.items)?body.items:[];
    const fulfillment=['pickup','delivery'].includes(body.fulfillmentType)?body.fulfillmentType:'pickup';
    const paymentMethod=['cash','qris','transfer'].includes(body.paymentMethod)?body.paymentMethod:'cash';
    if(!branchId)return send(res,400,{error:'Cabang wajib dipilih.'});
    if(!customerName||customerName.length>100||!customerPhone||customerPhone.length>30||note.length>500)return send(res,400,{error:'Nama, nomor telepon, atau catatan pelanggan tidak valid.'});
    if(!readyAt)return send(res,400,{error:'Tanggal dan waktu pengambilan harus minimal satu menit dari sekarang.'});
    if(!items.length||items.length>50)return send(res,400,{error:'Tambahkan 1–50 item produk.'});
    const discount=money(body.discount),downPayment=money(body.downPayment);
    if(discount<0||downPayment<0)return send(res,400,{error:'Diskon atau DP tidak valid.'});
    const productIds=[...new Set(items.map(x=>String(x.productId||'')))];
    if(productIds.some(x=>!x))return send(res,400,{error:'Item produk tidak valid.'});
    const {data:products,error:pe}=await db.from('products').select('legacy_id,name,price,is_active').eq('company_id',companyId).eq('is_active',true).in('legacy_id',productIds);if(pe)throw pe;
    if((products||[]).length!==productIds.length)return send(res,400,{error:'Ada produk yang tidak ditemukan atau tidak aktif.'});
    const byId=Object.fromEntries(products.map(p=>[p.legacy_id,p]));let lines=[],subtotal=0;
    for(const item of items){
     const p=byId[String(item.productId)],qty=Number(item.quantity);
     if(!p||!Number.isFinite(qty)||qty<=0||qty>10000)return send(res,400,{error:'Jumlah produk tidak valid.'});
     const line=money(Number(p.price)*qty);subtotal=money(subtotal+line);
     lines.push({source_product_id:p.legacy_id,product_name:p.name,unit_price:p.price,quantity:qty,line_total:line});
    }
    if(discount>subtotal)return send(res,400,{error:'Diskon tidak boleh melebihi subtotal.'});
    const total=money(subtotal-discount);
    if(downPayment>total)return send(res,400,{error:'DP tidak boleh melebihi total pesanan.'});
    const orderNumber='PO-'+new Date().toISOString().slice(0,10).replace(/-/g,'')+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
    const paymentStatus=downPayment>=total&&total>0?'paid':downPayment>0?'dp_paid':'unpaid';
    const {data:order,error:oe}=await db.from('pre_orders').insert({company_id:companyId,branch_id:branchId,order_number:orderNumber,customer_name:customerName,customer_phone:customerPhone,customer_note:note||null,fulfillment_type:fulfillment,requested_ready_at:readyAt.toISOString(),payment_method:paymentMethod,payment_status:paymentStatus,subtotal,discount,total,down_payment:downPayment,amount_paid:downPayment,created_by:user.id}).select('id,order_number,total,payment_status').single();
    if(oe)throw oe;
    const {error:ie}=await db.from('pre_order_items').insert(lines.map(x=>({...x,pre_order_id:order.id})));
    if(ie){await db.from('pre_orders').delete().eq('id',order.id);throw ie;}
    return send(res,200,{ok:true,order:{...order,remaining:money(total-downPayment)}});
   }
   if(action==='update_status'){
    const id=String(body.orderId||''),next=String(body.status||'');
    const transitions={pending:['confirmed','cancelled'],confirmed:['in_production','cancelled'],in_production:['ready','cancelled'],ready:['completed'],completed:[],cancelled:[]};
    if(!id||!Object.hasOwn(transitions,'pending')||!Object.values(transitions).some(v=>v.includes(next)))return send(res,400,{error:'Status tujuan tidak valid.'});
    const {data:order,error:oe}=await db.from('pre_orders').select('id,status').eq('id',id).eq('company_id',companyId).maybeSingle();if(oe)throw oe;if(!order)return send(res,404,{error:'Pre-Order tidak ditemukan.'});
    if(!(transitions[order.status]||[]).includes(next))return send(res,409,{error:'Perubahan status tidak sesuai alur.'});
    const {error:ue}=await db.from('pre_orders').update({status:next,updated_at:new Date().toISOString()}).eq('id',id);if(ue)throw ue;
    return send(res,200,{ok:true,status:next});
   }
   if(action==='verify_payment_proof'){
    const id=String(body.orderId||''),decision=body.decision==='approved'?'approved':'rejected';const {data:order,error:oe}=await db.from('pre_orders').select('id,total,amount_paid,down_payment,payment_proof_path').eq('id',id).eq('company_id',companyId).maybeSingle();if(oe)throw oe;if(!order||!order.payment_proof_path)return send(res,404,{error:'Bukti pembayaran tidak ditemukan.'});
    const updates={payment_proof_status:decision,updated_at:new Date().toISOString()};if(decision==='approved'){const paid=money(Number(order.down_payment)||0);updates.amount_paid=paid;updates.payment_status=paid>=Number(order.total)&&Number(order.total)>0?'paid':paid>0?'dp_paid':'unpaid';}else{updates.amount_paid=0;updates.down_payment=0;updates.payment_status='unpaid';}const {error:ue}=await db.from('pre_orders').update(updates).eq('id',id);if(ue)throw ue;return send(res,200,{ok:true,decision});
   }
   if(action==='record_payment'){
    const id=String(body.orderId||''),amount=money(body.amount);
    if(!id||!Number.isFinite(amount)||amount<=0)return send(res,400,{error:'Nominal pembayaran tidak valid.'});
    const {data:order,error:oe}=await db.from('pre_orders').select('id,total,amount_paid,payment_status').eq('id',id).eq('company_id',companyId).maybeSingle();if(oe)throw oe;if(!order)return send(res,404,{error:'Pre-Order tidak ditemukan.'});
    const paid=money(Number(order.amount_paid)+amount);if(paid>Number(order.total))return send(res,409,{error:'Pembayaran melebihi sisa tagihan.'});
    const status=paid>=Number(order.total)?'paid':paid>0?'dp_paid':'unpaid';
    const {error:ue}=await db.from('pre_orders').update({amount_paid:paid,payment_status:status,updated_at:new Date().toISOString()}).eq('id',id);if(ue)throw ue;
    return send(res,200,{ok:true,amountPaid:paid,paymentStatus:status,remaining:money(Number(order.total)-paid)});
   }
  }
  return send(res,400,{error:'Aksi Pre-Order tidak dikenal.'});
 }catch(e){console.error('pre-orders API:',e);return send(res,e.status||500,{error:e.message||'Gagal memproses Pre-Order.'});}
}
