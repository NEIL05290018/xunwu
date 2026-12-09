-- v4.1 -> v4.2: BACK UP FIRST, stop the application, select the xunwu database.

-- Run once with ALTER and CREATE privileges. MySQL DDL commits implicitly.

SET NAMES utf8mb4;

ALTER TABLE `products` ADD COLUMN `moderation_hold` INT NOT NULL DEFAULT 0,
  ADD COLUMN `seller_paused` INT NOT NULL DEFAULT 0;

ALTER TABLE `orders` ADD COLUMN `snapshot_description` TEXT NULL,
  ADD COLUMN `snapshot_image` MEDIUMTEXT NULL,
  ADD COLUMN `payment_deadline` VARCHAR(19) NULL,
  ADD COLUMN `fulfillment_hold` INT NOT NULL DEFAULT 0,
  ADD COLUMN `hold_reason` TEXT NULL;

ALTER TABLE `refunds` ADD COLUMN `refund_type` VARCHAR(20) NOT NULL DEFAULT '仅退款',
  ADD COLUMN `seller_reply` TEXT NULL,
  ADD COLUMN `processed_at` VARCHAR(19) NULL,
  ADD COLUMN `return_method` VARCHAR(20) NULL,
  ADD COLUMN `return_carrier` VARCHAR(80) NULL,
  ADD COLUMN `return_tracking_no` VARCHAR(80) NULL,
  ADD COLUMN `returned_at` VARCHAR(19) NULL,
  ADD COLUMN `dispute_reason` TEXT NULL;

ALTER TABLE `conversations` ADD COLUMN `initiator_read_id` INT NOT NULL DEFAULT 0,
  ADD COLUMN `peer_read_id` INT NOT NULL DEFAULT 0;

ALTER TABLE `messages` ADD COLUMN `message_type` VARCHAR(16) NOT NULL DEFAULT 'TEXT',
  ADD COLUMN `product_id` INT NULL,
  ADD COLUMN `snapshot_title` VARCHAR(255) NULL,
  ADD COLUMN `snapshot_price_cents` INT NULL;

ALTER TABLE orders ADD KEY ix_order_expiry (order_status,payment_deadline);

ALTER TABLE refunds DROP CHECK ck_refunds_status;

ALTER TABLE refunds ADD CONSTRAINT ck_refunds_status CHECK (refund_status IN ('待处理','已同意','已拒绝','已撤回','待退回','待收退货','待仲裁','退款成功'));

CREATE TABLE IF NOT EXISTS `order_events` (
  `event_id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT NOT NULL,
  `actor_role` VARCHAR(16) NOT NULL,
  `actor_id` INT NULL,
  `actor_name` VARCHAR(80) NOT NULL,
  `action` VARCHAR(40) NOT NULL,
  `from_status` VARCHAR(40) NULL,
  `to_status` VARCHAR(40) NOT NULL,
  `detail` TEXT NOT NULL,
  `created_at` VARCHAR(19) NOT NULL,
  KEY ix_event_order (`order_id`,`event_id`),
  FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`),
  CONSTRAINT ck_event_role CHECK (actor_role IN ('USER','ADMIN','SYSTEM'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


UPDATE products p SET moderation_hold=IF(EXISTS(SELECT 1 FROM reports r WHERE r.product_id=p.product_id AND r.report_status='成立'),1,0),seller_paused=IF(p.product_status='下架',1,0);

UPDATE orders o JOIN products p ON p.product_id=o.product_id SET o.snapshot_description=p.description,o.snapshot_image=(SELECT i.image_url FROM product_images i WHERE i.product_id=o.product_id ORDER BY i.image_id LIMIT 1),o.payment_deadline=IF(o.order_status='待付款',DATE_FORMAT(DATE_ADD(STR_TO_DATE(o.created_at,'%Y-%m-%d %H:%i:%s'),INTERVAL 15 MINUTE),'%Y-%m-%d %H:%i:%s'),NULL);

INSERT INTO order_events(order_id,actor_role,actor_name,action,from_status,to_status,detail,created_at) SELECT order_id,'SYSTEM','系统','MIGRATE',NULL,order_status,'保留旧订单；旧版未记录操作时间。主图和描述按升级时可取得的商品资料补录。',DATE_FORMAT(NOW(),'%Y-%m-%d %H:%i:%s') FROM orders;

INSERT INTO order_events(order_id,actor_role,actor_name,action,from_status,to_status,detail,created_at)
 SELECT o.order_id,'SYSTEM','系统','MIGRATE_MODERATION',o.order_status,IF(o.order_status='待付款','已取消',o.order_status),'升级核对：历史举报成立的商品停止销售；未付款单取消，已付款未完成单暂停履约，等待平台核对。',DATE_FORMAT(NOW(),'%Y-%m-%d %H:%i:%s')
 FROM orders o JOIN products p ON o.product_id=p.product_id WHERE p.moderation_hold=1 AND o.order_status IN ('待付款','待交付','待收货');
UPDATE orders o JOIN products p ON o.product_id=p.product_id
 SET o.fulfillment_hold=IF(o.order_status IN ('待交付','待收货'),1,0),o.hold_reason='历史商品举报成立，升级后暂停履约，请从售后或平台核对处理',o.order_status=IF(o.order_status='待付款','已取消',o.order_status)
 WHERE p.moderation_hold=1 AND o.order_status IN ('待付款','待交付','待收货');
UPDATE products p SET p.product_status=CASE WHEN p.moderation_hold=1 THEN '下架'
 WHEN EXISTS(SELECT 1 FROM orders o WHERE o.product_id=p.product_id AND o.order_status='已完成') THEN '已售'
 WHEN EXISTS(SELECT 1 FROM orders o WHERE o.product_id=p.product_id AND o.order_status IN ('待付款','待交付','待收货')) THEN '锁定'
 WHEN p.product_status='锁定' THEN IF(p.audit_status='通过' AND p.seller_paused=0,'在售','下架') ELSE p.product_status END;

-- Application startup will expire previously unpaid orders whose deadline has passed. No account passwords are changed.
