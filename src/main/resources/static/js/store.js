// Cookie 会话由服务器验证；前端不发送用户身份编号。
import {displayImage, isSampleImage} from './product-media.js';
export let db;
export let currentUser=0;
export let account=null;
let csrf='';
let authEpoch=0;
async function request(path,method='GET',body){
  const epoch=authEpoch;
  const headers={};
  if(method!=='GET') headers['X-CSRF-Token']=csrf;
  if(body!==undefined) headers['Content-Type']='application/json';
  let response;
  try {response=await fetch('/api'+path,{method,headers,credentials:'same-origin',body:body===undefined?undefined:JSON.stringify(body)});}
  catch {throw new Error('无法连接服务器，请稍后刷新核对操作结果，避免重复提交。');}
  const raw=await response.text();let data=null;
  try {data=raw?JSON.parse(raw):null;} catch {throw new Error(`服务器响应异常（${response.status}）`);}
  if(!response.ok){
    if(response.status===401&&!path.startsWith('/auth/')&&epoch===authEpoch) {authEpoch++;account=null;currentUser=0;db=null;window.dispatchEvent(new Event('auth-expired'));}
    throw new Error(data?.message||`请求失败（${response.status}）`);
  }
  return data;
}
export async function loadSession(){const epoch=++authEpoch,result=await request('/auth/session');if(epoch!==authEpoch)return;account=result;csrf=account.csrf;currentUser=account.user_id||0;}
export async function login(values,register=false){await request(register?'/auth/register':'/auth/login','POST',values);await initialize();}
export async function logout(){await request('/auth/logout','POST');db=null;await loadSession();}
export async function refresh(){if(!account?.role)return;const epoch=authEpoch,role=account.role,result=await request(role==='ADMIN'?'/admin/dashboard':'/market');if(role==='USER')Object.assign(result,await request('/offers'));if(epoch===authEpoch&&role===account?.role)db=result;}
export async function initialize(){await loadSession();await refresh();}
async function change(path,method,body,admin=false){
  let result;
  try{result=await request(path,method,body,admin);}
  catch(error){try{await refresh();}catch{}throw error;}
  try{await refresh();}catch{throw new Error('操作已完成，但页面刷新失败。请刷新浏览器核对结果。');}
  return result;
}
export function user(id=currentUser){return db.users.find(x=>x.user_id===id);}
export function product(id){return db.products.find(x=>x.product_id===id);}
export function editableImages(id){return db.product_images.filter(x=>x.product_id===id).map(x=>x.image_url);}
export function images(id){return editableImages(id).map(src=>displayImage(src,product(id)));}
export function image(id){return images(id)[0]||'/assets/placeholder.svg';}
export function previewImage(src,id){return displayImage(src,product(id));}
export function sampleImage(id){return editableImages(id).some(src=>isSampleImage(src,product(id)));}
export function liked(id){return db.favorites.some(x=>x.user_id===currentUser&&x.product_id===id);}
export async function favorite(id){await change(`/products/${id}/favorite`,liked(id)?'DELETE':'PUT');}
export async function createOrder(id,method,address,offer_id=null,expected_cents=null,expected_address=null){return change('/orders','POST',{product_id:id,delivery_method:method,offer_id,expected_cents,expected_address,address_id:address||null});}
export async function transition(id,action,payload={}){return change(`/orders/${id}/actions/${action}`,'POST',payload);}
export async function requestRefund(id,reason,type='仅退款'){return change(`/orders/${id}/refunds`,'POST',{content:reason,refund_type:type});}
export async function decideRefund(id,agree,note='',expected_reason,expected_type){return change(`/refunds/${id}`,'PUT',{agree,note,expected_reason,expected_type});}
export async function conversation(peer,productId=null){const result=await change('/conversations','POST',{peer_id:peer,product_id:productId});return result.conversation_id;}
export async function send(id,content){return change(`/conversations/${id}/messages`,'POST',{content});}
export async function publish(id,body){return change('/products'+(id?'/'+id:''),id?'PUT':'POST',body);}
export async function address(id,body){return change('/addresses'+(id?'/'+id:''),id?'PUT':'POST',body);}
export async function review(id,content){return change(`/orders/${id}/reviews`,'POST',{content});}
export async function report(id,content){return change(`/products/${id}/reports`,'POST',{content});}
export async function audit(id,agree,note){return change(`/admin/products/${id}/audit`,'PUT',{agree,note},true);}
export async function decideReport(id,agree,note){return change(`/admin/reports/${id}`,'PUT',{agree,note},true);}
export async function deleteProduct(id){return change(`/products/${id}`,'DELETE');}

export async function searchProducts(values){return request('/products?'+new URLSearchParams(values));}
export async function joinedDetail(id){return request(`/queries/products/${id}`);}
export async function joinedFavorites(){return request('/queries/favorites');}
export async function purchases(){return request('/queries/purchases');}
export async function deleteProducts(ids){return change('/products/batch-delete','POST',{ids});}
export function hasActiveOrder(id){return !!db?.orders?.some(o=>o.product_id===Number(id)&&!['已取消','已退款'].includes(o.order_status));}
export function orderImage(order){return order.snapshot_image?displayImage(order.snapshot_image,{title:order.snapshot_title}):image(order.product_id);}
export async function listing(id,action){return change(`/products/${id}/listing`,'POST',{action});}
export async function orderEvents(id,admin=false){return request(`${admin?'/admin':''}/orders/${id}/events`);}
export async function returnGoods(id,values){return change(`/refunds/${id}/return`,'POST',values);}
export async function refundAction(id,action,content=''){return change(`/refunds/${id}/actions/${action}`,'POST',{content});}
export const denyReturn=(id,content)=>change(`/admin/refunds/${id}/deny-return`,'PUT',{content});
export async function arbitrate(id,agree,note){return change(`/admin/refunds/${id}`,'PUT',{agree,note});}
export async function resolveHold(id,action,note){return change(`/admin/orders/${id}/resolution`,'PUT',{action,note});}
export async function chatSummaries(){return request('/conversations');}
export async function chatMessages(id,after=0){return request(`/conversations/${id}/messages?after=${after}`);}
export async function chatRead(id,last){return request(`/conversations/${id}/read`,'POST',{last_message_id:last});}
export const updates=()=>request('/queries/updates');
export async function chatSend(id,content,pid){return request(`/conversations/${id}/messages`+(pid?'?productId='+Number(pid):''),'POST',{content});}

export const bid=(product_id,bid_cents)=>change('/offers','POST',{product_id,bid_cents});
export const decideBid=(id,action)=>change('/offers/'+id+'/'+action,'POST');

export const setPrivate=(cid,product_id,bid_cents,expected_offer_id)=>change('/conversations/'+cid+'/private-price','POST',{product_id,bid_cents,expected_offer_id});
export async function refreshDeals(pid){
 const epoch=authEpoch,board=await request('/offers'+(pid?'?productId='+Number(pid):''));
 if(epoch===authEpoch&&db&&account?.role==='USER')Object.assign(db,board);
}
