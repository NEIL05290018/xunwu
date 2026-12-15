import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const base=process.env.ACCEPTANCE_URL;
assert.ok(base&&process.env.ACCEPTANCE_DISPOSABLE==='1','只允许在明确授权的独立测试库运行');
let pw;try{pw=await import('playwright');}catch{pw=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);}
const browser=await pw.chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
const out=resolve('build/core-review');await mkdir(out,{recursive:true});
const passed=[],errors=[],contexts=[];
const check=(condition,label)=>{assert.ok(condition,label);passed.push(label);};
async function actor(account,admin=false){
 const ctx=await browser.newContext({viewport:{width:1440,height:1000}});contexts.push(ctx);const page=await ctx.newPage();
 page.on('pageerror',err=>errors.push(err.message));await page.goto(base);
 if(admin)await page.getByRole('button',{name:'管理员',exact:true}).click();
 await page.getByLabel(admin?'管理员账号':'手机号',{exact:true}).fill(account);
 await page.getByLabel('密码',{exact:true}).fill(admin?process.env.ACCEPTANCE_ADMIN_PASSWORD:process.env.ACCEPTANCE_USER_PASSWORD);
 await page.getByRole('button',{name:'登录',exact:true}).click();
 await page.getByRole('heading',{name:admin?'管理后台':'闲置好物',exact:true}).waitFor();return page;
}
async function api(page,path,method='GET',body){
 const session=await(await page.request.get(base+'/api/auth/session')).json();
 const r=await page.request.fetch(base+'/api'+path,{method,headers:{'X-CSRF-Token':session.csrf},...(body===undefined?{}:{data:body})});
 const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}
 assert.ok(r.ok(),`${method} ${path}: ${r.status()} ${raw}`);return data;
}
async function product(seller,admin,title){
 const p=await api(seller,'/products','POST',{title,description:'九成新，侧面有细微划痕，按键正常；演示核对真实功能与瑕疵。',price_cents:12345,category:'生活用品',support_pickup:true,support_express:true,images:['/assets/lamp.svg']});
 await api(admin,`/admin/products/${p.product_id}/audit`,'PUT',{agree:true,note:'信息完整，核实通过'});return p.product_id;
}
const row=(page,id)=>page.locator(`[data-order="${id}"]`);
async function goOrders(page,sell=false){
 await page.goto(base+'/#profile/orders');await page.getByRole('heading',{name:'个人中心',exact:true}).waitFor();
 if(sell){
  await page.getByRole('link',{name:'我卖出的',exact:true}).click();
  await page.locator('.account-nav a[href="/#profile/sold"][aria-current=page]').waitFor();
 }
}
async function expectText(locator,text){await locator.filter({hasText:text}).waitFor({timeout:12000});}
async function submit(page,note=''){
 if(await page.locator('#business-note').count())await page.locator('#business-note').fill(note);
 await page.locator('#business-form button.primary').click();await page.locator('#modal').waitFor({state:'hidden'});
}
async function confirmed(page,action,id){
 await row(page,id).locator(`[data-action="${action}"]`).click();await page.locator(`[data-action="confirmed-${action}"]`).click();await page.locator('#modal').waitFor({state:'hidden'});
}
async function shot(page,name){await page.screenshot({path:resolve(out,name),fullPage:true});}
try{
 const page=await actor('19900000001');
 await page.setViewportSize({width:1440,height:940});
 check(await page.locator('.zone-goods a').count()===12,'12 links');
 const [item]=await Promise.all([page.waitForEvent('popup'),page.locator('.zone-goods a').first().click()]);
 await item.locator('#detail-photo').waitFor({timeout:6000});await item.close();
 const bar=page.locator('.feed-tabs');
 const original=await page.locator('.product-card').count();
 await page.evaluate(()=>{window.directory=document.querySelector('.market-directory');window.scrollTo(0,180)});
 for(const label of ['摄影摄像','闲置手机','耳机','运动户外','吉他乐器','图书教材','咖啡器具','衣鞋箱包','居家好物','键盘','游戏潮玩']){
  const tab=bar.getByText(label,{exact:true});await tab.click({timeout:3500});
  console.log(label,await page.evaluate(()=>[scrollY,document.querySelector('.feed-tabs [aria-pressed=true]')?.innerText,document.querySelectorAll('.product-card').length]));
  check(await tab.getAttribute('aria-pressed')==='true'&&await page.evaluate(()=>window.directory===document.querySelector('.market-directory')&&scrollY===180&&location.hash!=='#finds')&&await page.locator('.product-card').count()>0,label);
 }
 await bar.getByText('闲置手机',{exact:true}).click();
 check(await page.locator('.product-category').evaluateAll(a=>a.every(x=>x.textContent.includes('手机'))),'分类正确');
 await page.locator('.filter-switch').click();await page.locator('#sort-filter').waitFor({timeout:4000});
 await page.locator('[name=maxPrice]').fill('1');await page.locator('#search-form button').click();
 check(await page.locator('.feed .empty').isVisible(),'空结果在首页');
 await page.locator('.filters [data-action=feed-clear]').click();
 await page.locator('#pickup-filter').check();await page.locator('#sort-filter').selectOption('high');
 check(await page.locator('.feed .product-card').count()>0,'组合筛选');
 await page.reload();await page.locator('.feed .product-card').first().waitFor({timeout:4000});
 check(await page.locator('#pickup-filter').isChecked()&&await page.locator('#sort-filter').inputValue()==='high','刷新保留条件');
 await page.locator('.filters [data-action=feed-clear]').click();await page.locator('.filter-switch').click();
 await bar.getByText('摄影摄像',{exact:true}).click();await page.screenshot({path:'inline.jpg',quality:92});
 await page.locator('.feed-first').click();
 check(await page.locator('.product-card').count()===original,'恢复推荐');

 await page.locator('.bazaar').click();await page.locator('[data-action="reset-filters"].pill').waitFor({timeout:5000});
 check(await page.locator('.product-meta .price').evaluateAll(xs=>xs.length>0&&xs.every(x=>Number(x.textContent.replace(/[¥,]/g,''))<=100)),'deals');
 await page.locator('.pill').click();await page.locator('.zone-tech button').click();
 await page.getByRole('heading',{name:'筛选结果'}).waitFor({timeout:5000});
 assert.deepEqual(errors,[]);console.log(passed);
}finally{await browser.close()}


