-- 循物 4.3 · Navicat 分段执行。只查数据，SET 仅更新当前连接的变量。
-- ① 先核对库名，找到本场的报价和订单。未下单时 order_id 为空。
SELECT DATABASE(), @@port, NOW();
SELECT b.offer_id,b.product_id,p.title,b.buyer_id,b.list_cents,b.bid_cents,
 b.state,b.expires_at,b.order_id
FROM offers b JOIN products p ON p.product_id=b.product_id
ORDER BY b.offer_id DESC LIMIT 8;
SELECT order_id,product_id,snapshot_title,deal_price_cents,order_status
FROM orders ORDER BY order_id DESC LIMIT 8;

-- ② 将 0 改成网站上的订单号，选中 SET 行执行。切换订单时再执行一次。
SET @oid=0;
SELECT o.order_id,p.title,o.snapshot_title,p.price_cents AS 标价分,
 o.deal_price_cents AS 成交分,o.shipping_fee_cents AS 运费分,
 o.order_status,p.product_status,o.active_product_id,o.fulfillment_hold,
 o.payment_deadline,d.stage,d.due_at,r.refund_status,r.returned_at
FROM orders o JOIN products p ON p.product_id=o.product_id
LEFT JOIN trade_deadlines d ON d.order_id=o.order_id
LEFT JOIN refunds r ON r.order_id=o.order_id WHERE o.order_id=@oid;

-- ③ 退回、驳回、最终退款时分别重跑。returned_at 是提交退回信息的时间。
SELECT order_id,refund_type,refund_status,reason,seller_reply,returned_at,
 dispute_reason,admin_opinion,processed_at FROM refunds WHERE order_id=@oid;
SELECT event_id,actor_role,action,from_status,to_status,detail,created_at
FROM order_events WHERE order_id=@oid ORDER BY event_id;

-- ④ 一物多卖和议价错配检查，正常都应为零行。
SELECT product_id,COUNT(*) AS occupied FROM orders
WHERE order_status IN ('待付款','待交付','待收货','已完成')
GROUP BY product_id HAVING COUNT(*)>1;
SELECT b.offer_id,o.order_id FROM offers b JOIN orders o ON o.order_id=b.order_id
WHERE b.buyer_id<>o.buyer_id OR b.product_id<>o.product_id OR b.bid_cents<>o.deal_price_cents;

-- ⑤ 双击结果里的 Create Table 查看完整定义。执行计划看 key 和 rows。
SHOW CREATE TABLE favorites;
SHOW CREATE TABLE offers;
SHOW CREATE TABLE orders;
SHOW CREATE TABLE trade_deadlines;
EXPLAIN SELECT event_id,action FROM order_events WHERE order_id=@oid ORDER BY event_id;
EXPLAIN SELECT order_id FROM trade_deadlines
WHERE stage IN ('交付','快递签收') AND due_at<=NOW() ORDER BY due_at LIMIT 100;
