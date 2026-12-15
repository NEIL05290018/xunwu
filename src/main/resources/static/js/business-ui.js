import * as S from './store.js';
import {escape as e,money,status,empty,modal,close,error,toast} from './ui.js';

const openRefunds=['待处理','已同意','待退回','待收退货','待仲裁'];
let refreshView=()=>{}, detailSequence=0, polling=false;
export function configure(render){refreshView=render;}
const button=(kind,id,label,primary=false)=>`<button class="${primary?'primary':'secondary'}" data-business="${kind}" data-id="${id}">${label}</button>`;
const noteField=(label='处理说明',required=true)=>`<div class="field"><label for="business-note">${label}</label><textarea id="business-note" name="note" maxlength="500" ${required?'required':''}></textarea></div>`;
const order=id=>S.db.orders.find(o=>o.order_id===Number(id));
const refund=id=>S.db.refunds.find(r=>r.refund_id===Number(id));
const deadline=o=>o.payment_deadline?`<p class="payment-timer small" data-deadline="${e(o.payment_deadline)}">付款截止 ${e(o.payment_deadline)}</p>`:'';

function afterSale(r){
 if(!r)return '';
 return `<div class="after-sale"><p><b>${e(r.refund_type||'仅退款')}</b> ${status(r.refund_status)}</p><p>申请原因：${e(r.reason)}</p>
  ${['待处理','待退回','待收退货'].includes(r.refund_status)?`<p class="small">${e({'待处理':'等待卖家答复','待退回':'等待买家提交退回信息','待收退货':'等待卖家核实退货'}[r.refund_status])}，逾期将转平台核对。</p>`:''}
  ${r.seller_reply?`<p>卖家答复：${e(r.seller_reply)}</p>`:''}
  ${r.returned_at?`<p>退回信息：${e(r.return_method)} ${e(r.return_carrier||'')} ${e(r.return_tracking_no||'')} · 提交于 ${e(r.returned_at)}</p>`:''}
  ${r.dispute_reason?`<p>平台核对申请：${e(r.dispute_reason)}</p>`:''}
  ${r.returned_at&&r.refund_status==="待收退货"&&r.admin_opinion?"<p>平台未直接退款，退货记录保留。卖家可确认收回，双方可补充证据再次请求核对。</p>":""}
  ${r.admin_opinion?`<p>平台处理意见：${e(r.admin_opinion)}</p>`:''}
 </div>`;
}
export function orderRow(o){
 const p=S.product(o.product_id),buyer=o.buyer_id===S.currentUser,r=S.db.refunds.find(r=>r.order_id===o.order_id);
 const clock=S.db.deadlines?.find(d=>d.order_id===o.order_id);
 const pending=openRefunds.includes(r?.refund_status),held=o.fulfillment_hold===1;
 let actions=`<button class="secondary" data-action="order-detail" data-id="${o.order_id}">订单详情与记录</button>`;
 if(p)actions+=`<button class="secondary" data-action="contact" data-product="${o.product_id}" data-id="${buyer?p.seller_id:o.buyer_id}">联系${buyer?'卖家':'买家'}</button>`;
 if(buyer&&o.order_status==='待付款')actions+=`<button class="secondary" data-action="cancel" data-id="${o.order_id}">取消</button><button class="primary" data-action="pay" data-id="${o.order_id}">模拟付款</button>`;
 if(!held&&!pending){
  if(!buyer&&o.order_status==='待交付'&&!Number(clock?.overdue))actions+=`<button class="primary" data-action="ship" data-id="${o.order_id}">${o.delivery_method==='自提'?'已交给买家':'填写发货信息'}</button>`;
  if(buyer&&o.order_status==='待收货')actions+=`<button class="primary" data-action="receive" data-id="${o.order_id}">${o.delivery_method==='自提'?'确认已收到自提物品':'确认收货'}</button>`;
 }
 if(buyer&&!(clock?.stage==='售后申请'&&Number(clock.overdue))&&['待交付','待收货','已完成'].includes(o.order_status)&&(!r||['已拒绝','已撤回'].includes(r.refund_status))&&!r?.returned_at)
  actions+=button('refund',o.order_id,r?'补充后重新申请售后':'申请售后');
 if(r){
  if(!buyer&&['待处理','已同意'].includes(r.refund_status))actions+=button('reject',r.refund_id,'拒绝并说明原因')+button('agree',r.refund_id,r.refund_type==='退货退款'?'同意退货':'同意仅退款',true);
  if(buyer&&['待处理','已拒绝','待退回'].includes(r.refund_status)&&!r.returned_at)actions+=button('withdraw',r.refund_id,'撤回申请');
  if(buyer&&r.refund_status==='待退回')actions+=button('return',r.refund_id,'提交退回信息',true);
  if(!buyer&&r.refund_status==='待收退货')actions+=button('confirm-return',r.refund_id,'已收回退货，确认退款',true);
  if(!(r.returned_at&&r.refund_status==='已拒绝')&&!['待仲裁','已撤回','退款成功'].includes(r.refund_status))actions+=button('escalate',r.refund_id,'请求平台核对');
 }
 if(o.order_status==='已完成'&&!pending&&!S.db.reviews.some(r=>r.order_id===o.order_id&&r.reviewer_id===S.currentUser))actions+=`<button class="secondary" data-action="review" data-id="${o.order_id}">写评价</button>`;
 const label=o.order_status==='待收货'&&o.delivery_method==='自提'?'待确认自提':o.order_status;
 return `<article class="order-row" data-order="${o.order_id}"><img src="${e(S.orderImage(o))}" alt="${e(o.snapshot_title)}下单图片"><div><div class="small">订单 #${o.order_id} · ${e(o.created_at)}</div><h3>${e(o.snapshot_title)}</h3><div class="small">${buyer?'卖家':'买家'}：${e(S.user(buyer?p?.seller_id:o.buyer_id)?.nickname||'交易用户')} · ${e(o.delivery_method)}</div>${status(label)}
  ${held?`<p class="hold-notice">暂停履约：${e(o.hold_reason)}。可申请售后或请求平台核对。</p>`:''}
  ${o.order_status==='待付款'?deadline(o):''}${clock?`<p class="hint">${e(clock.stage)}截止 · ${e(clock.due_at)}（北京时间）${clock.stage==="交付"?"，逾期自动退款":clock.stage==="快递签收"?"，无争议时逾期自动完成":""}</p>`:""}${afterSale(r)}</div><div class="order-price"><span class="price"><small>¥</small>${money(o.deal_price_cents+o.shipping_fee_cents)}</span><div class="order-actions">${actions}</div></div></article>`;
}
function timeline(rows){
 return rows.length?`<ol class="order-timeline">${rows.map(x=>`<li><time>${e(x.created_at)}</time><b>${e(x.actor_name)} · ${e(x.actor_role==='ADMIN'?'平台':x.actor_role==='SYSTEM'?'系统':'交易方')}</b><p>${e(x.detail)}</p><small>${e(x.from_status||'创建')} → ${e(x.to_status)}</small></li>`).join('')}</ol>`:'<p class="small">这是升级前的历史订单；此前未记录的操作无法还原。</p>';
}
async function loadTimeline(id,admin,seq){
 try{const rows=await S.orderEvents(id,admin);if(seq===detailSequence&&document.querySelector('#order-timeline')?.dataset.id===String(id))document.querySelector('#order-timeline').innerHTML=timeline(rows);}
 catch(err){if(seq===detailSequence&&document.querySelector('#order-timeline'))document.querySelector('#order-timeline').textContent=err.message;}
}
export function orderDetail(id){
 const o=order(id);if(!o)return toast('订单已更新，请刷新后重试');
 const seq=++detailSequence;
 modal('订单 #'+id,`<div class="order-snapshot"><img src="${e(S.orderImage(o))}" alt="下单时商品图片"><div><h3>${e(o.snapshot_title)}</h3><p>${e(o.snapshot_description||'升级前订单未保存完整描述')}</p></div></div><div class="info-list"><p><b>订单状态</b>${status(o.order_status)}</p><p><b>成交金额</b>¥${money(o.deal_price_cents)} + 运费 ¥${money(o.shipping_fee_cents)}</p><p><b>交付方式</b>${e(o.delivery_method)}</p><p><b>创建时间</b>${e(o.created_at)}</p>${o.order_status==='待付款'?deadline(o):''}${o.hold_reason?`<p class="hold-notice">${e(o.hold_reason)}</p>`:''}${o.delivery_method==='快递'?`<p><b>收货人</b>${e(o.recipient_name)} · ${e(o.recipient_phone)}</p><p><b>地址快照</b>${e(o.recipient_address)}</p><p><b>物流信息</b>${e(o.carrier||'尚未发货')} ${e(o.tracking_no||'')}</p>`:'<p>双方通过聊天协商时间地点；卖家标记交付后，买家确认收到才能完成交易。</p>'}</div>${afterSale(S.db.refunds.find(r=>r.order_id===o.order_id))}<h3>操作记录</h3><div id="order-timeline" data-id="${id}">正在读取…</div><h3>双方评价</h3>${S.db.reviews.filter(r=>r.order_id===o.order_id).map(r=>`<div class="review"><b>${e(S.user(r.reviewer_id)?.nickname)}</b><p>${e(r.content)}</p><span class="small">${e(r.created_at)}</span></div>`).join('')||'<p class="small">暂时没有评价。</p>'}`);
 loadTimeline(id,false,seq);
}
export function admin(){
 document.querySelector('#app').innerHTML=`<div class="page-title"><div><h1>管理后台</h1><p>待审商品 ${S.db.products.length} · 待处理举报 ${S.db.reports.filter(r=>r.report_status==='待处理').length} · 待仲裁 ${S.db.refunds.filter(r=>r.refund_status==='待仲裁').length} · 暂停履约 ${S.db.held_orders?.length||0}</p></div><button class="secondary" data-business="refresh">刷新待办</button></div><div class="two-column"><section class="panel"><h3>待审核商品</h3>${S.db.products.map(p=>`<article class="admin-item"><div><span class="small">商品 #${p.product_id} · ${e(p.seller_nickname)}</span><h3>${e(p.title)}</h3><p class="small">${e(p.description)}</p><a class="inline-link" target="_blank" rel="noopener" href="/item/${p.product_id}">查看详情与图片</a></div><div class="order-actions"><button class="secondary" data-action="audit-reject" data-id="${p.product_id}">驳回</button><button class="primary" data-action="audit-pass" data-id="${p.product_id}">通过</button></div></article>`).join('')||empty('待审核商品已全部处理。')}</section><section class="panel"><h3>商品举报</h3>${[...S.db.reports].sort((a,b)=>Number(b.report_status==='待处理')-Number(a.report_status==='待处理')).map(r=>`<article class="admin-item"><div><span class="small">举报 #${r.report_id} · 商品 #${r.product_id}</span><h3>${e(r.product_title)}</h3><p>${e(r.reason)}</p>${status(r.report_status)}<p class="small">${e(r.handle_note||'等待处理')}</p></div>${r.report_status==='待处理'?`<div class="order-actions"><button class="secondary" data-action="report-dismiss" data-id="${r.report_id}">不成立</button><button class="primary" data-action="report-uphold" data-id="${r.report_id}">成立并下架</button></div>`:''}</article>`).join('')||empty('暂时没有举报。')}</section></div>
 <section class="panel workflow-panel"><h3>暂停履约订单</h3><p class="small">先核对举报、交易记录及物品处置，再决定继续本单或退款关闭。恢复本单不会解除商品停止公开销售的限制。</p>${(S.db.held_orders||[]).map(o=>`<article class="admin-item"><div><b>订单 #${o.order_id} · ${e(o.snapshot_title)}</b><p>${e(o.buyer_nickname)} → ${e(o.seller_nickname)} · ${status(o.order_status)} · ¥${money(o.total_cents)}</p><p>${e(o.hold_reason)}</p></div><div class="order-actions">${button('admin-events',o.order_id,'核对操作记录')}${button('resume',o.order_id,'核实后恢复本单')}${button('hold-refund',o.order_id,'核实后退款关闭')}</div></article>`).join('')||empty('没有暂停履约的订单。')}</section>
 <section class="panel workflow-panel"><h3>售后与平台核对</h3>${[...S.db.refunds].sort((a,b)=>Number(b.refund_status==='待仲裁')-Number(a.refund_status==='待仲裁')||b.refund_id-a.refund_id).map(r=>`<article class="admin-item"><div><b>订单 #${r.order_id} · ¥${money(r.total_cents)}</b>${afterSale(r)}</div><div class="order-actions">${button('admin-events',r.order_id,'核对操作记录')}${r.refund_status==='待仲裁'?(r.returned_at?button('deny-return',r.refund_id,'终审认定未退回'):'')+button('arbitrate-reject',r.refund_id,r.returned_at?'要求补充凭证':'拒绝并说明原因')+button('arbitrate-agree',r.refund_id,r.refund_type==='退货退款'&&!r.returned_at?'同意退货，等待退回':'核实物品处置后退款',true):''}</div></article>`).join('')||empty('暂无售后记录。')}<p class="hint">课程演示使用模拟付款与退款；处理结果、原因和操作人会写入数据库。</p></section>`;
}
function form(kind,id,title,body,submit='提交'){
 modal(title,`<form id="business-form" data-kind="${kind}" data-reason="${e(refund(id)?.reason||'')}" data-type="${e(refund(id)?.refund_type||'')}" data-id="${id}">${body}<div class="form-actions"><button class="secondary" type="button" data-action="close">取消</button><button class="primary">${submit}</button></div></form>`);
}
document.addEventListener('click',async event=>{
 const el=event.target.closest('[data-business]');if(!el||el.disabled)return;
 const kind=el.dataset.business,id=Number(el.dataset.id);el.disabled=true;
 try{
  if(kind==='refresh'){await S.refresh();return refreshView();}
  if(kind==='admin-events'){const seq=++detailSequence;modal('订单 #'+id+' 操作记录',`<div id="order-timeline" data-id="${id}">正在读取…</div>`);return loadTimeline(id,true,seq);}
  if(kind==='refund'){
   const o=order(id),r=S.db.refunds.find(x=>x.order_id===id);
   return form(kind,id,'申请售后',`<p class="small">订单 #${id} · ${e(o.snapshot_title)} · 全额 ¥${money(o.deal_price_cents+o.shipping_fee_cents)}</p><div class="field"><label for="refund-type">售后类型</label><select id="refund-type" name="refund_type"><option>仅退款</option>${o.order_status!=='待交付'?'<option>退货退款</option>':''}</select></div><p class="small">仅退款需双方确认物品处理；退货退款须先提交退回信息，再由卖家确认收回。存在争议可请求平台核对。</p><div class="field"><label for="business-note">原因与补充说明</label><textarea id="business-note" name="note" required maxlength="500">${e(r?.reason||'')}</textarea></div>`);
  }
  if(kind==='return')return form(kind,id,'提交退回信息',`<p class="small">请先通过聊天与卖家确认退回地址或当面交接地点，真实退回物品后填写。</p><div class="field"><label for="return-method">退回方式</label><select id="return-method" name="return_method"><option>快递</option><option>自提</option></select></div><div id="return-express"><div class="field"><label for="return-carrier">快递公司</label><input id="return-carrier" name="carrier" required minlength="2" maxlength="40"></div><div class="field"><label for="return-tracking">退回单号</label><input id="return-tracking" name="tracking_no" required minlength="6" maxlength="40" pattern="[A-Za-z0-9-]{6,40}"></div></div>${noteField('退回补充说明',false)}`);
  const definitions={
   agree:['同意售后',`核实申请后提交。${refund(id)?.refund_type==='退货退款'?'同意后等待买家退回，不会立即退款。':'同意后本单退款关闭，商品保持下架，由卖家核对后重新上架。'}`,false],
   reject:['拒绝售后','请说明可以核对的具体原因，买家可以补充后重新申请或请求平台核对。',true],
   escalate:['请求平台核对','说明双方分歧、当前物品位置及已经协商的情况。',true],
   withdraw:['撤回售后','撤回后恢复原订单流程；如有商品问题导致的履约暂停，仍需平台处理。',false],
   'confirm-return':['确认收回退货','确认已经收回物品并完成核对。提交后订单全额退款关闭，商品保持下架。',false],
   resume:['恢复本单履约','请核实商品问题已经处理、本单可以继续履约，并说明核对依据。进行中的售后应先处理。',true],
   'hold-refund':['退款关闭本单','先核实是否已交付、物品如何处置以及双方意见。填写依据后提交，订单将全额退款关闭。',true],
   'deny-return':['终审认定未退回','仅在核实退回凭证无效、买家未退回物品后使用。本次售后将终结，原交易继续，不能再次申请平台核对。请填写裁决依据。',true],
   'arbitrate-agree':['平台同意售后','未退回物品的退货退款将进入待退回；已提交退回或仅退款申请，必须核实物品处置和双方情况后再确认退款。',true],
   'arbitrate-reject':['平台拒绝售后','记录核对事实和拒绝依据，交易双方均可查看处理结果。',true],
   withdrawListing:['下架商品','暂停公开销售，保留商品和交易记录。没有进行中的交易时才可以下架。',false],
   relist:['重新上架','请先核对成色、功能和当前库存。审核通过且没有有效订单的商品才可重新上架。',false]
  };
  const d=definitions[kind];if(d)form(kind,id,d[0],`<p class="small">${d[1]}</p>${d[2]?noteField():''}`,'确认提交');
 }catch(err){toast(err.message);}finally{el.disabled=false;}
});
document.addEventListener('change',event=>{
 if(event.target.id!=='return-method')return;
 const express=event.target.value==='快递',box=document.querySelector('#return-express');box.hidden=!express;
 box.querySelectorAll('input').forEach(x=>{x.required=express;});
});
document.addEventListener('submit',async event=>{
 const f=event.target;if(f.id!=='business-form')return;
 event.preventDefault();event.stopImmediatePropagation();
 const values=Object.fromEntries(new FormData(f)),id=Number(f.dataset.id),kind=f.dataset.kind,btn=f.querySelector('button.primary');
 if(btn.disabled)return;btn.disabled=true;
 try{
  const note=(values.note||'').trim();
  if(kind==='refund')await S.requestRefund(id,note,values.refund_type);
  else if(kind==='agree'||kind==='reject')await S.decideRefund(id,kind==='agree',note,f.dataset.reason,f.dataset.type);
  else if(kind==='return'){if(values.return_method==='快递')validateTracking(values);await S.returnGoods(id,{...values,note});}
  else if(['withdraw','escalate','confirm-return'].includes(kind))await S.refundAction(id,kind,note);
  else if(kind==='deny-return')await S.denyReturn(id,note);
  else if(kind.startsWith('arbitrate-'))await S.arbitrate(id,kind==='arbitrate-agree',note);
  else if(kind==='resume'||kind==='hold-refund')await S.resolveHold(id,kind==='resume'?'resume':'refund',note);
  else if(kind==='withdrawListing'||kind==='relist')await S.listing(id,kind==='relist'?'relist':'withdraw');
  close();refreshView();toast('处理结果已保存');
 }catch(err){error(err.message);}finally{btn.disabled=false;}
});
export function validatePhone(value){if(!/^\+?[\d -]+$/.test(value)||value.replace(/\D/g,'').length<7||value.replace(/\D/g,'').length>15||value.length>24)throw new Error('请填写有效收货电话，支持 7—15 位数字。');}
export function validateTracking(values){if((values.carrier||'').trim().length<2||!/[A-Za-z0-9]/.test(values.tracking_no||'')||!/^[A-Za-z0-9-]{6,40}$/.test(values.tracking_no||''))throw new Error('请填写快递公司和 6—40 位字母、数字或连字符组成的单号。');}
export async function filesToDataURLs(files){
 if(files.length>4)throw new Error('最多选择 4 张图片。');
 return Promise.all(files.map(async file=>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1024*1024||file.size===0)throw new Error('仅支持 1MB 以内的 PNG、JPEG、WebP 图片。');
  const src=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('图片读取失败'));r.readAsDataURL(file);});
  const img=new Image();img.src=src;try{await img.decode();}catch{throw new Error('图片内容损坏，无法读取，请重新选择。');}
  if(img.width>8192||img.height>8192||img.width*img.height>16000000)throw new Error('图片像素过大，请缩小至 1600 万像素以内。');
  return src;
 }));
}
setInterval(()=>{
 document.querySelectorAll('[data-deadline]').forEach(el=>{
  const end=Date.parse(el.dataset.deadline.replace(' ','T')+'+08:00'),seconds=Math.max(0,Math.ceil((end-Date.now())/1000));
  if(Number.isFinite(seconds))el.textContent=seconds?`剩余付款时间 ${Math.floor(seconds/60)}分${String(seconds%60).padStart(2,'0')}秒 · 截止 ${el.dataset.deadline}`:'付款已超时，正在更新订单状态…';
 });
},1000);
setInterval(async()=>{
 if(polling||document.hidden||(S.account?.role!=='ADMIN'&&!['#profile/orders','#profile/sold','#orders'].includes(location.hash))||document.querySelector('#modal')?.open||!S.account?.role)return;
 polling=true;const uid=S.currentUser,role=S.account.role,url=location.href,previous=JSON.stringify([S.db.orders,S.db.refunds,S.db.held_orders,S.db.products,S.db.reports,S.db.offers,S.db.deadlines]);
 try{await S.refresh();if(uid===S.currentUser&&role===S.account?.role&&url===location.href&&!document.querySelector('#modal')?.open&&previous!==JSON.stringify([S.db.orders,S.db.refunds,S.db.held_orders,S.db.products,S.db.reports,S.db.offers,S.db.deadlines]))refreshView();}
 catch{}finally{polling=false;}
},4000);
