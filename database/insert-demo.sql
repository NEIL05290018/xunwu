-- MySQL 8.0.16+：只在已执行 schema.sql 的空库执行；无需与应用自动种子重复执行。
-- 虚构教学数据：管理员 admin01/admin02 密码 DemoAdmin_2026；用户19900000001..005 密码 DemoUser_2026。
-- 密码是演示专用；每个账号独立 PBKDF2 盐。数据库连接密码由您自己设置。
-- 来源：上传的插入数据.sql，移除旧版字段和 conversation_products 表，成色并入描述，替换缺失图片，扩充6件展示商品。
SET NAMES utf8mb4;
START TRANSACTION;
INSERT INTO `admins` (`admin_id`,`login_name`,`password_hash`) VALUES (1,'admin01','210000:lpJkvF4L/yugl3m1ZJy8Mg==:Qon7y5E4sJC4jTha4CCm+6pNJN6iE7NIdgSLJlBzSLw=');
INSERT INTO `admins` (`admin_id`,`login_name`,`password_hash`) VALUES (2,'admin02','210000:SoUaoNIkWRCH/8r5SL2lHg==:P+3gvk0uVQ5qtNExEA5mUZ6obQoqydy2AM9dPH7JjgA=');
INSERT INTO `users` (`user_id`,`nickname`,`phone`,`account_status`,`password_hash`) VALUES (1,'林同学','19900000001','正常','210000:X4snTK1faUbseAFA1L3qSw==:h2+/I0q5EWjAWf/8VLIzpuBQ0BPuud45e7Em3ne21Rs=');
INSERT INTO `users` (`user_id`,`nickname`,`phone`,`account_status`,`password_hash`) VALUES (2,'陈同学','19900000002','正常','210000:b681VoSYxPBVJP/taZfVdQ==:FszTKH/Gv4biNyqnv3IeDPPRcMz6v4XP3mIbL/4D74o=');
INSERT INTO `users` (`user_id`,`nickname`,`phone`,`account_status`,`password_hash`) VALUES (3,'周同学','19900000003','正常','210000:SCc5FUYMgc+x0CTOkaShAg==:waKGDYUWTF8+K5P5MSXbH+ln3CwyIx7tJgu/F02r3GY=');
INSERT INTO `users` (`user_id`,`nickname`,`phone`,`account_status`,`password_hash`) VALUES (4,'李同学','19900000004','正常','210000:qo//FJ0jUFEe8aJDvdjofg==:Dv7veviB5jM/x9T4HOJLAuIlX/ODMtVywJUQ+MM8lwg=');
INSERT INTO `users` (`user_id`,`nickname`,`phone`,`account_status`,`password_hash`) VALUES (5,'赵同学','19900000005','正常','210000:AYYciqoT/r7GP38Q52ENSg==:fwZl7VCPPtT8O8cOPsih4IQ6sWJtFYHrBJrSpjWBATQ=');
INSERT INTO `addresses` (`address_id`,`user_id`,`recipient_name`,`recipient_phone`,`detail_address`) VALUES (1,1,'演示收件人1','19900000001','重庆市重庆市北碚区虚构示例路1号');
INSERT INTO `addresses` (`address_id`,`user_id`,`recipient_name`,`recipient_phone`,`detail_address`) VALUES (2,2,'演示收件人2','19900000002','重庆市重庆市北碚区虚构示例路2号');
INSERT INTO `addresses` (`address_id`,`user_id`,`recipient_name`,`recipient_phone`,`detail_address`) VALUES (3,3,'演示收件人3','19900000003','重庆市重庆市北碚区虚构示例路3号');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (101,1,'机械键盘','九成新，机械键盘，个人闲置；演示数据，不对应真实交易。',18000,'数码配件',1,1,'在售','通过',1,'信息完整，审核通过');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (102,2,'二手显示器','九成新，二手显示器，个人闲置；演示数据，不对应真实交易。',45000,'数码设备',0,1,'已售','通过',1,'信息完整，审核通过');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (103,3,'算法导论','九成新，算法导论，个人闲置；演示数据，不对应真实交易。',6000,'图书教材',1,1,'锁定','通过',1,'信息完整，审核通过');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (105,5,'蓝牙耳机','九成新，蓝牙耳机，个人闲置；演示数据，不对应真实交易。',12000,'数码配件',1,1,'锁定','通过',1,'信息完整，审核通过');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (106,1,'无线鼠标','九成新，无线鼠标，个人闲置；演示数据，不对应真实交易。',7500,'数码配件',1,1,'下架','通过',1,'信息完整，审核通过');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (107,2,'无线路由器','九成新，无线路由器，个人闲置；演示数据，不对应真实交易。',9000,'数码设备',1,1,'在售','通过',1,'信息完整，审核通过');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (111,3,'双肩背包','九成新，双肩背包，个人闲置；演示数据，不对应真实交易。',5000,'生活用品',1,1,'草稿','待审核',NULL,NULL);
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (112,2,'富士风格复古相机','相机外观保存完好，功能正常。附相机包与充电线，欢迎当面试机。',128000,'数码设备',1,1,'在售','通过',1,'演示商品，信息完整');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (113,3,'奶油色阅读台灯','暖光台灯，三个亮度档位。灯罩有轻微使用痕迹，搬宿舍转出。',4500,'生活用品',1,1,'在售','通过',1,'演示商品，信息完整');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (114,4,'城市通勤自行车','单速通勤车，刹车灵敏，刚做过基础保养。仅限校内自提。',32000,'运动户外',0,1,'在售','通过',1,'演示商品，信息完整');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (115,5,'轻便帆布托特包','米色帆布包，可放下笔记本电脑，洗净后闲置。',2800,'服饰箱包',1,1,'在售','通过',1,'演示商品，信息完整');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (116,2,'极简桌面小音箱','USB 供电的小音箱，声音清晰。附连接线，可自提或快递。',8500,'数码配件',1,1,'在售','通过',1,'演示商品，信息完整');
INSERT INTO `products` (`product_id`,`seller_id`,`title`,`description`,`price_cents`,`category`,`support_express`,`support_pickup`,`product_status`,`audit_status`,`audit_admin_id`,`audit_note`) VALUES (117,4,'手冲咖啡分享壶','耐热玻璃分享壶，容量 500ml，无磕碰。毕业清理闲置。',3900,'生活用品',1,1,'在售','通过',1,'演示商品，信息完整');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1011,101,'/assets/keyboard.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1012,101,'/assets/keyboard-detail.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1021,102,'/assets/monitor.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1031,103,'/assets/book.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1051,105,'/assets/headphones.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1061,106,'/assets/mouse.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1071,107,'/assets/router.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1111,111,'/assets/bag.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1121,112,'/assets/camera.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1131,113,'/assets/lamp.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1141,114,'/assets/bike.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1151,115,'/assets/bag.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1161,116,'/assets/speaker.svg');
INSERT INTO `product_images` (`image_id`,`product_id`,`image_url`) VALUES (1171,117,'/assets/coffee.svg');
INSERT INTO `orders` (`order_id`,`product_id`,`buyer_id`,`snapshot_title`,`deal_price_cents`,`shipping_fee_cents`,`delivery_method`,`recipient_name`,`recipient_phone`,`recipient_address`,`order_status`,`carrier`,`tracking_no`,`created_at`) VALUES (201,102,1,'二手显示器',40000,0,'自提',NULL,NULL,NULL,'已完成',NULL,NULL,'2026-10-10 09:00:00');
INSERT INTO `orders` (`order_id`,`product_id`,`buyer_id`,`snapshot_title`,`deal_price_cents`,`shipping_fee_cents`,`delivery_method`,`recipient_name`,`recipient_phone`,`recipient_address`,`order_status`,`carrier`,`tracking_no`,`created_at`) VALUES (202,103,2,'算法导论',5500,600,'快递','演示收件人2','19900000002','重庆市北碚区虚构示例路2号','待付款',NULL,NULL,'2026-10-18 15:00:00');
INSERT INTO `orders` (`order_id`,`product_id`,`buyer_id`,`snapshot_title`,`deal_price_cents`,`shipping_fee_cents`,`delivery_method`,`recipient_name`,`recipient_phone`,`recipient_address`,`order_status`,`carrier`,`tracking_no`,`created_at`) VALUES (204,105,1,'蓝牙耳机',11000,800,'快递','演示收件人1','19900000001','重庆市北碚区虚构示例路1号','待收货','演示快递','DEMO_SHIP_204','2026-10-14 09:00:00');
INSERT INTO `orders` (`order_id`,`product_id`,`buyer_id`,`snapshot_title`,`deal_price_cents`,`shipping_fee_cents`,`delivery_method`,`recipient_name`,`recipient_phone`,`recipient_address`,`order_status`,`carrier`,`tracking_no`,`created_at`) VALUES (205,106,4,'无线鼠标',7000,0,'自提',NULL,NULL,NULL,'已退款',NULL,NULL,'2026-10-14 09:00:00');
INSERT INTO `orders` (`order_id`,`product_id`,`buyer_id`,`snapshot_title`,`deal_price_cents`,`shipping_fee_cents`,`delivery_method`,`recipient_name`,`recipient_phone`,`recipient_address`,`order_status`,`carrier`,`tracking_no`,`created_at`) VALUES (206,107,5,'无线路由器',8500,600,'快递','演示收件人5','19900000005','重庆市北碚区虚构示例路5号','已取消',NULL,NULL,'2026-10-14 09:00:00');
INSERT INTO `conversations` (`conversation_id`,`initiator_id`,`peer_id`,`created_at`) VALUES (301,1,2,'2026-10-09 12:00:00');
INSERT INTO `conversations` (`conversation_id`,`initiator_id`,`peer_id`,`created_at`) VALUES (302,2,3,'2026-10-09 12:00:00');
INSERT INTO `messages` (`message_id`,`conversation_id`,`sender_id`,`content`,`sent_at`) VALUES (11,301,1,'你好，商品还在吗？可以介绍一下使用情况吗？','2026-10-09 12:01:00');
INSERT INTO `messages` (`message_id`,`conversation_id`,`sender_id`,`content`,`sent_at`) VALUES (12,301,2,'还在，使用情况已写在描述里，交付方式可以协商。','2026-10-09 12:02:00');
INSERT INTO `messages` (`message_id`,`conversation_id`,`sender_id`,`content`,`sent_at`) VALUES (21,302,2,'你好，商品还在吗？可以介绍一下使用情况吗？','2026-10-09 12:01:00');
INSERT INTO `messages` (`message_id`,`conversation_id`,`sender_id`,`content`,`sent_at`) VALUES (22,302,3,'还在，使用情况已写在描述里，交付方式可以协商。','2026-10-09 12:02:00');
INSERT INTO `refunds` (`refund_id`,`order_id`,`reason`,`refund_status`,`admin_id`,`admin_opinion`,`created_at`) VALUES (402,205,'尚未交付，协商取消交易','退款成功',NULL,NULL,'2026-10-14 14:00:00');
INSERT INTO `reviews` (`review_id`,`order_id`,`reviewer_id`,`content`,`created_at`) VALUES (601,201,1,'显示器正常，自提很顺利。','2026-10-13 15:00:00');
INSERT INTO `reviews` (`review_id`,`order_id`,`reviewer_id`,`content`,`created_at`) VALUES (602,201,2,'沟通及时，按约定时间到场。','2026-10-13 15:00:00');
INSERT INTO `reports` (`report_id`,`reporter_id`,`product_id`,`reason`,`report_status`,`admin_id`,`handle_note`,`created_at`) VALUES (503,2,106,'描述疑似与图片不一致','成立',2,'信息存在问题，维持下架','2026-10-16 10:00:00');
INSERT INTO `favorites` (`user_id`,`product_id`,`favorited_at`) VALUES (2,101,'2026-10-17 18:00:00');
INSERT INTO `favorites` (`user_id`,`product_id`,`favorited_at`) VALUES (3,101,'2026-10-17 18:00:00');
INSERT INTO `favorites` (`user_id`,`product_id`,`favorited_at`) VALUES (1,107,'2026-10-17 18:00:00');
-- 新建演示库的快照和付款期限；不适用于已有业务库。
UPDATE orders o JOIN products p ON p.product_id=o.product_id SET o.snapshot_description=p.description,
 o.snapshot_image=(SELECT i.image_url FROM product_images i WHERE i.product_id=o.product_id ORDER BY i.image_id LIMIT 1),
 o.payment_deadline=IF(o.order_status='待付款',DATE_FORMAT(DATE_ADD(NOW(),INTERVAL 15 MINUTE),'%Y-%m-%d %H:%i:%s'),NULL);
UPDATE products p SET moderation_hold=IF(EXISTS(SELECT 1 FROM reports r WHERE r.product_id=p.product_id AND r.report_status='成立'),1,0),seller_paused=IF(product_status='下架',1,0);
INSERT INTO order_events(order_id,actor_role,actor_name,action,from_status,to_status,detail,created_at)
 SELECT order_id,'SYSTEM','系统','DEMO_IMPORT',NULL,order_status,'手工导入的课程历史订单，快照按导入商品资料保存；付款期限从导入起计算。',DATE_FORMAT(NOW(),'%Y-%m-%d %H:%i:%s') FROM orders;
COMMIT;
