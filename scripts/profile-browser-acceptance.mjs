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
try{
 const a=await actor('19900000001'),b=await actor('19900000002'),admin=await actor('admin01',true);
 a.setDefaultTimeout(6500);
 const p=await product(a,admin,'发布的台灯'+Date.now()),q=await product(b,admin,'买入的台灯'+Date.now());
 const buy=(page,pid)=>api(page,'/orders','POST',{product_id:pid,delivery_method:'自提'});
 const sold=await buy(b,p),bought=await buy(a,q);
 const navigate=async label=>{
   await a.locator('.account-nav').getByRole('link',{name:label,exact:true}).click();
   await a.locator('.account-nav a[aria-current]').filter({hasText:label}).waitFor();
 };
 await a.goto(base+'/#profile');await a.locator('.my-listing').first().waitFor();
 await a.locator('[data-action=listing-tab][data-value=交易中]').click();
 check(await a.locator('.my-listing input[value="'+p+'"]').count()===1,'交易中显示本人发布商品');
 check(await a.locator('.my-listing input[value="'+q+'"]').count()===0,'排除买入商品');
 await a.reload();await a.locator('[data-value=交易中][aria-pressed=true]').waitFor();
 await a.locator('[data-action=listing-tab][data-value=全部]').click();
 await a.locator('.my-listing img').evaluateAll(imgs=>Promise.all(imgs.map(img=>{img.loading='eager';return img.decode().catch(()=>{});})));
 await a.screenshot({path:resolve(out,'profile.jpg')});
 const manage=a.locator('.my-listing').filter({has:a.locator('input[value="'+p+'"]')});
 await manage.getByText('查看卖出订单').click();
 await row(a,sold.order_id).waitFor();
 check(await a.locator('.account-nav [aria-current]').innerText().then(t=>t.includes('我卖出的')),'发布卡片直达卖出订单');
 await navigate('我发布的');
 await a.locator('.my-listing [data-action=edit-product]').first().click();await a.locator('#publish-form').waitFor();
 await a.locator('#publish-form [data-action=close]').click();
 check(true,'发布卡片编辑');
 const shelf=a.locator('.my-listing [data-business=withdrawListing]').first();
 const shelfId=await shelf.getAttribute('data-id');
 const action=kind=>a.locator('.my-listing [data-business="'+kind+'"][data-id="'+shelfId+'"]');
 await shelf.click();await a.locator('#business-form .primary').click();
 await action('relist').click();await a.locator('#business-form .primary').click();
 await action('withdrawListing').waitFor();
 check(true,'下架后重新上架');
 await navigate('我卖出的');
 check(await row(a,sold.order_id).count()===1&&await row(a,bought.order_id).count()===0,'卖出订单隔离');
 await a.locator('[data-action=order-tab][data-value=待付款]').click();await a.reload();
 await a.locator('[data-action=order-tab].active[data-value=待付款]').waitFor();
 check(await row(a,sold.order_id).getByText('联系买家').count()===1,'卖出角色及筛选刷新');
 await navigate('我买到的');
 check(await row(a,sold.order_id).count()===0&&await row(a,bought.order_id).getByText('模拟付款').count()===1,'买入订单操作');
 await a.goBack();await a.locator('.account-nav [aria-current][href="/#profile/sold"]').waitFor();
 await navigate('我的收藏');await navigate('收货地址');await a.locator('[data-action=address]').first().click();await a.locator('#address-form').waitFor();
 check(true,'返回卖出、收藏和新增地址');assert.deepEqual(errors,[]);console.log(passed);
}finally{await browser.close()}