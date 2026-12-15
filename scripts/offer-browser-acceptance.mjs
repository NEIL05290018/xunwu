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
 let buyer=await actor('19900000001'),seller=await actor('19900000002'),admin=await actor('admin01',true);
 const pid=await product(seller,admin,'实测议价-'+Date.now());
 await buyer.goto(base+'/item/'+pid);
 [buyer]=await Promise.all([buyer.waitForEvent("popup"),buyer.locator('[data-action="contact"]').click()]);buyer.on("pageerror",err=>errors.push(err.message));
 await buyer.locator('[data-action="bid"]').click({timeout:8000});
 await buyer.locator('#bid-amount').fill('95');
 await buyer.locator('#bid-form button').click();
 await buyer.locator('[data-action="chat-withdraw"]').first().waitFor({timeout:8000});
 await goOrders(seller,true);
 await seller.locator('[data-action="bid-accept"]').first().click();
 await seller.locator('details .review').first().filter({hasText:'已接受'}).waitFor({state:'attached',timeout:8000});
 await goOrders(buyer);
 await buyer.locator('[data-action="bid-buy"]').first().click({timeout:8000});
 await buyer.locator('#delivery').selectOption('自提');
 check((await buyer.locator('#buy-total').innerText()).includes('95'),'订单显示议价');
 await buyer.locator('#buy-form .primary').click();
 await buyer.locator('#modal').waitFor({state:'hidden',timeout:8000});
 const o=(await api(buyer,'/orders')).find(x=>x.product_id===pid);
 check(o.deal_price_cents===9500,'成交金额持久化');
 await api(buyer,'/orders/'+o.order_id+'/actions/pay','POST',{});
 await buyer.waitForTimeout(9000);
 check((await api(buyer,'/orders/'+o.order_id)).order_status==='已退款','真实调度自动退款');
 assert.deepEqual(errors,[]);console.log(passed);
}finally{await browser.close();}

