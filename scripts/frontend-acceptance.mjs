import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

// 使用独立验收服务和测试账号；此脚本会发布、编辑并清理测试商品。
const base = process.env.ACCEPTANCE_URL;
assert.ok(base && process.env.ACCEPTANCE_DISPOSABLE === '1',
  '请指定 ACCEPTANCE_URL 和 ACCEPTANCE_DISPOSABLE=1，且只连接独立测试数据库');
assert.ok(process.env.ACCEPTANCE_USER_PASSWORD && process.env.ACCEPTANCE_ADMIN_PASSWORD,
  '请配置验收账号密码');
let playwright;
try { playwright = await import('playwright'); }
catch {
  playwright = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE ||
    'build/frontend-review/test-runtime/node_modules/playwright/index.mjs')).href);
}
const out = resolve('build/frontend-review/screenshots');
await mkdir(out, {recursive: true});
const browser = await playwright.chromium.launch({headless: true,
  ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {})});
const passed = [], errors = [], failedRequests = [];
const contexts = [], created = [];
let legacyRestore;
function check(value, label) { assert.ok(value, label); passed.push(label); }
async function watch(viewport) {
  const context = await browser.newContext({viewport});
  contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) failedRequests.push({url: response.url(), status: response.status()});
  });
  return page;
}
async function login(page, account, admin = false) {
  await page.goto(base);
  if (admin) await page.getByRole('button', {name: '管理员', exact: true}).click();
  await page.getByLabel(admin ? '管理员账号' : '手机号', {exact: true}).fill(account);
  await page.getByLabel('密码', {exact: true}).fill(admin
    ? process.env.ACCEPTANCE_ADMIN_PASSWORD : process.env.ACCEPTANCE_USER_PASSWORD);
  await page.getByRole('button', {name: '登录', exact: true}).click();
  await page.getByRole('heading', {name: admin ? '管理后台' : '闲置好物', exact: true}).waitFor();
}
async function screenshot(page, name) {
  await page.locator('img').evaluateAll(images => Promise.all(images.map(image => {
    image.loading = 'eager';
    return image.decode().catch(() => {});
  })));
  await page.screenshot({path: resolve(out, name), fullPage: true});
}
async function noOverflow(page, label) {
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label);
}
try {
  let page = await watch({width: 1440, height: 1000});
  await page.goto(base);
  await page.getByRole('heading', {name: '欢迎回来'}).waitFor();
  await screenshot(page, 'desktop-login.png');
  await login(page, '19900000001');
  await screenshot(page, 'desktop-market.png');
  await noOverflow(page, '桌面页面无横向溢出');
  check(await page.locator('.product-card').count() >= 28, '首页显示扩充后的演示商品');
  check(await page.locator('.product-picture img').evaluateAll(images => images.every(image =>
    image.complete && image.naturalWidth > 0 && image.src.includes('/assets/photos/'))),
  '示例商品摄影素材全部从本地加载');

  await page.locator('.market-directory aside').getByRole('button', {name: '数码设备', exact: true}).click();
  await page.locator('.subcategory-list').getByRole('button', {name: '手机', exact: true}).click();
  await page.locator('.subcategory-list').getByRole('button', {name: '手机', exact: true, pressed: true}).waitFor();
  await page.locator('.product-title', {hasText: '128GB 智能手机'}).waitFor();
  check((await page.locator('.product-category').allTextContents()).every(text => text.includes('手机')),
    '一级分类可展开并按细分类筛选');

  await page.getByLabel('搜索闲置商品').fill('机械');
  await page.locator('#header-search-form button').click();
  await page.locator('.product-title', {hasText: '机械键盘'}).first().waitFor();
  await page.getByLabel('最低价格（元）').fill('180');
  await page.getByLabel('最高价格（元）').fill('180');
  const priceResponse = page.waitForResponse(response => response.url().includes('/api/products?')
    && response.url().includes('minPrice=18000') && response.url().includes('maxPrice=18000'));
  await page.locator('#search-form button').click();
  assert.equal((await priceResponse).status(), 200);
  await page.waitForFunction(() => document.querySelectorAll('.product-card').length === 1);
  check((await page.locator('.product-card').allTextContents()).every(text => text.includes('机械键盘')),
    '顶部搜索与价格闭区间筛选正常');
  [page]=await Promise.all([page.waitForEvent('popup'),page.locator('.product-picture').first().click()]);
  await page.locator('#detail-photo').waitFor();
  check(new URL(page.url()).pathname === '/item/101', '商品详情有独立网址');
  check((await page.locator('#detail-photo').getAttribute('src')).includes('/assets/photos/keyboard.jpg'),
    '商品详情显示对应摄影素材');
  await page.getByRole('button', {name: '查看第2张图片', exact: true}).click();
  check((await page.locator('#photo-count').textContent()).trim().startsWith('2 /'),
    '商品详情支持切换照片');
  await page.reload();
  await page.locator('#detail-photo').waitFor();
  await screenshot(page, 'desktop-detail.png');
  const beforeEdit = await (await page.request.get(base + '/api/market')).json();
  const original = beforeEdit.products.find(product => product.product_id === 101);
  legacyRestore = {page, original, input: {
    title: original.title, description: original.description,
    price_cents: original.price_cents, category: original.category,
    support_express: !!original.support_express, support_pickup: !!original.support_pickup,
    images: beforeEdit.product_images.filter(image => image.product_id === 101).map(image => image.image_url)
  }};
  await page.locator('[data-action="edit-product"]').click();
  check((await page.locator('#upload-preview img').first().getAttribute('src')).includes('/assets/photos/'),
    '编辑旧示例商品时显示照片预览');
  const editResponse = page.waitForResponse(response => response.url().endsWith('/api/products/101')
    && response.request().method() === 'PUT');
  await page.locator('#publish-submit').click();
  const edited = await editResponse;
  assert.equal(edited.status(), 200);
  check(edited.request().postDataJSON().images[0] === '/assets/keyboard.svg',
    '旧示例编辑仍提交后端接受的原图片值');
  await page.getByRole('heading', {name: '个人中心', exact: true}).waitFor();
  await screenshot(page, 'desktop-profile.png');

  check(await page.locator('#nav').getByRole('link', {name: '我的收藏', exact: true}).count() === 0,
    '收藏和订单使用个人中心导航');
  await page.getByRole('link', {name: '我的收藏', exact: true}).click();
  await page.getByRole('region', {name: '我的收藏', exact: true}).waitFor();
  await page.locator('#nav').getByRole('link', {name: '我的订单', exact: true}).click();
  await page.locator('.order-row').first().waitFor();
  check(await page.locator('.order-row').count() > 0, '订单列表显示已有交易');
  await page.locator('[data-action="order-detail"]').first().click();
  await page.locator('#modal[open]').waitFor();
  check((await page.locator('#modal').textContent()).includes('订单'), '订单详情弹窗正常');
  await page.locator('#modal [data-action="close"]').click();
  await page.locator('#nav').getByRole('link', {name: '消息', exact: true}).click();
  await page.getByRole('heading', {name: '消息', exact: true}).waitFor();
  check(await page.locator('.chat-main').isVisible(), '消息页面布局正常');

  await page.locator('#publish-btn').click();
  const temporaryTitle = '前端验收商品-' + Date.now();
  await page.getByLabel('商品标题', {exact: true}).fill(temporaryTitle);
  await page.getByLabel('商品描述', {exact: true}).fill('用于独立测试库的图片上传与编辑验收');
  await page.getByLabel('价格（元）', {exact: true}).fill('45');
  await page.getByLabel('商品分类', {exact: true}).selectOption('家居家电/灯具');
  await page.locator('#photo-files').setInputFiles(resolve('src/main/resources/static/assets/photos/camera.jpg'));
  await page.waitForFunction(() => !document.querySelector('#publish-submit').disabled);
  const createResponse = page.waitForResponse(response => response.url().endsWith('/api/products')
    && response.request().method() === 'POST');
  await page.locator('#publish-submit').click();
  const newProduct = await (await createResponse).json();
  assert.ok(newProduct.product_id);
  created.push({page, id: newProduct.product_id});
  [page]=await Promise.all([page.waitForEvent('popup'),page.getByRole('link', {name: temporaryTitle, exact: true}).click()]);
  await page.locator('#detail-photo').waitFor();
  check((await page.locator('#detail-photo').getAttribute('src')).startsWith('data:image/jpeg;base64,'),
    '新上传图片按原值展示，不被示例照片覆盖');

  let mobile = await watch({width: 390, height: 844});
  await mobile.goto(base);
  await mobile.getByRole('heading', {name: '欢迎回来'}).waitFor();
  await screenshot(mobile, 'mobile-login.png');
  await noOverflow(mobile, '手机登录页无横向溢出');
  await login(mobile, '19900000002');
  await screenshot(mobile, 'mobile-market.png');
  await noOverflow(mobile, '390像素手机首页无横向溢出');
  check(await mobile.locator('.product-card').first().isVisible(), '手机商品双列列表可用');
  check(await mobile.locator('.product-card').first().evaluate(element =>
    element.querySelector('.price').getBoundingClientRect().bottom <= innerHeight),
  '手机首屏可看到首件商品价格');
  [mobile]=await Promise.all([mobile.waitForEvent('popup'),mobile.locator('.product-picture').first().click()]);
  await mobile.locator('#detail-photo').waitFor();
  await screenshot(mobile, 'mobile-detail.png');
  await noOverflow(mobile, '手机商品详情无横向溢出');

  const admin = await watch({width: 1440, height: 1000});
  await login(admin, 'admin01', true);
  check(await admin.locator('#header-search-form').isHidden(), '管理员页面保留角色隔离');
  await screenshot(admin, 'desktop-admin.png');
  assert.deepEqual(errors, [], '不应有JavaScript运行错误');
  assert.deepEqual(failedRequests, [], '不应出现失败的资源或API请求');
  passed.push('所有页面无JavaScript错误及失败请求');
} finally {
  for (const {page, id} of created) {
    const session = await (await page.request.get(base + '/api/auth/session')).json();
    const result = await page.request.delete(base + '/api/products/' + id,
      {headers: {'X-CSRF-Token': session.csrf}});
    assert.equal(result.status(), 204, '清理临时商品');
  }
  if (legacyRestore) {
    const {page, original, input} = legacyRestore;
    const session = await (await page.request.get(base + '/api/auth/session')).json();
    assert.equal((await page.request.put(base + '/api/products/101', {
      headers: {'X-CSRF-Token': session.csrf}, data: input
    })).status(), 200, '恢复旧商品编辑前的内容');
    if (original.audit_status === '通过') {
      const cleanup = await playwright.request.newContext({baseURL: base});
      let adminSession = await (await cleanup.get('/api/auth/session')).json();
      adminSession = await (await cleanup.post('/api/auth/login', {
        headers: {'X-CSRF-Token': adminSession.csrf},
        data: {account: 'admin01', password: process.env.ACCEPTANCE_ADMIN_PASSWORD, role: 'ADMIN'}
      })).json();
      assert.equal((await cleanup.put('/api/admin/products/101/audit', {
        headers: {'X-CSRF-Token': adminSession.csrf},
        data: {agree: true, note: original.audit_note || '信息完整，审核通过'}
      })).status(), 200, '恢复旧商品审核状态');
      await cleanup.dispose();
    }
  }
  await writeFile(resolve(out, '../browser-results.json'), JSON.stringify({passed, errors, failedRequests}, null, 2));
  await browser.close();
}
console.log(JSON.stringify({passed, errors, failedRequests}, null, 2));
