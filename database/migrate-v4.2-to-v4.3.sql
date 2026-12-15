CREATE TABLE IF NOT EXISTS offers (
 offer_id INT AUTO_INCREMENT PRIMARY KEY,
 product_id INT NOT NULL, buyer_id INT NOT NULL,
 list_cents INT NOT NULL, bid_cents INT NOT NULL,
 state VARCHAR(12) NOT NULL DEFAULT '待答复',
 created_at DATETIME NOT NULL, expires_at DATETIME NOT NULL,
 order_id INT NULL UNIQUE,
 open_buyer INT GENERATED ALWAYS AS (IF(state IN ('待答复','已接受'),buyer_id,NULL)) STORED,
 UNIQUE KEY uq_live_bid(product_id,open_buyer),
 KEY ix_buyer_bid(buyer_id,offer_id),
 FOREIGN KEY(product_id) REFERENCES products(product_id) ON DELETE CASCADE,
 FOREIGN KEY(buyer_id) REFERENCES users(user_id),
 FOREIGN KEY(order_id) REFERENCES orders(order_id),
 CHECK (bid_cents>0 AND bid_cents<list_cents),
 CHECK (expires_at>created_at),
 CHECK (state IN ('待答复','已接受','已拒绝','已撤回','已失效','已成交')),
 CHECK ((state='已成交')=(order_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS trade_deadlines (
 order_id INT PRIMARY KEY,
 stage VARCHAR(16) NOT NULL,
 due_at DATETIME NOT NULL,
 KEY ix_due(stage,due_at),
 FOREIGN KEY(order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
 CHECK (stage IN ('交付','快递签收','售后申请'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
