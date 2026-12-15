package com.example.demo.mapper;

import com.example.demo.dto.*;
import java.util.List;
import org.apache.ibatis.annotations.Param;

public interface MarketQueryMapper {
  @org.apache.ibatis.annotations.Select("""
      SELECT e.event_id,e.order_id,e.detail,e.created_at,e.to_status,o.snapshot_title
      FROM order_events e JOIN orders o ON e.order_id=o.order_id
      JOIN products p ON o.product_id=p.product_id
      WHERE (o.buyer_id=#{uid} OR p.seller_id=#{uid})
      AND (e.actor_role!='USER' OR e.actor_id!=#{uid})
      ORDER BY e.event_id DESC LIMIT 30
      """)
  List<java.util.Map<String,Object>> updates(@Param("uid") int uid);
  JoinedProduct detail(@Param("uid") int uid, @Param("id") int id);

  List<JoinedProduct> favorites(@Param("uid") int uid);

  List<PurchaseSummary> purchases(@Param("uid") int uid);
}
