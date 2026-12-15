// Local desktop helper. Credentials stay in memory and are submitted through the normal login form.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { createInterface } from 'node:readline';

const root = fileURLToPath(new URL('../', import.meta.url));
const cfg = {};
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.trim().match(/^([A-Z_0-9]+)=(.*)$/);
    if (m) cfg[m[1]] = m[2];
  }
}
const port = Number(cfg.PORT || 8080);
const base = 'http://127.0.0.1:' + port;
const check = process.argv.includes('--check');
const roles = [
  ['卖家', cfg.XUNWU_SELLER_ACCOUNT || '19900000002', cfg.XUNWU_SELLER_PASSWORD || cfg.XUNWU_DEMO_PASSWORD, 'USER', '#messages', '#chat-body'],
  ['管理员', cfg.XUNWU_ADMIN_ACCOUNT || 'admin01', cfg.XUNWU_ADMIN_PASSWORD, 'ADMIN', '#admin', '.workflow-panel'],
  ['买家', cfg.XUNWU_BUYER_ACCOUNT || '19900000001', cfg.XUNWU_BUYER_PASSWORD || cfg.XUNWU_DEMO_PASSWORD, 'USER', '#discover', '.feed-tabs']
];
let server, browser, stopping = false;
async function cleanup() {
  if (stopping) return;
  stopping = true;
  if (browser) await browser.close().catch(()=>{});
  if (server && server.exitCode === null && !server.killed) server.kill();
}
process.on('SIGINT', async()=>{await cleanup(); process.exit(0);});
process.on('exit',()=>{if(server && server.exitCode===null && !server.killed)server.kill();});

async function engine() {
  try { return (await import('playwright')).chromium; } catch {}
  const module = join(homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright','index.mjs');
  if (existsSync(module)) return (await import(pathToFileURL(module).href)).chromium;
  throw Error('找不到 Playwright。请在项目根目录执行 npm install --no-save --package-lock=false playwright');
}
async function ready() {
  let response;
  try {
    response = await fetch(base+'/', {redirect:'manual',signal:AbortSignal.timeout(3500)});
  } catch (e) {
    if(e.cause?.code==='ECONNREFUSED')return false;
    throw Error('访问本机服务失败，请检查端口和应用启动状态。');
  }
  if (!response.ok || !(await response.text()).includes('<title>循物 · 闲置交易</title>'))
    throw Error('端口已有其他服务或页面版本不匹配，已停止，未填写密码。');
  return true;
}
async function ensureServer() {
  if (await ready()) { console.log('复用正在运行的循物服务，退出时保留它。');return; }
  if (check && !cfg.DB_URL?.includes('_test?')) throw Error('检查模式需要已启动的本机循物服务。');
  const jar=join(root,'release','xunwu-demo-4.3.0.jar');
  if (!existsSync(jar)||!existsSync(envFile))throw Error('请先配置 .env 并确认 release 中有 4.3.0 JAR，或用 IDEA 启动网站。');
  const java=[join(homedir(),'.jdks','openjdk-17.0.2','bin','java.exe'),
    process.env.JAVA_HOME && join(process.env.JAVA_HOME,'bin','java.exe')].find(p=>p&&existsSync(p)) || 'java';
  console.log('正在启动循物，请稍等。使用 .env 指定的数据库，保留原交易时限。');
  server=spawn(java,['-jar',jar,'--server.address=127.0.0.1','--server.port='+port],{
    cwd:root,windowsHide:true,stdio:'ignore',env:{...process.env,...cfg}
  });
  let failed=false;
  server.on('error',()=>{failed=true;});
  for(let i=0;i<60;i++){
    await sleep(1000);
    if(failed||server.exitCode!==null)throw Error('启动失败。请检查 Java、MySQL 和 .env，或用 IDEA 启动查看报错。');
    if(await ready())return;
  }
  throw Error('60 秒内未能启动，请检查 MySQL 和端口。');
}

async function openRole([name,account,password,role,route,selector]) {
  const ctx=await browser.newContext({viewport:null});
  await ctx.addInitScript(label=>{
    const tag=()=>{if(document.title&&!document.title.startsWith(label))document.title=label+document.title;};
    new MutationObserver(tag).observe(document,{childList:true,subtree:true,characterData:true});
    tag();
  },'【'+name+'】');
  const page=await ctx.newPage();
  await page.goto(base+'/'+route,{waitUntil:'domcontentloaded'});
  try{
    const mode=role==='ADMIN'?'admin':'login';
    await page.locator('#auth-form[data-mode="'+mode+'"]').waitFor({timeout:12000});
    if(new URL(page.url()).origin!==base)throw Error();
    await page.locator('#account').fill(account);
    if(!password)throw Error();
    await page.locator('#password').fill(password);
    const [res]=await Promise.all([
      page.waitForResponse(r=>r.url()===base+'/api/auth/login'&&r.request().method()==='POST',{timeout:12000}),
      page.locator('#password').press('Enter')
    ]);
    if(!res.ok())throw Error();
    await page.locator('#auth-form').waitFor({state:'detached',timeout:15000});
    if(new URL(page.url()).hash!==route)await page.goto(base+'/'+route,{waitUntil:'domcontentloaded'});
    await page.locator(selector).first().waitFor({timeout:15000});
    const session=await (await ctx.request.get(base+'/api/auth/session')).json();
    if(session.role!==role)throw Error();
    console.log(name+'已登录，已打开'+({'#messages':'消息','#admin':'管理后台','#discover':'首页'})[route]+'。');
    return {ctx,role,id:session.user_id||session.admin_id};
  }catch{
    await page.locator('#password').fill('',{timeout:500}).catch(()=>{});
    console.log(name+'未自动完成登录，请在该窗口核对账号或手动登录。不会重复尝试。');
    return null;
  }
}
async function main(){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('请检查 .env 的 PORT。');
  if(roles[0][1]===roles[2][1])throw Error('买家和卖家不能使用同一个账号。');
  const chromium=await engine();
  const exe=[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA]
    .filter(Boolean).flatMap(p=>[join(p,'Google/Chrome/Application/chrome.exe'),join(p,'Microsoft/Edge/Application/msedge.exe')]).find(existsSync);
  if(!exe)throw Error('请安装 Chrome 或 Edge。');
  await ensureServer();
  browser=await chromium.launch({executablePath:exe,headless:check,args:['--start-maximized'],ignoreDefaultArgs:['--enable-automation']});
  const users=[];
  for(const item of roles)users.push(await openRole(item));
  if(check){
    if(users.includes(null)||users[0].id===users[2].id)throw Error('角色检查未通过');
    for(const user of users){
      const session=await (await user.ctx.request.get(base+'/api/auth/session')).json();
      if(session.role!==user.role||(session.user_id||session.admin_id)!==user.id)throw Error('会话隔离检查失败');
    }
    console.log('三个独立会话复查通过。');
    return;
  }
  console.log('\n使用 Alt+Tab 切换角色。请保持此窗口运行，可以最小化。');
  console.log('演示结束后回到此处按回车，关闭本次打开的三个窗口'+(server?'及脚本启动的服务。':'。'));
  await new Promise(resolve=>{
    const rl=createInterface({input:process.stdin,output:process.stdout});
    const done=()=>{rl.close();resolve();};
    rl.once('line',done);
    browser.once('disconnected',done);
    const monitor=()=>setTimeout(()=>{if(!browser.contexts().some(c=>c.pages().length))done();},800);
    for(const c of browser.contexts()){
      c.on('page',p=>p.on('close',monitor));
      for(const p of c.pages())p.on('close',monitor);
    }
  });
}
try{await main();}catch(e){console.error(e.message.split('\n')[0]);process.exitCode=1;}finally{await cleanup();}

