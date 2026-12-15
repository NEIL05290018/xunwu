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
  const used=new Set();
  function shelf(title,items){
    const picks=items.filter(p=>!used.has(p.product_id)).slice(0,3);
    picks.forEach(p=>used.add(p.product_id));
    if(!picks.length)return '';
    return `<section class="shelf"><h2>${title}</h2><div>${picks.map(p=>`<a target="_blank" rel="noopener" href="/item/${p.product_id}">
      <img src="${e(S.image(p.product_id))}" alt=""><b>${e(p.title)}</b><strong>¥${money(p.price_cents)}</strong></a>`).join('')}</div></section>`;
  }
  const recent=[...products].sort((a,b)=>b.product_id-a.product_id);
  return `<section class="market-directory">
    <aside><h2>全部分类</h2>${groups.map(g=>`<div><button data-action="category" data-value="${e(g.name)}">${icon(g.icon)}${e(g.name)}</button>
      ${g.items.slice(0,2).map(name=>`<button data-action="category" data-value="${e(g.name+'/'+name)}">${e(name)}</button>`).join('')}</div>`).join('')}</aside>
    <div class="shelves">${shelf('最新上架',recent)}${shelf('百元以内',recent.filter(p=>p.price_cents<=10000))}${shelf('自提专区',recent.filter(p=>p.support_pickup))}</div>
  </section>`;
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
    <section id="finds">
      <div class="section-heading market-heading">
        <div>
          <h2>${filtered ? '筛选结果' : '闲置好物'}</h2>
          <p>${query ? `搜索“${e(query)}” · ` : ''}${category === ALL ? '全部分类' : e(category.split('/').join(' / '))} · ${products.length} 件在售</p>
        </div>
        ${filtered ? '<button class="pill" data-action="reset-filters">清除筛选</button>' : ''}
      </div>
      <div class="toolbar">
        <form id="search-form" class="search">
          <input type="hidden" name="query" value="${e(query)}"><span class="filter-label">价格</span>
          <input class="price-filter" aria-label="最低价格（元）" name="minPrice" type="number" min="0" max="1000000"
            step="0.01" value="${e(minPrice)}" placeholder="最低价">
          <span class="price-separator" aria-hidden="true">—</span>
          <input class="price-filter" aria-label="最高价格（元）" name="maxPrice" type="number" min="0" max="1000000"
            step="0.01" value="${e(maxPrice)}" placeholder="最高价"><button type="submit">确定</button>
        </form>
        <div class="filters">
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
        <div class="item-seller"><span class="avatar" aria-hidden="true">${e(seller?.[0] || '卖')}</span><div><b>${e(seller)}</b><div class="small">卖家 · 另有 ${others.length} 件在售</div></div></div>
        <div class="trade-facts"><div>交付方式　${e(handoff(p))}</div><div>运费　　　${p.support_pickup?"自提免费 ":""}${p.support_express?"快递 ¥6":""}</div><div>交易方式　单件出售 · ${p.support_pickup?"自提验货后确认":"快递收货后确认"}</div></div><div class="item-actions">${actions}${!admin ? `<button class="secondary" data-action="detail-favorite" data-id="${id}"
          aria-pressed="${liked}">${icon('heart')} ${liked ? '已收藏' : '收藏'}</button>` : ''}</div>
        <div class="item-description"><h2>商品说明</h2><p>${e(p.description)}</p></div>
        ${!own && !admin ? `<button class="detail-report" data-action="report" data-id="${id}">举报商品</button>` : ''}
      </section>
    </article>${others.length?`<h2 class="more-title">卖家的其他闲置</h2><div class="product-grid">${others.slice(0,6).map(productCard).join('')}</div>`:''}`;
}
