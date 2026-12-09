import * as S from './store.js';
import {escape as e,money,empty,toast} from './ui.js';

let owner=0,active=null,summaries=[],generation=0,listMarkup='',pollBusy=false;
const messages=new Map(),drafts=new Map(),acknowledged=new Map();
const visible=()=>S.account?.role==='USER'&&location.hash==='#messages'&&!!document.querySelector('#chat-body');
function resetOwner(){
 if(owner===S.currentUser)return;
 owner=S.currentUser;active=null;summaries=[];messages.clear();drafts.clear();acknowledged.clear();generation++;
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
function bubble(message){
 const content=message.message_type==='PRODUCT'
  ?`<a class="chat-product" href="/item/${Number(message.product_id)}"><span>咨询商品</span><b>${e(message.snapshot_title)}</b><strong>¥${money(message.snapshot_price_cents)}</strong><span>查看商品详情 ›</span></a>`
  :`<p>${e(message.content)}</p>`;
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
 health('消息自动更新中');await readVisible();
}
async function choose(id){
 if(!visible())return;
 if(active){const input=document.querySelector('#chat-form input');if(input)drafts.set(active,input.value);}
 active=id;generation++;
 const peer=summaries.find(c=>c.conversation_id===id),body=document.querySelector('#chat-body');
 if(!peer){body.innerHTML=empty('从商品详情联系卖家，开始沟通。');return;}
 const cached=messages.get(id)||[];
 body.innerHTML=`<div class="chat-header">${e(peer.peer_nickname)}<p class="small">商品与交付信息以双方确认及订单记录为准</p></div><div class="chat-log" aria-live="polite" aria-label="聊天记录">${cached.map(bubble).join('')}</div><button type="button" id="chat-new" class="secondary" hidden>有新消息，点击查看</button><form id="chat-form" class="chat-compose"><input name="content" aria-label="消息内容" placeholder="沟通商品、成色与交付安排" required maxlength="500" autocomplete="off"><button class="primary">发送消息</button></form>`;
 body.querySelector('input').value=drafts.get(id)||'';
 const log=body.querySelector('.chat-log');log.scrollTop=log.scrollHeight;
 log.addEventListener('scroll',()=>{readVisible().catch(()=>{});});sidebar();
 await pullMessages(true);
}
export async function open(preferred=null){
 resetOwner();generation++;
 const user=owner;
 document.querySelector('#app').innerHTML=`<div class="page-title"><div><h1>消息</h1><p>围绕商品沟通，确认交付与售后安排。</p></div><button class="secondary" id="chat-refresh">刷新消息</button></div><p id="chat-health" class="small" role="status">正在读取消息…</p><div class="panel chat"><aside class="chat-sidebar" id="chat-list"></aside><section class="chat-main" id="chat-body"></section></div>`;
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
  try{await pullList();await pullMessages();}catch(error){health(error.message);}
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
  await S.chatSend(id,content);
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
