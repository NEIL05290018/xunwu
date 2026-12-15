import * as S from './store.js';
import {escape as e, money, icon, status, empty} from './ui.js';

export const ALL = '全部好物';
const featuredCategories = [
  '数码设备/手机', '数码设备/相机摄影', '数码配件/键盘', '生活用品/咖啡器具',
  '家居家电/灯具', '图书教材/文学小说', '运动户外/露营装备', '兴趣玩具/模型积木'
];
const categoryName = path => path.split('/').at(-1);
const handoff = p => [p.support_pickup ? '可自提' : '', p.support_express ? '可快递' : ''].filter(Boolean).join(' · ');

export function categoryOptions(groups, current) {
  const option = path => `<option value="${e(path)}"${path === current ? ' selected' : ''}>${e(categoryName(path))}</option>`;
  return groups.map(group => `<optgroup label="${e(group.name)}">
    ${group.items.map(item => option(group.name + '/' + item)).join('')}
    ${option(group.name)}
  </optgroup>`).join('');
}

export function productCard(p) {
  const id = p.product_id;
  const liked = S.liked(id);
  const seller = S.user(p.seller_id)?.nickname || '卖家';
  return `<article class="product-card">
    <a class="product-picture" target="_blank" rel="noopener" href="/item/${id}" aria-label="查看${e(p.title)}">
      <img src="${e(S.image(id))}" alt="" loading="lazy" decoding="async" width="400" height="340">
      <span class="delivery-tag">${e(p.product_status === '在售' ? handoff(p) : p.product_status)}</span>
    </a>
    <button class="favorite ${liked ? 'on' : ''}" data-action="favorite" data-id="${id}"
      aria-label="${liked ? '取消收藏' : '收藏'}${e(p.title)}" aria-pressed="${liked}">${icon('heart')}</button>
    <div class="product-info">
      <div class="product-category">${e(categoryName(p.category))}${S.sampleImage(id) ? ' · 演示商品' : ''}</div>
      <a class="product-title" target="_blank" rel="noopener" href="/item/${id}">${e(p.title)}</a>
      <p class="product-desc">${e(p.description.split('\n')[0])}</p>
      <div class="product-meta">
        <span class="price"><small>¥</small>${money(p.price_cents)}</span>
        <span class="seller"><span class="mini-avatar" aria-hidden="true">${e(seller[0])}</span>${e(seller)}</span>
      </div>
    </div>
  </article>`;
}

function categoryButton(path, active, symbol) {
  const label = path === ALL ? '全部分类' : categoryName(path);
  return `<button type="button" class="${symbol ? 'category-tile' : 'subcategory-chip'}"
    data-action="category" data-value="${e(path)}" aria-pressed="${active}">
    ${symbol ? `<span class="category-symbol">${icon(symbol)}</span>` : ''}<span>${e(label)}</span>
  </button>`;
}

function showcase(groups,products) {
  const short={笔记本电脑:'电脑',咖啡器具:'咖啡',绿植园艺:'绿植',教材教辅:'教材',文学小说:'小说',外语读物:'外语',腕表配饰:'腕表',露营装备:'露营',游戏设备:'游戏',模型积木:'积木'};
  if(!products.length)return '';
  const lanes=[
    ['服饰箱包','衣橱捡漏','鞋包配饰','STYLE','style',['鞋靴','手提包','腕表配饰']],
    ['数码设备','手机数码','随身好装备','DIGITAL','tech',['手机','相机摄影','平板电脑']],
    ['兴趣玩具','兴趣潮玩','玩出新花样','HOBBY','play',['模型积木','游戏设备','乐器']],
    ['生活用品','生活好物','日常小确幸','LIVING','life',['咖啡器具','绿植园艺','文具耗材']]
  ];
  const recent=[...products].sort((a,b)=>b.product_id-a.product_id);
  const available=groups.map(g=>({...g,stock:recent.filter(p=>p.category.split('/')[0]===g.name)})).filter(g=>g.stock.length);
  function zone([name,title,sub,word,art,priority]){
    const list=available.find(g=>g.name===name)?.stock||[];
    if(!list.length)return '';
    const picks=[];
    for(const leaf of priority){
      const item=list.find(p=>categoryName(p.category)===leaf);
      if(item)picks.push(item);
    }
    for(const p of list)if(picks.length<3&&!picks.includes(p))picks.push(p);
    return `<section class="zone zone-${art}">
      <button class="zone-label" data-action="category" data-value="${e(name)}" aria-label="查看${e(name)}">
        <i aria-hidden="true">${word}</i><b>${title} <span>➜</span></b><small>${sub}</small>
        <svg viewBox="0 0 100 80" aria-hidden="true"><use href="/assets/bazaar.svg#${art}"/></svg>
      </button>
      <div class="zone-goods">${picks.map(p=>`<a target="_blank" rel="noopener" title="${e(p.title)}" aria-label="${e(p.title)} ¥${money(p.price_cents)}" href="/item/${p.product_id}">
        <img src="${e(S.image(p.product_id))}" alt=""><strong><small>¥</small>${money(p.price_cents)}</strong></a>`).join('')}</div>
    </section>`;
  }
  const cheap=products.some(p=>p.price_cents<=10000);
  return `<section class="market-directory" aria-label="逛分类和专区">
    <aside>${available.map(g=>`<div><button data-action="category" data-value="${e(g.name)}">${icon(g.icon)}${e(g.name)}</button>
      ${g.items.filter(n=>g.stock.some(p=>p.category===g.name+'/'+n)).sort((a,b)=>a.length-b.length).slice(0,2).map(name=>`<span>/</span><button data-action="category" data-value="${e(g.name+'/'+name)}">${e(short[name]||name)}</button>`).join('')}</div>`).join('')}</aside>
    <button class="bazaar" data-action="deals" data-value="${cheap?'100':''}">
      <b>${cheap?'百元捡漏场':'今日新上架'}</b><em>${cheap?'100 元以内随心淘':'看看大家在卖什么'}</em>
      <svg viewBox="0 0 220 166" aria-hidden="true"><use href="/assets/bazaar.svg#buddy"/></svg><span>去看看 ›</span>
    </button>
    <div class="zones">${lanes.map(zone).join('')}</div>
  </section>`;
}

function feedTabs(products){
 const tabs=[['数码设备/相机摄影','摄影摄像'],['数码设备/手机','闲置手机'],['数码配件/耳机','耳机'],['运动户外','运动户外'],['兴趣玩具/乐器','吉他乐器'],['图书教材','图书教材'],['生活用品/咖啡器具','咖啡器具'],['服饰箱包','衣鞋箱包'],['家居家电','居家好物'],['数码配件/键盘','键盘'],['兴趣玩具','游戏潮玩']];
 return `<div class="feed-bar"><div class="feed-tabs"><button class="feed-first" data-action="feed-tab" data-value="" aria-pressed="true"><span>♥</span>猜你喜欢</button>
 ${tabs.filter(([path])=>products.some(p=>p.category===path||p.category.startsWith(path+'/'))).map(([path,label])=>`<button data-action="feed-tab" aria-pressed="false" data-value="${path}">${label}</button>`).join('')}</div>
 <button class="filter-switch" data-action="toggle-filters" aria-expanded="false" aria-controls="market-tools">筛选 <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8Z"/></svg></button></div>`;
}


export function marketView(groups, {products, category, query, minPrice, maxPrice, pickup}) {
  const groupName = category.split('/')[0];
  const group = groups.find(g => g.name === groupName);
  const leaves = group ? group.items.map(name => group.name + '/' + name) : featuredCategories;
  const filtered = query || category !== ALL || minPrice !== '' || maxPrice !== '' || pickup;
  return `${filtered ? '' : showcase(groups,products)}
    <section class="catalog-navigation ${filtered?'':'home-cats'}" aria-label="商品分类">
      <div class="category-grid">
        ${categoryButton(ALL, category === ALL, 'grid')}
        ${groups.map(g => categoryButton(g.name, groupName === g.name, g.icon)).join('')}
      </div>
      <div class="subcategory-list" aria-label="细分类">
        ${group ? `<button class="subcategory-chip" data-action="category" data-value="${e(groupName)}"
          aria-pressed="${category === groupName}">全部${e(groupName)}</button>` : '<span>热门细分类</span>'}
        ${leaves.map(path => categoryButton(path, category === path)).join('')}
      </div>
    </section>
    <section id="finds" class="${filtered?'':'feed'}">
      ${filtered?'':feedTabs(products)}
      <div class="section-heading market-heading">
        <div>
          <h2>${filtered ? '筛选结果' : '闲置好物'}</h2>
          <p>${query ? `搜索“${e(query)}” · ` : ''}${category === ALL ? '全部分类' : e(category.split('/').join(' / '))} · ${products.length} 件在售</p>
        </div>
        ${filtered ? '<button class="pill" data-action="reset-filters">清除筛选</button>' : ''}
      </div>
      <div class="toolbar" id="market-tools">
        <form id="search-form" class="search">
          <input type="hidden" name="query" value="${e(query)}"><span class="filter-label">价格</span>
          <input class="price-filter" aria-label="最低价格（元）" name="minPrice" type="number" min="0" max="1000000"
            step="0.01" value="${e(minPrice)}" placeholder="最低价">
          <span class="price-separator" aria-hidden="true">—</span>
          <input class="price-filter" aria-label="最高价格（元）" name="maxPrice" type="number" min="0" max="1000000"
            step="0.01" value="${e(maxPrice)}" placeholder="最高价"><button type="submit">确定</button>
        </form>
        <div class="filters">${filtered?'':'<span class="feed-count" aria-live="polite"></span><button data-action="feed-clear" type="button">清除筛选</button>'}
          <label class="check"><input id="pickup-filter" type="checkbox" ${pickup ? 'checked' : ''}>只看可自提</label>
          <select id="sort-filter" aria-label="商品排序">
            <option value="default">默认排序</option><option value="new">最新发布</option>
            <option value="low">价格从低到高</option><option value="high">价格从高到低</option>
          </select>
        </div>
      </div>
      <div class="product-grid">${products.map(productCard).join('') || empty('没有符合条件的商品。可以清除筛选或换个关键词。')}</div>
    </section>`;
}

export function itemBackLink(admin) {
  return `<a class="item-back" href="/#${admin ? 'admin' : 'discover'}">‹ ${admin ? '返回管理后台' : '返回市场'}</a>`;
}

export function itemView(p, admin, photoIndex) {
  const id = p.product_id;
  const images = S.images(id);
  const index = Math.min(photoIndex, Math.max(images.length - 1, 0));
  const own = p.seller_id === S.currentUser;
  const editable = !S.hasActiveOrder(id);
  const available = p.product_status === '在售' && p.audit_status === '通过' && p.moderation_hold!==1 && p.seller_paused!==1;
  const seller = p.seller_nickname;
  const liked = !admin && S.liked(id);
  let actions;
  if (admin) {
    actions = `<button class="primary" data-action="audit-pass" data-id="${id}">通过审核</button>
      <button class="secondary" data-action="audit-reject" data-id="${id}">驳回</button>`;
  } else if (own) {
    actions = `<button class="primary" data-action="edit-product" data-id="${id}" ${editable ? '' : 'disabled'}>编辑我的商品</button>
      <button class="secondary" data-action="delete-product" data-id="${id}" ${S.db.orders.some(o=>o.product_id===id)?'disabled':''}>删除商品</button>
      ${editable&&p.audit_status==='通过'&&p.moderation_hold!==1?`<button class="secondary" data-business="${p.seller_paused===1||p.product_status==='下架'?'relist':'withdrawListing'}" data-id="${id}">${p.seller_paused===1||p.product_status==='下架'?'核对后重新上架':'下架商品'}</button>`:''}`;
  } else {
    actions = `<button class="secondary instant" data-action="buy" data-id="${id}" ${available ? '' : 'disabled'}>立即购买</button>
      <button class="primary" data-action="contact" data-id="${p.seller_id}" data-product="${id}">聊一聊</button>`;
  }
  const others=admin?[]:S.db.products.filter(q=>q.seller_id===p.seller_id&&q.product_id!==id&&q.product_status==="在售"&&q.audit_status==="通过");
  return `<div class="item-breadcrumb">${itemBackLink(admin)}<span>${e(p.category.split('/').join(' / '))}</span></div>
    <article class="item-layout">
      <section class="item-gallery" aria-label="商品图片">
        <div class="item-frame">
          <img id="detail-photo" src="${e(images[index] || S.image(id))}" alt="${e(p.title)}，图片 ${index + 1}">
          ${images.length > 1 ? `<span id="photo-count" class="photo-count">${index + 1} / ${images.length}</span>` : ''}
        </div>
        ${images.length > 1 ? `<div class="thumbnails">
          ${images.map((src, i) => `<button type="button" data-action="thumbnail" data-index="${i}" data-id="${id}"
            aria-label="查看第${i + 1}张图片" aria-pressed="${index === i}"><img src="${e(src)}" alt="" width="64" height="64"></button>`).join('')}
        </div>` : ''}
        ${S.sampleImage(id) ? '<p class="gallery-credit">演示商品 · 照片用于款式和使用场景参考。<a href="/photo-credits.html">查看图片来源</a></p>' : ''}
      </section>
      <section class="item-info">
        <div class="item-badges">${admin ? status('待审核') : status(p.product_status)} ${!admin && own ? status(p.audit_status) : ''}
          ${!admin ? `<span>${e(handoff(p))}</span>` : ''}
        </div>
        <h1>${e(p.title)}</h1>
        <span class="price"><small>¥</small>${money(p.price_cents)}</span>
        ${admin?'':`<p class="small">${p.favorite_count} 人收藏 · ${e(p.category)}</p>`}<div class="item-seller"><span class="avatar" aria-hidden="true">${e(seller?.[0] || '卖')}</span><div><b>${e(seller)}</b><div class="small">卖家 · 另有 ${others.length} 件在售${admin?'':` · 已成交 ${p.completed_sales} 件 · 收到 ${p.buyer_reviews} 条买家评价`}</div></div></div>
        <div class="trade-facts"><div>交付方式　${e(handoff(p))}</div><div>运费　　　${p.support_pickup?"自提免费 ":""}${p.support_express?"快递 ¥6":""}</div><div>交易方式　单件出售 · ${p.support_pickup?"自提验货后确认":"快递收货后确认"}</div></div><div class="item-actions">${actions}${!admin ? `<button class="secondary" data-action="detail-favorite" data-id="${id}"
          aria-pressed="${liked}">${icon('heart')} ${liked ? '已收藏' : '收藏'}</button>` : ''}</div>
        <div class="item-description"><h2>商品说明</h2><p>${e(p.description)}</p></div>
        ${!own && !admin ? `<button class="detail-report" data-action="report" data-id="${id}">举报商品</button>` : ''}
      </section>
    </article>${others.length?`<h2 class="more-title">卖家的其他闲置</h2><div class="product-grid">${others.slice(0,6).map(productCard).join('')}</div>`:''}`;
}
