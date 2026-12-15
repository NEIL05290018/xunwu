import * as S from './store.js';
import {escape as e,money,empty,toast} from './ui.js';

let owner=0,active=null,summaries=[],generation=0,listMarkup='',pollBusy=false;
const messages=new Map(),drafts=new Map(),acknowledged=new Map();
const visible=()=>S.account?.role==='USER'&&location.hash==='#messages'&&!!document.querySelector('#chat-body');
function resetOwner(){
 if(owner===S.currentUser)return;
 owner=S.currentUser;active=null;summaries=[];contexts.clear();messages.clear();drafts.clear();acknowledged.clear();generation++;
}
function badge(){
 const link=document.querySelector('#nav a[href="/#messages"]');if(!link)return;
 let count=link.querySelector('.unread-badge');
 if(!count){count=document.createElement('span');count.className='unread-badge';count.setAttribute('aria-hidden','true');link.append(count);}
 const total=summaries.reduce((n,c)=>n+c.unread_count,0);count.textContent=total>99?'99+':String(total);count.hidden=!total;
}
function sidebar(){
 const host=document.querySelector('#chat-list');if(!host)return;
 const markup=summaries.map(c=>`<button class="chat-person ${c.conversation_id===active?'active':''}" data-chat-id="${c.conversation_id}" data-id="${c.conversation_id}" aria-pressed="${c.conversation_id===active}"><b>${e(c.peer_nickname)}</b>${c.unread_count?`<span class="unread-badge">${c.unread_count}</span>`:''}<p>${e(c.last_content||'开始聊聊吧')}</p></button>`).join('')||'<p class="small">还没有会话。可以从商品详情联系卖家。</p>';
 if(markup!==listMarkup){host.innerHTML=markup;listMarkup=markup;}
}
const contexts=new Map();
export function pinned(){
 const host=document.querySelector('#deal-strip'),peer=summaries.find(c=>c.conversation_id===active);
 if(!host||!peer)return;
 const cards=(messages.get(active)||[]).filter(m=>m.message_type==='PRODUCT');
 const msg=cards.findLast(m=>m.product_id===contexts.get(active))||cards.at(-1);
 if(!msg){host.hidden=true;delete host.dataset.product;return;}
 const pid=msg.product_id,p=S.product(pid),seller=p?.seller_id===owner,buyer=seller?peer.peer_id:owner;
 host.dataset.product=pid;
 const current=S.db.current_item?.find(item=>item.product_id===pid);
 const order=current?(current.buyer_id===buyer?current:null):S.db.orders.filter(o=>o.product_id===pid&&o.buyer_id===buyer&&o.order_status!=='已取消').sort((a,b)=>b.order_id-a.order_id)[0];
 const offer=S.db.offers?.find(o=>o.product_id===pid&&o.buyer_id===buyer&&o.state==='已接受');
 const pending=S.db.offers?.find(o=>o.product_id===pid&&o.buyer_id===buyer&&o.state==='待答复');
 const decide=(action,label)=>`<button class="secondary" data-action="chat-${action}" data-id="${pending.offer_id}">${label}</button>`;
 const button=(action,label,cls='secondary')=>`<button type="button" class="${cls}" data-action="${action}" data-id="${pid}" data-conversation="${active}" data-offer="${offer?.offer_id||0}" data-price="${offer?.bid_cents||0}">${label}</button>`;
 const available=(current||p)?.product_status==='在售';
 const options=[...new Map(cards.map(m=>[m.product_id,m.snapshot_title])).entries()];
 const html=`<div class="deal-copy"><a target="_blank" rel="noopener" href="/item/${pid}"><img src="${e(S.image(pid))}" alt=""></a><div>
  ${options.length>1?`<select aria-label="当前咨询商品" id="chat-item">${options.map(([k,t])=>`<option value="${k}" ${k===pid?'selected':''}>${e(t)}</option>`).join('')}</select>`:`<b>${e(msg.snapshot_title)}</b>`}
  <div>${offer?`<mark>专拍价 ¥${money(offer.bid_cents)}</mark> <small>有效至 ${e(offer.expires_at)}</small> <del>¥${money(current?.price_cents||p?.price_cents||msg.snapshot_price_cents)}</del>`:`<strong>¥${money(current?.price_cents||p?.price_cents||msg.snapshot_price_cents)}</strong>`}${pending?` <mark>买家出价 ¥${money(pending.bid_cents)}</mark>`:""}</div></div></div>
  <div class="deal-ops">${!available?(order?`<button class="primary" data-action="jump-order" data-id="${order.order_id}">${e(order.order_status)} · 查看订单</button>`:'暂不可购买'):seller?
    (pending?decide('accept','接受')+decide('reject','拒绝'):'')+(offer?button('cancel-private','取消专拍价'):'')+button('private',offer?'修改专拍价':'设置专拍价','primary'):
    (pending?decide('withdraw','撤回出价'):offer?'':button('bid','出价议价'))+button('buy',offer?'按专拍价购买':'立即购买','primary')}</div>`;
 if(host.dataset.key!==html){host.innerHTML=html;host.dataset.key=html;}
 host.hidden=false;
}
document.addEventListener('change',event=>{
 if(event.target.id==='chat-item'){contexts.set(active,Number(event.target.value));history.replaceState({chat:active,item:contexts.get(active)},'');pinned();}
});


function bubble(message){
 const content=message.message_type==='PRODUCT'
  ?`<a class="chat-product" target="_blank" rel="noopener" href="/item/${Number(message.product_id)}"><span>咨询商品</span><b>${e(message.snapshot_title)}</b><strong>¥${money(message.snapshot_price_cents)}</strong><span>查看商品详情 ›</span></a>`
  :`${message.product_id?`<a class="small" href="/item/${Number(message.product_id)}" target="_blank" rel="noopener">关于 · ${e(message.snapshot_title)}</a>`:''}<p>${e(message.content)}</p>`;
 return `<div class="bubble ${message.sender_id===owner?'mine':''}" data-message-id="${message.message_id}"><time>${message.sender_id===owner?'我':e(summaries.find(c=>c.conversation_id===active)?.peer_nickname||'对方')} · ${e(message.sent_at)}</time>${content}</div>`;
}
function health(text){const host=document.querySelector('#chat-health');if(host)host.textContent=text;}
async function pullList(){
 const user=owner,result=await S.chatSummaries();
 if(user!==S.currentUser||S.account?.role!=='USER')return;
 summaries=result;badge();if(visible())sidebar();
}
async function readVisible(){
 if(!visible()||document.hidden||!active)return;
 const log=document.querySelector('.chat-log');if(!log||log.scrollHeight-log.scrollTop-log.clientHeight>90)return;
 const id=active,user=owner,version=generation,last=messages.get(id)?.at(-1)?.message_id||0;
 if(last<=(acknowledged.get(id)||0))return;
 await S.chatRead(id,last);if(user!==S.currentUser||version!==generation||id!==active)return;acknowledged.set(id,last);
 summaries=summaries.map(c=>c.conversation_id===id?{...c,unread_count:0}:c);sidebar();badge();
}
async function pullMessages(forceBottom=false){
 if(!visible()||!active)return;
 const id=active,version=generation,user=owner;
 const old=messages.get(id)||[],after=old.at(-1)?.message_id||0;
 const rows=await S.chatMessages(id,after);
 if(version!==generation||id!==active||user!==S.currentUser||!visible())return;
 const log=document.querySelector('.chat-log');
 const bottom=forceBottom||log.scrollHeight-log.scrollTop-log.clientHeight<90;
 const current=messages.get(id)||[],known=new Set(current.map(m=>m.message_id)),fresh=rows.filter(m=>!known.has(m.message_id));
 if(fresh.length){messages.set(id,[...current,...fresh]);log.insertAdjacentHTML('beforeend',fresh.map(bubble).join(''));}
 if(bottom)log.scrollTop=log.scrollHeight;
 else if(fresh.length)document.querySelector('#chat-new').hidden=false;
 if((messages.get(id)||[]).some(m=>m.message_type==='PRODUCT')){
   await S.refreshDeals(contexts.get(id)||(messages.get(id)||[]).findLast(m=>m.message_type==='PRODUCT')?.product_id);
   if(version!==generation||id!==active||user!==S.currentUser||!visible())return;
 }
 pinned();if(bottom)log.scrollTop=log.scrollHeight;
 health('消息自动更新中');await readVisible();
}
async function choose(id){
 if(!visible())return;
 if(active){const input=document.querySelector('#chat-form input');if(input)drafts.set(active,input.value);}
 active=id;generation++;history.replaceState({chat:id,item:contexts.get(id)},'');
 const peer=summaries.find(c=>c.conversation_id===id),body=document.querySelector('#chat-body');
 if(!peer){body.innerHTML=empty('从商品详情联系卖家，开始沟通。');return;}
 const cached=messages.get(id)||[];
 body.innerHTML=`<div class="chat-header">${e(peer.peer_nickname)}<p class="small">商品与交付信息以双方确认及订单记录为准</p></div><div id="deal-strip" hidden></div><div class="chat-log" aria-live="polite" aria-label="聊天记录">${cached.map(bubble).join('')}</div><button type="button" id="chat-new" class="secondary" hidden>有新消息，点击查看</button><form id="chat-form" class="chat-compose"><input name="content" aria-label="消息内容" placeholder="沟通商品、成色与交付安排" required maxlength="500" autocomplete="off"><button class="primary">发送消息</button></form>`;
 body.querySelector('input').value=drafts.get(id)||'';
 const log=body.querySelector('.chat-log');log.scrollTop=log.scrollHeight;
 log.addEventListener('scroll',()=>{readVisible().catch(()=>{});});sidebar();
 await pullMessages(true);
}
export async function open(preferred=null,pid=0){
 resetOwner();generation++;if(preferred&&pid)contexts.set(preferred,pid);
 const user=owner;
 document.querySelector('#app').innerHTML=`<div class="page-title"><div><h1>消息</h1><p>在商品卡片中议价、设置专拍价或下单。</p></div><div class="row"><button class="secondary" data-action="updates">交易通知</button><button class="secondary" id="chat-refresh">刷新消息</button></div></div><p id="chat-health" class="small" role="status">正在读取消息…</p><div class="panel chat"><aside class="chat-sidebar" id="chat-list"></aside><section class="chat-main" id="chat-body"></section></div>`;
 listMarkup='';
 try{
  await pullList();if(user!==S.currentUser||!visible())return;
  const selected=summaries.some(c=>c.conversation_id===preferred)?preferred:
   summaries.some(c=>c.conversation_id===active)?active:summaries[0]?.conversation_id;
  await choose(selected||null);
 }catch(error){health(error.message);}
}
document.addEventListener('click',async event=>{
 const peer=event.target.closest('[data-chat-id]');
 if(peer){event.preventDefault();await choose(Number(peer.dataset.chatId)).catch(err=>health(err.message));}
 if(event.target.closest('#chat-refresh')){
  try{await pullList();await S.refresh();await pullMessages();}catch(error){health(error.message);}
 }
 if(event.target.closest('#chat-new')){
  const log=document.querySelector('.chat-log');log.scrollTop=log.scrollHeight;
  document.querySelector('#chat-new').hidden=true;readVisible().catch(()=>{});
 }
});
document.addEventListener('submit',async event=>{
 const form=event.target;if(form.id!=='chat-form')return;
 event.preventDefault();event.stopImmediatePropagation();
 const input=form.querySelector('input'),button=form.querySelector('button'),raw=input.value,content=raw.trim();
 if(button.disabled||!content)return;
 button.disabled=true;const id=active,user=owner;
 try{
  await S.chatSend(id,content,document.querySelector('#deal-strip:not([hidden])')?.dataset.product);
  if(user===S.currentUser&&id===active&&visible()&&form.isConnected){
   if(input.value===raw){input.value='';drafts.set(id,'');}
   await pullMessages(true);input.focus();
  }
  await pullList();
 }catch(error){health(error.message);toast(error.message);}
 finally{if(button.isConnected)button.disabled=false;}
});
setInterval(async()=>{
 if(pollBusy||document.hidden||S.account?.role!=='USER')return;
 resetOwner();pollBusy=true;
 try{await pullList();if(visible())await pullMessages();}
 catch(error){if(visible())health(error.message);}
 finally{pollBusy=false;}
},4000);
