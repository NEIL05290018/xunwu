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
 let buyer,detail,chat,seller;
 try{
 buyer=await actor('19900000001');seller=await actor('19900000002');const admin=await actor('admin01',true);
 const pid=await product(seller,admin,'随身相机套装-'+Date.now());
 await buyer.reload();await buyer.locator('.product-card').first().waitFor();
 await buyer.locator('img').evaluateAll(xs=>Promise.all(xs.map(x=>{x.loading='eager';return x.decode().catch(()=>{});}))); await buyer.screenshot({path:'home.jpg'});
 const link=buyer.locator('.product-picture[href="/item/'+pid+'"]');
 [detail]=await Promise.all([buyer.waitForEvent('popup'),link.click()]);
 await detail.locator('[data-action="buy"]').click({timeout:7000});check(buyer.url().indexOf('/item/')<0,'保留首页');
 await detail.locator('#delivery').selectOption('快递');
 check((await detail.locator('#address-preview').innerText()).length>8,'快递显示地址');
 check((await detail.locator('#buy-total').innerText()).includes('129.45'),'含运费合计');
 await detail.screenshot({path:'checkout.jpg'});
 await detail.locator('[data-action="close"]').last().click();await detail.screenshot({path:'item.jpg'});
 [chat]=await Promise.all([detail.waitForEvent('popup'),detail.locator('[data-action="contact"]').click()]);
 await chat.locator('#deal-strip [data-action="bid"]').waitFor({timeout:8000});
 await chat.locator('#chat-form input').fill('可以 80 元吗？');await chat.locator('#chat-form button').click();
 await seller.goto(base+'/#messages');await seller.locator('#deal-strip [data-action="private"]').click({timeout:8000});
 await seller.locator('#special-amount').fill('80');await seller.locator('#private-form button.primary').click();
 await seller.locator('#modal').waitFor({state:'hidden',timeout:5000});
 await chat.locator('#chat-refresh').click();
 await chat.getByText('按专拍价购买',{exact:true}).waitFor({timeout:9000});
 await chat.screenshot({path:'chat.jpg'});
 await chat.locator('#deal-strip [data-action="buy"]').click();
 await chat.locator('#delivery').selectOption('自提'); check((await chat.locator('#buy-total').innerText()).includes('80'),'专拍价正确');
 // 买家停留在旧弹窗时，卖家改价，旧请求必须失败。
 async function changePrice(price){
   await seller.locator('#deal-strip [data-action="private"]').click({timeout:5000});
   await seller.locator('#special-amount').fill(String(price));
   await seller.locator('#private-form .primary').click();
   await seller.locator('#modal').waitFor({state:'hidden',timeout:5000});
 }
 await changePrice(79);
 await chat.locator('#buy-form .primary').click();
 await chat.locator('#modal .error-box').waitFor({timeout:5000});
 check(!(await api(chat,'/orders')).some(x=>x.product_id===pid),'旧价格提交被拦截');
 await chat.locator('#modal .close').click();
 await seller.locator('[data-action="cancel-private"]').click();await seller.locator('#private-form .primary').click();
 await seller.locator('#modal').waitFor({state:'hidden'});
 await chat.locator('#chat-refresh').click();await chat.locator('#deal-strip [data-action="bid"]').waitFor({timeout:5000});
 check(true,'撤价后恢复普通购买');
 await changePrice(80);
 const other=await product(seller,admin,'同会话第二件商品-'+Date.now());
 await api(buyer,'/conversations','POST',{peer_id:2,product_id:other});
 await chat.locator('#chat-refresh').click();
 await chat.locator('#chat-item option[value="'+other+'"]').waitFor({state:'attached',timeout:8000});
 await chat.locator('#chat-item').selectOption(String(other));
 check(!(await chat.locator('#deal-strip').innerText()).includes('专拍价'),'同一会话切换商品不串价');
 await chat.locator('#chat-item').selectOption(String(pid));
 await chat.setViewportSize({width:390,height:844});
 check(await chat.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'移动端聊天不溢出');
 await chat.locator('#deal-strip [data-action="buy"]').click();
 await chat.locator('#delivery').selectOption('自提');


 await chat.locator('#buy-form .primary').click();await chat.locator('#modal').waitFor({state:'hidden',timeout:5000});
 const o=(await api(chat,'/orders')).find(x=>x.product_id===pid);check(o.deal_price_cents===8000,'专拍价成交');
 await buyer.setViewportSize({width:390,height:844});await buyer.evaluate(()=>scrollTo(0,0));await buyer.screenshot({path:'phone.jpg'});
 check(await buyer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'移动首页宽度');
 assert.deepEqual(errors,[]);console.log(passed);
 }catch(ex){
 console.log(errors,ex.message);for(const [i,p] of [buyer,seller,detail,chat].entries())if(p)await p.screenshot({path:'failed'+i+'.jpg'}).catch(()=>{});throw ex;
 }finally{await browser.close();}


