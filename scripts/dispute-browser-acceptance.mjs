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
 const buyer=await actor('19900000001'),seller=await actor('19900000002'),admin=await actor('admin01',true);
 const id=await product(seller,admin,'退回争议-'+Date.now());
 const o=await api(buyer,'/orders','POST',{product_id:id,delivery_method:'自提'});
 const path='/orders/'+o.order_id;
 await api(buyer,path+'/actions/pay','POST',{});
 await api(seller,path+'/actions/ship','POST',{});
 const r=await api(buyer,path+'/refunds','POST',{content:'测试故障','refund_type':'退货退款'});
 const rp='/refunds/'+r.refund_id;
 await api(seller,rp,'PUT',{agree:true,note:'同意'});
 await api(buyer,rp+'/return','POST',{return_method:'自提',note:'已交回'});
 await api(seller,rp+'/actions/escalate','POST',{content:'需要核实'});
 await admin.goto(base+'/#admin');
 await admin.locator('[data-business="arbitrate-reject"][data-id="'+r.refund_id+'"]').click({timeout:9000});await submit(admin,'退货签字仍需补证');
 await goOrders(buyer);
 await expectText(row(buyer,o.order_id),'待收退货');
 check(await row(buyer,o.order_id).locator('[data-action="receive"]').count()===0,'平台驳回后禁止原订单收货');
 await goOrders(seller,true);
 await row(seller,o.order_id).locator('[data-business="confirm-return"]').click();await submit(seller);
 check((await api(buyer,path)).order_status==='已退款','卖家确认后退款');
 const pid=await product(seller,admin,'快递超时-'+Date.now());
 const address=(await api(buyer,'/market')).addresses.find(a=>a.user_id===1);
 const express=await api(buyer,'/orders','POST',{product_id:pid,delivery_method:'快递',address_id:address.address_id});
 const ep='/orders/'+express.order_id;
 await api(buyer,ep+'/actions/pay','POST',{});
 await api(seller,ep+'/actions/ship','POST',{carrier:'顺丰',tracking_no:'SF123456789'});
 await buyer.waitForTimeout(9000);
 check((await api(buyer,ep)).order_status==='已完成','真实调度快递自动完成');
 assert.deepEqual(errors,[]);console.log(passed);
}finally{await browser.close();}

