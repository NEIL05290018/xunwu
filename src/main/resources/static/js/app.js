import * as S from './store.js';
import * as B from './business-ui.js';
import * as Chats from './chat.js';
import {ALL, categoryOptions, productCard, marketView, itemView, itemBackLink} from './catalog-ui.js';
import {escape as e,money,icon,status,empty,toast,modal,close,error} from './ui.js';

const app=document.querySelector('#app');
let categoryGroups=[];
const marketFilters=history.state?.marketFilters ?? {};
let {category=ALL,query='',sort='default',pickup=false,minPrice='',maxPrice=''}=marketFilters;
let focusOrder=0;
let selectedChat=null,orderTab='全部',orderRole='buy',uploadImages=[],pendingDelete=[];
let searchSequence=0,detailPhotoIndex=0,renderedPath='';

const title=(heading,desc,extra='')=>`<div class="page-title"><div><h1>${heading}</h1>${desc?`<p>${desc}</p>`:''}</div>${extra}</div>`;
const field=(name,label,value='',type='text',extra='')=>`<div class="field ${extra}"><label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" type="${type}" value="${e(value)}" required maxlength="${type==='email'?120:80}"></div>`;
const addressOptions=()=>S.db.addresses.filter(a=>a.user_id===S.currentUser).map(a=>`<option value="${a.address_id}">${e(a.recipient_name+' · '+a.detail_address)}</option>`).join('');
const findOrder=id=>S.db.orders.find(o=>o.order_id===Number(id));

const initialFeed=()=>({path:'',low:'',high:'',onlyPickup:false,order:'default',open:false});
let feed=history.state?.homeFeed??initialFeed(),feedProducts=[];

function updateFeed(){
 const host=app.querySelector('#finds.feed');
 if(!host)return;
 // 结果只有一行时也给当前视口留足高度，防止浏览器自动向上滚动。
 host.style.minHeight=Math.max(0,innerHeight-host.getBoundingClientRect().top)+'px';
 const tabs=[...host.querySelectorAll('[data-action="feed-tab"]')];
 if(!tabs.some(b=>b.dataset.value===feed.path))feed.path='';
 for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.value===feed.path));
 const form=host.querySelector('#search-form');
 form.elements.minPrice.value=feed.low;
 form.elements.maxPrice.value=feed.high;
 host.querySelector('#pickup-filter').checked=feed.onlyPickup;
 host.querySelector('#sort-filter').value=feed.order;
 host.classList.toggle('tools-open',feed.open);
 const toggle=host.querySelector('.filter-switch');
 toggle.setAttribute('aria-expanded',String(feed.open));
 toggle.classList.toggle('applied',!!(feed.low||feed.high||feed.onlyPickup||feed.order!=='default'));
 const rows=feedProducts.filter(p=>
  (!feed.path||p.category===feed.path||p.category.startsWith(feed.path+'/'))&&
  (!feed.onlyPickup||p.support_pickup)&&
  (feed.low===''||p.price_cents>=Math.round(Number(feed.low)*100))&&
  (feed.high===''||p.price_cents<=Math.round(Number(feed.high)*100)));
 if(feed.order==='low')rows.sort((a,b)=>a.price_cents-b.price_cents);
 if(feed.order==='high')rows.sort((a,b)=>b.price_cents-a.price_cents);
 if(feed.order==='new')rows.sort((a,b)=>b.product_id-a.product_id);
 host.querySelector('.product-grid').innerHTML=rows.map(productCard).join('')||
  empty('当前条件下没有商品。','<button class="secondary" data-action="feed-clear">清除筛选</button>');
 host.querySelector('.feed-count').textContent=rows.length+' 件';
 history.replaceState({...history.state,homeFeed:feed},'');
}


function showResults(){
 const state={marketFilters:{category,query,sort,pickup,minPrice,maxPrice}};
 const target=category===ALL&&!query&&!pickup&&!minPrice&&!maxPrice&&sort==='default'?'discover':'search';
 history.pushState(state,'','/#'+target);
 window.scrollTo(0,0);
 return render();
}
async function discover() {
 const seq=++searchSequence,url=location.href;
 let products;
 try {
  const params={scope:'market',q:query};
  if(category!==ALL)params.category=category;
  if(minPrice!=='')params.minPrice=Math.round(Number(minPrice)*100);
  if(maxPrice!=='')params.maxPrice=Math.round(Number(maxPrice)*100);
  products=await S.searchProducts(params);
 } catch(err){if(seq===searchSequence&&url===location.href)toast(err.message);return;}
 if(seq!==searchSequence||url!==location.href||S.account?.role!=='USER')return;
 if(pickup)products=products.filter(p=>p.support_pickup);
 if(sort==='default'&&!query&&category===ALL&&!pickup&&minPrice===''&&maxPrice===''){
  const interests=new Set(products.filter(p=>S.liked(p.product_id)).map(p=>p.category.split('/')[0]));
  const score=p=>Number(interests.has(p.category.split('/')[0])&&p.seller_id!==S.currentUser);
  products.sort((a,b)=>score(b)-score(a));
 }
 if(sort==='low')products.sort((a,b)=>a.price_cents-b.price_cents);
 if(sort==='high')products.sort((a,b)=>b.price_cents-a.price_cents);
 if(sort==='new')products.sort((a,b)=>b.product_id-a.product_id);
 history.replaceState({...history.state,marketFilters:{category,query,sort,pickup,minPrice,maxPrice}},'');
 app.innerHTML=marketView(categoryGroups,{products,category,query,minPrice,maxPrice,pickup});
 document.querySelector('#sort-filter').value=sort;
 if(app.querySelector('#finds.feed')){feedProducts=products;updateFeed();}
 document.querySelector('#header-query').value=query;
 if(location.hash==='#finds')document.querySelector('#finds')?.scrollIntoView();
}

function myListings(){
 return S.db.products.filter(p=>p.seller_id===S.currentUser);
}
function myOrders(role){
 if(role==='buy')return S.db.orders.filter(o=>o.buyer_id===S.currentUser);
 const ids=new Set(myListings().map(p=>p.product_id));
 return S.db.orders.filter(o=>ids.has(o.product_id));
}
function profileHeader(active,extra=''){
 const u=S.user();
 const sections=[
  ['profile','我发布的','grid',myListings().length],
  ['profile/sold','我卖出的','box',myOrders('sell').length],
  ['profile/orders','我买到的','bag',myOrders('buy').length],
  ['profile/favorites','我的收藏','heart'],
  ['profile/address','收货地址','address']
 ];
 const label=sections.find(([path])=>path===active)[1];
 document.title=label+' · 循物';
 return `<section class="account-head">
  <div class="account-top"><span class="avatar">${e(u.nickname[0])}</span>
   <div><h1>个人中心</h1><b>${e(u.nickname)}</b></div>
   <div class="row">${extra}<button class="secondary" data-action="identity">账号与退出</button></div>
  </div>
  <nav class="account-nav" aria-label="个人中心导航">
   ${sections.map(([path,name,glyph,count])=>`<a href="/#${path}" aria-label="${name}" ${active===path?'aria-current="page"':''}>${icon(glyph)}${name}${count==null?'':`<span>${count}</span>`}</a>`).join('')}
  </nav></section>`;
}

async function favorites(){
 const url=location.href,seq=++searchSequence;
 try {
  const products=await S.joinedFavorites();
  if(seq!==searchSequence||url!==location.href||!S.account?.role)return;
  app.innerHTML=profileHeader('profile/favorites')+`<section aria-label="我的收藏"><div class="product-grid">
   ${products.map(p=>`<div>${productCard(p)}<p class="small favorite-date">收藏于 ${e(p.favorited_at)}</p></div>`).join('')||empty('还没有收藏，去发现喜欢的好物吧。')}
  </div></section>`;
 }catch(err){if(seq===searchSequence&&url===location.href)toast(err.message);}
}

const itemId=()=>location.pathname.match(/^\/item\/([0-9]+)$/)?.[1] ?? null;

async function showDetail(id){
 const admin=S.account.role==='ADMIN',seq=++searchSequence,url=location.href;
 try {
  if(Number(id)>2147483647||Number(id)<1)throw new Error('商品不存在');
  const p=admin?S.product(Number(id)):await S.joinedDetail(id);
  if(seq!==searchSequence||url!==location.href||!S.account?.role)return;
  if(!p)throw new Error('商品已处理或不存在');
  document.title=p.title+' · 循物';
  app.innerHTML=itemView(p,admin,detailPhotoIndex);
 }catch(err){
  if(seq!==searchSequence||url!==location.href||!S.account?.role)return;
  app.innerHTML=`<div class="item-breadcrumb">${itemBackLink(admin)}</div>${empty(err.message)}`;
 }
}

function selectPhoto(id,index){
 const photos=S.images(Number(id));
 if(!photos[index])return;
 detailPhotoIndex=index;
 const large=document.querySelector('#detail-photo');
 large.src=photos[index];
 large.alt=`${S.product(Number(id))?.title||'商品'}，图片 ${index+1}`;
 document.querySelector('#photo-count').textContent=`${index+1} / ${photos.length}`;
 document.querySelectorAll('[data-action="thumbnail"]').forEach(button=>
  button.setAttribute('aria-pressed',String(Number(button.dataset.index)===index)));
}

function buy(id,offer=null){
 const p=S.product(Number(id));
 if(!p||p.product_status!=='在售')throw new Error('商品当前不可购买，请刷新');
 const amount=offer?.bid_cents??p.price_cents;
 const addresses=S.db.addresses.filter(a=>a.user_id===S.currentUser);
 modal('确认订单',`<div class="checkout-item">
  <img src="${e(S.image(p.product_id))}" alt=""><div><b>${e(p.title)}</b><p class="small">${e(p.category)} · 卖家 ${e(S.user(p.seller_id)?.nickname)}</p>
  <strong>¥${money(amount)}</strong> ${offer?`<mark>专拍价</mark> <del>¥${money(p.price_cents)}</del>`:''}</div></div>
  <form id="buy-form" data-offer="${offer?.offer_id||0}" data-price="${amount}" data-id="${p.product_id}">
  <div class="field"><label for="delivery">交付方式</label><select id="delivery" name="delivery_method">
    ${p.support_pickup?'<option value="自提">自提 · 免运费</option>':''}${p.support_express?'<option value="快递">快递 · 运费 ¥6</option>':''}</select></div>
  <div id="pickup-note" class="hint">当面交付，请在聊天中约定时间与地点，验货后再确认收到。</div>
  <div class="field" id="address-field"><label for="address">快递收货地址</label>
   <select id="address" name="address_id">${addresses.length?addressOptions():'<option value="">请先添加收货地址</option>'}</select>
   <div id="address-preview"></div><button type="button" data-action="checkout-address">新增地址</button> <button type="button" data-action="checkout-address" data-value="edit">编辑地址</button> <button type="button" data-action="reload-address">刷新地址</button></div>
  <div class="checkout-line"><span>商品金额</span><b>¥${money(amount)}</b></div>
  <div class="checkout-line"><span>运费</span><b id="ship-fee"></b></div>
  <div class="checkout-line"><span>合计</span><strong class="price" id="buy-total"></strong></div>
  <div class="form-actions"><button type="button" class="secondary" data-action="close">取消</button><button class="primary">提交订单</button></div>
  <p class="small">提交后进入待付款，课程模拟交易，不会实际扣款。</p></form>`);
 if(p.support_express&&addresses.length)document.querySelector("#delivery").value="快递";
 updateDelivery();
}
function reopenCheckout(editor,selected=editor.dataset.previous){
 const pid=Number(editor.dataset.product);
 const offer=S.db.offers.find(x=>x.product_id===pid&&x.buyer_id===S.currentUser&&x.state==='已接受');
 buy(pid,offer);
 document.querySelector('#delivery').value='快递';
 if(selected)document.querySelector('#address').value=selected;
 updateDelivery();
}
function updateDelivery(){
 const f=document.querySelector('#buy-form');if(!f)return;
 const express=f.elements.delivery_method.value==='快递',address=f.elements.address_id;
 f.querySelector('#address-field').hidden=!express;address.required=express;
 f.querySelector('#pickup-note').hidden=express;
 const a=S.db.addresses.find(a=>a.address_id===Number(address.value)&&a.user_id===S.currentUser);
 f.dataset.snapshot=JSON.stringify(express&&a?[a.recipient_name,a.recipient_phone,a.detail_address]:null);
 f.querySelector('#address-preview').textContent=a?[a.recipient_name,a.recipient_phone,a.detail_address].join(' · '):'添加地址后请点刷新地址';
 f.querySelector('#ship-fee').textContent=express?'¥6':'免运费';
 f.querySelector('#buy-total').textContent='¥'+money(Number(f.dataset.price)+(express?600:0));
}


function publish(id){
 const p=id?S.product(Number(id)):null;
 if(p&&(p.seller_id!==S.currentUser||['锁定','已售'].includes(p.product_status)))return toast('该商品当前无法编辑');
 uploadImages=p?S.editableImages(p.product_id):[];
 modal(p?'编辑闲置':'发布一件闲置',`<p class="small">把成色、使用情况和瑕疵写进描述，方便买家了解。提交后进入待审核状态。</p><form id="publish-form" data-id="${p?.product_id||''}"><div class="form-grid">${field('title','商品标题',p?.title||'','text','full')}<div class="field full"><label for="description">商品描述</label><textarea id="description" name="description" required maxlength="1000" placeholder="说明成色、使用情况、配件和瑕疵">${e(p?.description||'')}</textarea></div><div class="field"><label for="price">价格（元）</label><input id="price" name="price" type="number" min="0.01" max="1000000" step="0.01" required value="${p?p.price_cents/100:''}"></div><div class="field"><label for="category">商品分类</label><select id="category" name="category">${categoryOptions(categoryGroups,p?.category)}</select></div><div class="field full"><span>交付方式（至少一种）</span><div class="row"><label class="check"><input type="checkbox" name="support_pickup" ${!p||p.support_pickup?'checked':''}>支持自提</label><label class="check"><input type="checkbox" name="support_express" ${!p||p.support_express?'checked':''}>支持快递</label></div></div><div class="field full"><label for="photo-files">商品图片（最多 4 张，每张不超过 1MB）</label><div class="upload-box"><input id="photo-files" type="file" accept="image/png,image/jpeg,image/webp" multiple><p class="small">选择新图片会替换当前图片；不选则保留原图。</p><div id="upload-preview" class="upload-preview">${uploadImages.map(src=>`<img src="${e(S.previewImage(src,p?.product_id))}" alt="商品预览">`).join('')}</div></div></div></div><div class="form-actions"><button type="button" class="secondary" data-action="close">取消</button><button class="primary" id="publish-submit">提交审核</button></div></form>`);
}
function offerPanel(){
 const mine=orderRole==='buy',rows=(S.db.offers||[]).filter(x=>(x.buyer_id===S.currentUser)===mine);
 const button=(a,id,label)=>`<button class="secondary" data-action="bid-${a}" data-id="${id}">${label}</button>`;
 return `<details class="panel" ${rows.some(x=>['待答复','已接受'].includes(x.state))?'open':''}>
 <summary>议价记录 · ${rows.length}　<button class="secondary" data-action="bid-refresh">刷新报价与订单</button></summary>
 <p class="small">出价后 24 小时内有效，不预留库存。按议价下单后报价即用完，取消不恢复。</p>
 ${rows.map(x=>{
  const b=(a,label)=>button(a,x.offer_id,label);
  let actions='';
  if(mine&&x.state==='已接受')actions+=b('buy','按议价下单');
  if(mine&&['待答复','已接受'].includes(x.state))actions+=b('withdraw','撤回报价');
  if(!mine&&x.state==='待答复')actions+=b('accept','接受报价')+b('reject','拒绝报价');
  return `<div class="review"><b>#${x.offer_id} · ${e(x.title)} · ¥${money(x.bid_cents)}</b>　${e(x.state)} ${x.order_id?'订单 #'+x.order_id:''}
  <p class="small">买家 #${x.buyer_id} · 原价 ¥${money(x.list_cents)} · 有效至 ${e(x.expires_at)}</p>${actions}</div>`;
 }).join('')}</details>`;
}

function orders(role){
 orderRole=role;
 orderTab='全部';
 const state=history.state?.orderView;
 if(!focusOrder&&state?.uid===S.currentUser&&state.role===role)orderTab=state.tab;
 const inService=new Set(S.db.refunds.filter(r=>['待处理','已同意','待退回','待收退货','待仲裁'].includes(r.refund_status)).map(r=>r.order_id));
 const matches=(o,t)=>t==='全部'||(t==='售后中'?inService.has(o.order_id):t==='暂停履约'?o.fulfillment_hold===1:o.order_status===t);
 const all=myOrders(role);
 const list=all.filter(o=>matches(o,orderTab)).sort((a,b)=>b.order_id-a.order_id);
 app.innerHTML=profileHeader(role==='sell'?'profile/sold':'profile/orders',role==='buy'?'<button class="secondary" data-action="purchases">购买记录</button>':'')+`<div class="tabs">${['全部','待付款','待交付','待收货','售后中','暂停履约','已完成','已取消','已退款'].map(t=>`<button class="tab ${orderTab===t?'active':''}" data-action="order-tab" data-value="${t}">${t} ${all.filter(o=>matches(o,t)).length}</button>`).join('')}</div>${offerPanel()}<div class="panel">${list.map(orderRow).join('')||empty('这里还没有订单。','<a href="#discover">去逛一逛</a>')}</div>`;
 if(focusOrder){
  history.replaceState({...history.state,orderView:{uid:S.currentUser,role:orderRole,tab:orderTab}},'');
  const row=app.querySelector('[data-order="'+focusOrder+'"]');
  focusOrder=0;
  if(row){row.scrollIntoView({block:'center'});row.style.outline='3px solid #ffe60f';}
 }
}
function saveOrderView(){
 history.replaceState({...history.state,orderView:{uid:S.currentUser,role:orderRole,tab:orderTab}},'');
 orders(orderRole);
}
function orderRow(o){return B.orderRow(o);}
function orderDetail(id){return B.orderDetail(id);}
function messages(){const params=new URLSearchParams(location.search);
 const preferred=selectedChat||Number(params.get('chat'))||history.state?.chat,pid=Number(params.get('item'))||history.state?.item;
 if(params.has('chat'))history.replaceState({chat:preferred,item:pid},'','/#messages');
 selectedChat=null;return Chats.open(preferred,pid);}
function addresses(){
 const u=S.user();
 app.innerHTML=profileHeader('profile/address')+`<div class="two-column"><section class="panel"><div class="row"><span class="avatar" style="display:grid;place-items:center">${e(u.nickname[0])}</span><div><h3>${e(u.nickname)}</h3><span class="small">${e(u.phone)} · ${status(u.account_status)}</span></div></div><p class="hint">您已登录。个人地址、订单和消息仅对相关账号开放。</p><div class="row"><button class="secondary" data-action="address">＋ 添加地址</button></div></section><section class="panel"><h3>我的收货地址</h3>${S.db.addresses.filter(a=>a.user_id===S.currentUser).map(a=>`<div class="review"><b>${e(a.recipient_name)}</b> · ${e(a.recipient_phone)}<p>${e(a.detail_address)}</p><button class="inline-link" data-action="address" data-id="${a.address_id}">编辑地址</button></div>`).join('')||'<p class="small">还没有地址，购买快递商品前请先添加。</p>'}</section></div>`;
}
function profile(){
 const products=myListings().sort((a,b)=>b.product_id-a.product_id);
 const labels=['全部','在售','待审核','交易中','已售','已下架','已驳回'];
 const stage=p=>p.audit_status==='待审核'?'待审核':p.audit_status==='驳回'?'已驳回':
  ({锁定:'交易中',下架:'已下架'}[p.product_status]||p.product_status);
 const tab=labels.includes(history.state?.listingTab)?history.state.listingTab:'全部';
 const group=t=>t==='全部'?products:products.filter(p=>stage(p)===t);
 const locked=new Set(S.db.orders.map(o=>o.product_id));
 const activeOrders=new Map(myOrders('sell').filter(o=>!['已取消','已退款'].includes(o.order_status)).map(o=>[o.product_id,o.order_id]));
 const controls=p=>{
  const order=activeOrders.get(p.product_id);
  if(order)return `<button class="secondary" data-action="jump-order" data-id="${order}">查看卖出订单 ›</button>`;
  const relist=p.seller_paused===1||p.product_status==='下架';
  return `<button class="secondary" data-action="edit-product" data-id="${p.product_id}">编辑</button>
   ${p.audit_status==='通过'&&p.moderation_hold!==1?`<button class="secondary" data-business="${relist?'relist':'withdrawListing'}" data-id="${p.product_id}">${relist?'重新上架':'下架'}</button>`:''}`;
 };
 app.innerHTML=profileHeader('profile','<button class="primary" data-action="publish">＋ 发布闲置</button>')+`
 <div class="listing-tools"><div class="tabs">${labels.map(t=>`<button class="tab ${t===tab?'active':''}" data-action="listing-tab" aria-pressed="${t===tab}" data-value="${t}">${t} ${group(t).length}</button>`).join('')}</div>
 <button class="secondary" data-action="batch-delete">批量删除所选</button></div>
 <div class="product-grid">${group(tab).map(p=>`<div class="my-listing">
  <div class="row">${status(stage(p))}<label class="check"><input type="checkbox" name="selected-product" value="${p.product_id}" ${locked.has(p.product_id)?'disabled':''}>选择</label></div>
  ${productCard(p)}
  ${p.audit_status==='驳回'?`<p class="small">审核意见：${e(p.audit_note)}</p>`:''}
  <div class="listing-actions">${controls(p)}</div>
 </div>`).join('')||empty(tab==='全部'?'还没有发布闲置。':'暂无'+tab+'的闲置。')}</div>`;
}
function admin(){return B.admin();}
function identity(){if(!S.account?.role)return authPage();modal('当前账号',`<p>${e(S.account.nickname)} · ${S.account.role==='ADMIN'?'管理员':'普通用户'}</p><p class="small">退出后可登录其他账号，已有交易和聊天记录会保留。</p><button class="primary" data-action="logout">退出登录</button>`);}
function authPage(mode='login') {
 const register=mode==='register',adminLogin=mode==='admin';
 document.querySelector('#nav').hidden=true;
 document.querySelector('#publish-btn').hidden=true;
 document.querySelector('#header-search-form').hidden=true;
 document.querySelector('#identity-btn').textContent='登录';
 app.innerHTML=`<section class="auth-layout"><div class="auth-intro"><div class="auth-label">循物闲置交易</div><h1>买点需要的，<br>卖掉闲置的。</h1><p>数码、图书、生活用品。<br>不必全新，合适就好。</p><div class="auth-photo-grid"><img src="/assets/photos/camera.jpg" alt="复古相机" width="300" height="330"><img src="/assets/photos/headphones.jpg" alt="头戴耳机" width="300" height="330"><img src="/assets/photos/tote.jpg" alt="帆布包" width="300" height="330"></div><p class="auth-note">看看商品，和卖家聊聊，再决定要不要。</p></div><section class="panel auth-card"><div class="tabs"><button class="tab ${mode==='login'?'active':''}" data-action="auth-mode" data-value="login">用户登录</button><button class="tab ${register?'active':''}" data-action="auth-mode" data-value="register">注册账号</button><button class="tab ${adminLogin?'active':''}" data-action="auth-mode" data-value="admin">管理员</button></div><h2>${register?'注册循物账号':adminLogin?'管理后台登录':'欢迎回来'}</h2><p class="small">${register?'一个账号，既可以买，也可以卖。':'登录后查看商品、联系卖家或发布闲置。'}</p><form id="auth-form" data-mode="${mode}"><div class="form-grid">${register?field('nickname','昵称','','text','full'):''}<div class="field full"><label for="account">${adminLogin?'管理员账号':'手机号'}</label><input id="account" name="account" required maxlength="${adminLogin?80:11}" autocomplete="username" placeholder="${adminLogin?'输入管理员账号':'输入手机号'}" ${adminLogin?'':'inputmode="tel"'}></div><div class="field full"><label for="password">密码</label><input id="password" name="password" type="password" required minlength="8" maxlength="72" autocomplete="${register?'new-password':'current-password'}" placeholder="输入8—72位密码"></div>${register?'<div class="field full"><label for="password-confirm">再次输入密码</label><input id="password-confirm" name="password_confirm" type="password" required minlength="8" maxlength="72" autocomplete="new-password" placeholder="再输入一次密码"></div>':''}</div><p class="error-box" id="auth-error" hidden role="alert"></p><button class="primary auth-submit">${register?'注册并登录':'登录'}</button></form><p class="auth-caption">课程演示项目，支付与物流为模拟流程</p></section></section>`;
}
function reasonForm(kind,id){const titles={report:'举报商品',refund:'申请全额退款',review:'评价这次交易','audit-reject':'填写驳回意见','report-uphold':'记录举报处理意见','report-dismiss':'记录举报处理意见'};modal(titles[kind],`<form id="reason-form" data-kind="${kind}" data-id="${id}"><div class="field"><label for="reason">${kind==='review'?'文字评价':'请说明原因或处理意见'}</label><textarea id="reason" name="reason" required maxlength="500"></textarea></div><div class="form-actions"><button class="secondary" type="button" data-action="close">取消</button><button class="primary">提交</button></div></form>`);}
function addressForm(id){const a=S.db.addresses.find(a=>a.address_id===Number(id)&&a.user_id===S.currentUser);modal(a?'编辑收货地址':'添加收货地址',`<form id="address-form" data-id="${a?.address_id||''}"><div class="form-grid">${field('recipient_name','收货人',a?.recipient_name||'')}${field('recipient_phone','收货电话',a?.recipient_phone||'','tel')}${field('detail_address','完整地址',a?.detail_address||'','text','full')}</div><p class="hint">新地址用于后续下单，已有订单的收货信息保持不变。</p><div class="form-actions"><button type="button" class="secondary" data-action="close">取消</button><button class="primary">保存地址</button></div></form>`);}
function confirmAction(heading,desc,action,id){modal(heading,`<p class="small">${desc}</p><div class="form-actions"><button class="secondary" data-action="close">返回</button><button class="primary" data-action="confirmed-${action}" data-id="${id||''}">确认</button></div>`);}
function navigate(route){
 const hash='#'+({favorites:'profile/favorites',orders:'profile/orders'}[route]||route);
 if(location.pathname!=='/'&&location.pathname!=='/index.html'){
  history.pushState(null,'','/'+hash);
  window.scrollTo(0,0);
  return render();
 }
 if(location.hash===hash)render();else location.hash=hash;
}
function render(){
 renderedPath=location.pathname;
 searchSequence++;
 document.title='循物 · 闲置交易';
 if(!S.account?.role)return authPage(location.hash==='#admin'?'admin':'login');
 const isAdmin=S.account.role==='ADMIN',item=itemId();
 let route=location.hash.slice(1).split('?')[0]||'discover';
 if(route==='favorites'||route==='orders'){
  route='profile/'+route;
  history.replaceState(history.state,'','/#'+route);
 }
 document.querySelector('#header-search-form').hidden=isAdmin;
 document.querySelector('#nav').hidden=isAdmin;
 document.querySelector('#publish-btn').hidden=isAdmin;
 const active=item||route==='finds'?'discover':route==='profile/sold'||route==='profile/address'?'profile':route;
 document.querySelectorAll('#nav a').forEach(a=>{
  const current=a.hash==='#'+active;
  a.classList.toggle('active',current);
  if(current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 });
 document.querySelector('#identity-btn').textContent=S.account.nickname[0];
 document.querySelector('#identity-btn').title='当前账号：'+S.account.nickname;
 if(item)return showDetail(item);
 if(['discover','search','finds'].includes(route)){
  ({category=ALL,query='',sort='default',pickup=false,minPrice='',maxPrice=''}=route==='search'?history.state?.marketFilters||{}:{});
  feed=history.state?.homeFeed||initialFeed();
 }
 if(isAdmin)return admin();
 if(route==='admin'){
  app.innerHTML=title('管理员入口','请退出普通用户账号，再使用管理员账号登录。','<button class="secondary" data-action="logout">退出并前往登录</button>');
  return;
 }
 return ({discover,finds:discover,'profile/favorites':favorites,'profile/orders':()=>orders('buy'),'profile/sold':()=>orders('sell'),'profile/address':addresses,messages,profile}[route]||discover)();
}
document.addEventListener('click',async event=>{
 const btn=event.target.closest('[data-action]');if(!btn)return;
 const {action,id,value}=btn.dataset;
 if(btn.disabled)return;btn.disabled=true;
 try{
  if(action==='close'){close();if(['#profile/orders','#profile/sold'].includes(location.hash))render();return;}
  if(action==='updates'){
   const rows=await S.updates();
   modal('最近交易通知',rows.map(x=>`<div class="review"><b>${e(x.snapshot_title)} · ${e(x.to_status)}</b>
    <p>${e(x.detail)}</p><small>${e(x.created_at)}</small>
    <button class="inline-link" data-action="jump-order" data-id="${x.order_id}">查看订单 #${x.order_id}</button></div>`).join('')||empty('暂时没有来自对方或平台的交易通知。'));
   return;
  }
  if(action==='jump-order'){
   await S.refresh();
   const order=findOrder(id);
   if(!order)throw new Error('无法查看该订单');
   close();orderRole=order.buyer_id===S.currentUser?'buy':'sell';orderTab='全部';focusOrder=order.order_id;
   return navigate(orderRole==='sell'?'profile/sold':'orders');
  }
  if(action==='purchases'){
   const rows=await S.purchases();modal('我的购买记录',rows.map(o=>`<div class="review"><b>${e(o.snapshot_title)}</b><p>订单 #${o.order_id} · 卖家 ${e(o.seller_nickname)} · ¥${money(o.deal_price_cents+o.shipping_fee_cents)}</p>${status(o.order_status)}</div>`).join('')||empty('还没有购买记录。'));return;
  }
  if(action==='batch-delete'){
   pendingDelete=Array.from(document.querySelectorAll('input[name="selected-product"]:checked'),x=>Number(x.value));
   if(!pendingDelete.length)return toast('请先选择商品');
   return confirmAction('批量删除商品',`确认删除所选 ${pendingDelete.length} 件商品？任意一件有交易或举报历史时，整批不会删除。`,'batch-delete');
  }
  if(action==='feed-tab'){
   feed.path=value;updateFeed();return;
  }
  if(action==='feed-clear'){
   feed={...initialFeed(),path:feed.path,open:feed.open};updateFeed();return;
  }
  if(action==='toggle-filters'){
   const open=document.querySelector('#finds').classList.toggle('tools-open');
   feed.open=open;history.replaceState({...history.state,homeFeed:feed},'');btn.setAttribute('aria-expanded',String(open));return;
  }
  if(action==='deals'){category=ALL;query='';sort=value?'low':'new';minPrice='';maxPrice=value;pickup=false;return showResults();}
  if(action==='category'){category=value;return showResults();}
  if(action==='reset-filters'){feed=initialFeed();category=ALL;query='';sort='default';pickup=false;minPrice='';maxPrice='';return showResults();}
  if(action==='thumbnail')return selectPhoto(id,Number(btn.dataset.index));
  if(action==='favorite'||action==='detail-favorite'){await S.favorite(Number(id));render();return;}
  if(['chat-accept','chat-reject','chat-withdraw'].includes(action)){
   await S.decideBid(Number(id),action.slice(5));Chats.pinned();return toast('报价状态已更新');
  }
  if(action==='bid'){
   const p=S.product(Number(id));
   return modal('向卖家出价',`<form id="bid-form" data-id="${p.product_id}"><p>${e(p.title)} · 标价 ¥${money(p.price_cents)}</p>
    <div class="field"><label for="bid-amount">出价（元）</label><input id="bid-amount" name="amount" type="number" min="0.01" step="0.01" max="${(p.price_cents-1)/100}" required></div>
    <p class="hint">报价有效期 24 小时，不锁库存。可直接在聊天中查看答复并下单。</p><button class="primary">发送报价</button></form>`);
  }
  if(action==='bid-buy'){
   const x=S.db.offers.find(x=>x.offer_id===Number(id));return buy(x.product_id,x);
  }
  if(action==='bid-refresh'){await S.refresh();return render();}
  if(['bid-accept','bid-reject','bid-withdraw'].includes(action)){
   await S.decideBid(Number(id),action.slice(4));render();return toast('报价状态已更新');
  }

  if(action==='contact'){
   const tab=window.open('about:blank','_blank');
   if(!tab)throw new Error('请允许打开新标签页');
   tab.opener=null;
   try{
    const conversation=await S.conversation(Number(id),Number(btn.dataset.product));
    tab.location.replace('/?chat='+conversation+'&item='+Number(btn.dataset.product)+'#messages');
   }catch(err){tab.close();throw err;}
   return;
  }
  if(action==='checkout-address'){
   const checkout=document.querySelector('#buy-form');
   const existing=btn.dataset.value==='edit'?Number(checkout.elements.address_id.value):0;
   if(btn.dataset.value==='edit'&&!existing)throw new Error('请先添加地址');
   addressForm(existing);
   const editor=document.querySelector('#address-form');
   editor.dataset.product=checkout.dataset.id;
   editor.dataset.previous=checkout.elements.address_id.value;
   editor.querySelector('[data-action=close]').dataset.action='back-checkout';
   return;
  }
  if(action==='back-checkout')return reopenCheckout(btn.closest('form'));
  if(action==='reload-address'){
   await S.refresh();const address=document.querySelector('#address');
   if(address){const old=address.value;address.innerHTML=addressOptions()||'<option value="">请先添加收货地址</option>';if(old)address.value=old;updateDelivery();}
   return;
  }
  if(action==='private'||action==='cancel-private'){
   const p=S.product(Number(id)),cancel=action==='cancel-private';
   return modal(cancel?'取消专拍价':'设置专拍价',`<form id="private-form" data-id="${Number(id)}" data-chat="${Number(btn.dataset.conversation)}" data-offer="${Number(btn.dataset.offer)}">
   <p>${e(p.title)} · 标价 ¥${money(p.price_cents)}</p>
   ${cancel?'<input type="hidden" name="amount" value="0"><p>取消后，对方不能再使用此专拍价下单。</p>':`<div class="field"><label for="special-amount">专拍价（元）</label><input id="special-amount" type="number" name="amount" min="0.01" step="0.01" max="${(p.price_cents-1)/100}" value="${Number(btn.dataset.price)/100||''}" required></div>
   <p class="hint">只对当前聊天的买家和此商品生效，24 小时有效。会替换双方原有报价，不锁库存。</p>`}
   <div class="form-actions"><button type="button" class="secondary" data-action="close">返回</button><button class="primary">${cancel?'确认取消':'发送专拍价'}</button></div></form>`);
  }
  if(action==='buy'){
   const uid=S.currentUser;
   await S.refresh();
   if(uid!==S.currentUser||!btn.isConnected)return;
   const offer=S.db.offers?.find(x=>x.product_id===Number(id)&&x.buyer_id===uid&&x.state==='已接受');
   if(btn.dataset.price&&Number(btn.dataset.price)!==(offer?.bid_cents||0)){Chats.pinned();throw new Error('报价已更新，请核对后再购买');}
   return buy(id,offer);
  }

  if(action==='publish'||action==='edit-product')return publish(id);
  if(action==='listing-tab'){history.replaceState({...history.state,listingTab:value},'');return profile();}
  if(action==='order-tab'){orderTab=value;return saveOrderView();}
  if(action==='order-detail')return orderDetail(id);
  if(action==='chat'){selectedChat=Number(id);return messages();}
  if(action==='identity')return identity();
  if(action==='logout'){await S.logout();selectedChat=null;close();render();return;}
  if(action==='auth-mode')return authPage(value);
  if(action==='delete-product')return confirmAction('删除商品','删除后无法恢复；有订单或举报历史的商品不能删除。','delete-product',id);
  if(action==='address')return addressForm(id);
  if(['report','refund','review','audit-reject','report-uphold','report-dismiss'].includes(action))return reasonForm(action,id);
  if(['pay','cancel','receive'].includes(action))return confirmAction({pay:'模拟付款',cancel:'取消订单',receive:'确认收货'}[action],{pay:'仅更新演示订单状态，不会扣款。',cancel:'取消后按商品当前审核和下架状态释放占用。',receive:'请在实际收到物品并核对后确认。'}[action],action,id);
  if(action.startsWith('confirmed-')){
   const op=action.replace('confirmed-','');
   if(op==='batch-delete'){await S.deleteProducts(pendingDelete);pendingDelete=[];}
   else if(op==='delete-product')await S.deleteProduct(Number(id));
   else if(op==='refund-agree'||op==='refund-reject')await S.decideRefund(Number(id),op==='refund-agree');
   else await S.transition(Number(id),op);
   close();if(op==='delete-product'&&itemId())navigate('profile');else render();toast('演示状态已更新');return;
  }
  if(action==='ship'){
   const o=findOrder(id);if(o.delivery_method==='自提')return confirmAction('确认自提交付','请在实际交给买家后标记交付，等待买家确认收到。','ship',id);
   return modal('填写发货信息',`<form id="ship-form" data-id="${id}"><div class="form-grid">${field('carrier','快递公司')}${field('tracking_no','快递单号')}</div><div class="form-actions"><button class="primary">确认演示发货</button></div></form>`);
  }
  if(action==='audit-pass'){
   await S.audit(Number(id),true,'信息完整，审核通过');if(itemId())navigate('admin');else render();toast('审核通过，商品已上架');return;
  }
 }catch(err){if(document.querySelector('#modal').open)error(err.message);else toast(err.message);}finally{if(btn)btn.disabled=false;}
});
document.addEventListener('submit',async event=>{
 const form=event.target;if(!form.matches('form'))return;event.preventDefault();
 const btn=form.querySelector('button:not([type=button])');if(btn?.disabled)return;if(btn)btn.disabled=true;
 const f=new FormData(form),values=Object.fromEntries(f),id=Number(form.dataset.id);
 try{
  if(form.id==='auth-form'){
   const register=form.dataset.mode==='register';
   if(register&&values.password!==values.password_confirm)throw new Error('两次输入的密码不一致');
   await S.login(register?{nickname:values.nickname,phone:values.account,password:values.password}:{account:values.account,password:values.password,role:form.dataset.mode==='admin'?'ADMIN':'USER'},register);
   if(itemId())render();else navigate(S.account.role==='ADMIN'?'admin':'discover');return;
  }
  if(form.id==='header-search-form'){feed=initialFeed();query=(values.query||'').trim();category=ALL;minPrice='';maxPrice='';pickup=false;sort='default';showResults();return;}
  if(form.id==='search-form'){if(values.minPrice!==''&&values.maxPrice!==''&&Number(values.minPrice)>Number(values.maxPrice))return toast('最低价格不能大于最高价格');if(form.closest('.feed')){feed.low=values.minPrice;feed.high=values.maxPrice;updateFeed();return;}query=(values.query||'').trim();minPrice=values.minPrice;maxPrice=values.maxPrice;return showResults();}
  if(form.id==='private-form'){
   await S.setPrivate(Number(form.dataset.chat),id,Math.round(Number(values.amount)*100),Number(form.dataset.offer));close();Chats.pinned();document.querySelector('#chat-refresh')?.click();return toast('专拍价已更新');
  }
  if(form.id==='bid-form'){
   await S.bid(id,Math.round(Number(values.amount)*100));close();Chats.pinned();return toast('出价已发送，可在本会话和订单页查看答复');
  }
  if(form.id==='buy-form'){let order;
   try{
    order=await S.createOrder(id,values.delivery_method,Number(values.address_id),Number(form.dataset.offer)||null,Number(form.dataset.price),JSON.parse(form.dataset.snapshot));
   }catch(err){
    if(form.isConnected&&document.querySelector('#modal').open&&/价格|报价|专拍价|地址/.test(err.message)&&S.product(id)?.product_status==='在售'){
     const latest=S.db.offers.find(x=>x.product_id===id&&x.buyer_id===S.currentUser&&x.state==='已接受');
     buy(id,latest);
     document.querySelector('#delivery').value=values.delivery_method;
     document.querySelector('#address').value=values.address_id;
     updateDelivery();
     return error('订单未提交。'+err.message+'。请核对当前地址和合计后再提交。');
    }
    throw err;
   }
   focusOrder=order.order_id;
   close();orderRole='buy';orderTab='全部';navigate('orders');return toast('演示订单已创建，等待模拟付款');}
  if(form.id==='publish-form'){
   if(!values.title.trim()||!values.description.trim())throw new Error('请填写标题和描述。');
   if(!f.has('support_pickup')&&!f.has('support_express'))throw new Error('请至少选择一种交付方式。');
   const price=Number(values.price),cents=Math.round(price*100);if(!Number.isFinite(price)||cents<1||cents>100000000)throw new Error('请输入有效价格。');
   await S.publish(id,{title:values.title.trim(),description:values.description.trim(),price_cents:cents,category:values.category,support_express:f.has('support_express'),support_pickup:f.has('support_pickup'),images:uploadImages});close();if(location.hash==='#profile')history.replaceState({...history.state,listingTab:'待审核'},'');navigate('profile');return toast('提交成功，请等待管理员审核');
  }
  if(form.id==='chat-form'){const content=values.content.trim();if(!content)throw new Error('请输入消息内容。');const chat=selectedChat;await S.send(chat,content);if(location.hash==='#messages'&&selectedChat===chat){messages();document.querySelector('#chat-form input')?.focus();}return;}
  if(form.id==='address-form'){
   if(Object.values(values).some(v=>!v.trim()))throw new Error('请完整填写地址信息。');
   B.validatePhone(values.recipient_phone);const saved=await S.address(id,values);
   if(form.dataset.product)return reopenCheckout(form,saved.address_id||id);
   close();render();return toast('地址已保存');
  }
  if(form.id==='ship-form'){B.validateTracking(values);await S.transition(id,'ship',values);close();render();return toast('演示订单已发货');}
  if(form.id==='reason-form'){
   const reason=values.reason.trim();if(!reason)throw new Error('请输入内容。');
   const kind=form.dataset.kind;
   if(kind==='refund')await S.requestRefund(id,reason);
   else if(kind==='review') await S.review(id,reason);
   else if(kind==='report') await S.report(id,reason);
   else if(kind==='audit-reject') await S.audit(id,false,reason);
   else await S.decideReport(id,kind==='report-uphold',reason);
   close();if(kind==='audit-reject'&&itemId())navigate('admin');else render();return toast('提交成功');
  }
 }catch(err){const box=document.querySelector('#auth-error');if(form.id==='auth-form'&&box){box.hidden=false;box.textContent=err.message;}else if(document.querySelector('#modal').open)error(err.message);else toast(err.message);}finally{if(btn)btn.disabled=false;}
});
document.addEventListener('change',async event=>{
 if(event.target.closest('.feed')&&['sort-filter','pickup-filter'].includes(event.target.id)){
  feed.order=app.querySelector('#sort-filter').value;feed.onlyPickup=app.querySelector('#pickup-filter').checked;updateFeed();return;
 }
 if(event.target.id==='sort-filter'){sort=event.target.value;discover();}
 if(event.target.id==='pickup-filter'){pickup=event.target.checked;discover();}
 if(['delivery','address'].includes(event.target.id))updateDelivery();
 if(event.target.id==='photo-files'){
  const button=document.querySelector('#publish-submit'),input=event.target,files=[...input.files];button.disabled=true;
  try{
   const result=await B.filesToDataURLs(files);
   if(!input.isConnected||!document.querySelector('#modal').open)return;
   if(result.length)uploadImages=result;
   document.querySelector('#upload-preview').innerHTML=uploadImages.map(src=>`<img src="${e(src)}" alt="商品预览">`).join('');
  }catch(err){if(input.isConnected){error(err.message);input.value='';}}finally{if(button.isConnected)button.disabled=false;}
 }
});
document.querySelector('#publish-btn').addEventListener('click',()=>S.account?.role==='USER'?publish():authPage());
window.addEventListener('auth-expired',()=>{close();render();});
document.querySelector('#identity-btn').addEventListener('click',identity);
document.querySelector('#modal').addEventListener('click',event=>{if(event.target===event.currentTarget){const r=event.currentTarget.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
window.addEventListener('hashchange',async()=>{
 try {
  await S.refresh();
  if(location.hash!=='#finds')window.scrollTo(0,0);
  render();
 }catch(err){toast(err.message);}
});
window.addEventListener('popstate',()=>{
 if(renderedPath!==location.pathname||location.hash==='#search')render();
});
B.configure(render);
try{
 const [response]=await Promise.all([fetch('/data/categories.json'),S.initialize()]);
 if(!response.ok)throw new Error('加载商品分类失败');
 categoryGroups=await response.json();
 render();
}catch(err){app.innerHTML=`<div class="error-box">${e(err.message)}<p>请从 http://localhost:8080 访问，勿直接双击 HTML 文件。</p><button class="secondary" onclick="location.reload()">重新加载</button></div>`;}
