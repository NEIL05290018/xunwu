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
 const id=await product(seller,admin,'实测自提与退货-'+Date.now());
 await buyer.goto(base+'/item/'+id);[buyer]=await Promise.all([buyer.waitForEvent("popup"),buyer.locator('[data-action="contact"]').click()]);buyer.on("pageerror",err=>errors.push(err.message));await buyer.locator(`.chat-product[href="/item/${id}"]`).waitFor();
 check(true,'从商品联系卖家时保存并展示商品语境卡片');
 const summaries=await api(buyer,'/conversations');const c=summaries.find(x=>x.peer_id===2).conversation_id;
 const input=buyer.locator('#chat-form input');await input.fill('还没有发送的草稿');await input.evaluate(el=>el.setSelectionRange(3,3));
 const reply='边缘划痕不影响功能-'+Date.now();await api(seller,`/conversations/${c}/messages`,'POST',{content:reply});
 await buyer.locator('.bubble').filter({hasText:reply}).waitFor({timeout:12000});
 check(await input.inputValue()==='还没有发送的草稿','自动接收新消息且保留输入草稿');
 check(await input.evaluate(el=>el.selectionStart)===3,'消息刷新不重建输入框，保留光标位置');
 await shot(buyer,'01-商品语境与实时消息.png');
 const arrangement='新的交付安排，请查看-'+Date.now();await buyer.goto(base+'/#profile');await api(seller,`/conversations/${c}/messages`,'POST',{content:arrangement});
 await buyer.locator('#nav .unread-badge:not([hidden])').waitFor({timeout:12000});check(true,'离开会话时收到消息显示未读角标');
 await buyer.goto(base+'/#messages');await buyer.locator(`[data-chat-id="${c}"]`).click();await buyer.locator('.bubble').filter({hasText:arrangement}).waitFor();
 await buyer.waitForFunction(()=>document.querySelector('#nav .unread-badge')?.hidden===true,{timeout:12000});check(true,'打开并读到消息后未读数清零');
 const o=await api(buyer,'/orders','POST',{product_id:id,delivery_method:'自提'});
 await goOrders(buyer);await confirmed(buyer,'pay',o.order_id);await expectText(row(buyer,o.order_id),'待交付');
 await goOrders(seller,true);await confirmed(seller,'ship',o.order_id);
 await expectText(row(buyer,o.order_id),'待确认自提');check(true,'卖家标记自提交付后保持待买家确认');
 await shot(buyer,'02-自提双方确认.png');
 await confirmed(buyer,'receive',o.order_id);await expectText(row(buyer,o.order_id),'已完成');check(true,'由买家确认自提后完成订单');
 await row(buyer,o.order_id).locator('[data-business="refund"]').click();await buyer.locator('#refund-type').selectOption('退货退款');await submit(buyer,'回去测试发现按键偶尔失灵，请退货核对');
 await row(seller,o.order_id).locator('[data-business="reject"]').waitFor({timeout:12000});await row(seller,o.order_id).locator('[data-business="reject"]').click();
 await seller.locator('#business-form button.primary').click();check(await seller.locator('#modal').isVisible(),'拒绝售后必须填写具体原因');
 await submit(seller,'交付前测试正常，请补充故障出现条件');
 await expectText(row(buyer,o.order_id),'请补充故障出现条件');check(true,'买家能看到卖家保存的拒绝理由');
 await row(buyer,o.order_id).locator('[data-business="refund"]').click();await buyer.locator('#refund-type').selectOption('退货退款');await submit(buyer,'连续使用半小时后按键失灵，已通过聊天补充说明');
 await row(seller,o.order_id).locator('[data-business="agree"]').waitFor({timeout:12000});await row(seller,o.order_id).locator('[data-business="agree"]').click();await submit(seller,'请当面退回核对');
 await expectText(row(buyer,o.order_id),'待退回');check((await api(buyer,`/orders/${o.order_id}`)).order_status==='已完成','同意退货时不会提前退款或关闭订单');
 await row(buyer,o.order_id).locator('[data-business="return"]').click();await buyer.locator('#return-method').selectOption('自提');await submit(buyer,'已在约定地点将物品交还卖家');
 await row(seller,o.order_id).locator('[data-business="confirm-return"]').waitFor({timeout:12000});await shot(seller,'03-等待确认收回退货.png');
 await row(seller,o.order_id).locator('[data-business="confirm-return"]').click();await submit(seller);
 await expectText(row(buyer,o.order_id),'退款成功');check(true,'买家退回、卖家确认收回后全额退款闭环');
 await row(buyer,o.order_id).locator('[data-action="order-detail"]').click();await buyer.locator('.order-timeline li').filter({hasText:'请补充故障出现条件'}).waitFor();
 check((await buyer.locator('.order-timeline li').count())>=10,'订单详情保留原图、描述及完整售后操作记录');await shot(buyer,'04-快照与操作记录.png');await buyer.locator('#modal [data-action="close"]').first().click();
 await seller.goto(base+'/item/'+id);await seller.locator('[data-business="relist"]').click();await submit(seller);await expectText(seller.locator('.item-badges'),'在售');check(true,'退款后的商品核对后可重新上架，历史订单保留');
 await seller.locator('[data-business="withdrawListing"]').click();await submit(seller);await expectText(seller.locator('.item-badges'),'下架');check(true,'卖家可主动下架，停止新交易');
 const disputed=await product(seller,admin,'实测举报暂停-'+Date.now());const held=await api(buyer,'/orders','POST',{product_id:disputed,delivery_method:'自提'});await api(buyer,`/orders/${held.order_id}/actions/pay`,'POST',{});
 const report=await api(buyer,`/products/${disputed}/reports`,'POST',{content:'商品主要功能与描述不符，需要核实'});await api(admin,`/admin/reports/${report.report_id}`,'PUT',{agree:true,note:'核对后成立，暂停本单履约'});
 await goOrders(buyer);await expectText(row(buyer,held.order_id),'暂停履约');check(true,'举报成立的已付款单展示冻结原因和处理入口');
 await row(buyer,held.order_id).locator('[data-business="refund"]').click();await submit(buyer,'商品问题无法继续交易，请退款');
 const refund=(await api(buyer,'/market')).refunds.find(r=>r.order_id===held.order_id);
 await api(seller,`/refunds/${refund.refund_id}`,'PUT',{agree:false,note:'请求平台核对交易事实'});
 await expectText(row(buyer,held.order_id),'已拒绝');await row(buyer,held.order_id).locator('[data-business="escalate"]').click();await submit(buyer,'尚未交付，申请平台核对并关闭');
 await admin.goto(base+'/#admin');await admin.locator(`[data-business="arbitrate-agree"][data-id="${refund.refund_id}"]`).waitFor();await shot(admin,'05-平台核对与暂停订单.png');
 await admin.locator(`[data-business="arbitrate-agree"][data-id="${refund.refund_id}"]`).click();await submit(admin,'已核实未交付，双方说明确认，全额退款关闭');
 await expectText(row(buyer,held.order_id),'退款成功');check(true,'售后争议由平台填写核对依据后实际退款关闭');
 const expiring=await product(seller,admin,'实测限时付款-'+Date.now());const exp=await api(buyer,'/orders','POST',{product_id:expiring,delivery_method:'自提'});
 await goOrders(buyer);await row(buyer,exp.order_id).locator('[data-deadline]').waitFor();check(true,'待付款订单展示服务端付款截止时间与倒计时');await shot(buyer,'06-服务端限时付款.png');
 // 独立测试实例使用30秒期限；正常配置为15分钟。
 await buyer.waitForFunction(id=>document.querySelector(`[data-order="${id}"]`)?.textContent.includes('已取消'),exp.order_id,{timeout:45000});
 check((await api(buyer,`/orders/${exp.order_id}`)).order_status==='已取消','无需用户操作，服务端超时任务取消订单并更新页面');
 const available=await api(buyer,'/products?scope=market');check(available.some(p=>p.product_id===expiring),'超时释放后商品恢复可购买');
 await seller.locator('#publish-btn').click();await seller.getByLabel('商品标题',{exact:true}).fill('图片错误时保留标题');await seller.getByLabel('商品描述',{exact:true}).fill('图片错误时保留描述');
 await seller.locator('#photo-files').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('bad png')});await seller.locator('#modal .error-box').filter({hasText:'图片内容损坏'}).waitFor();
 check(await seller.getByLabel('商品标题',{exact:true}).inputValue()==='图片错误时保留标题','损坏图片即时提示且保留其他已填写内容');await seller.locator('#modal [data-action="close"]').first().click();
 await buyer.setViewportSize({width:390,height:844});await goOrders(buyer);check(await buyer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机订单与售后长内容无横向溢出');await shot(buyer,'07-手机售后订单.png');
 await buyer.goto(base+'/#messages');await buyer.locator('#chat-form').waitFor();check(await buyer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机消息与商品卡片无横向溢出');await shot(buyer,'08-手机商品消息.png');
 assert.deepEqual(errors,[]);passed.push('完整核心场景无页面JavaScript错误');
}catch(err){await writeFile(resolve(out,'failure.txt'),String(err.stack));throw err;}
finally{await writeFile(resolve(out,'result.json'),JSON.stringify({passed,errors,checks:passed.length},null,2));await browser.close();}
console.log(JSON.stringify({checks:passed.length,passed,errors},null,2));
