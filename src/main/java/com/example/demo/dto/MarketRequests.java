package com.example.demo.dto;

import java.util.List;

/** 请求 DTO 只接收用户可编辑字段；卖家、买家、状态、编号均由服务器确定。 */
public final class MarketRequests {
  public record ProductInput(
      String title,
      String description,
      Integer price_cents,
      String category,
      Boolean support_express,
      Boolean support_pickup,
      List<String> images) {}

  public record AddressInput(
      String recipient_name, String recipient_phone, String detail_address) {}

  public record OrderInput(Integer product_id, String delivery_method, Integer address_id,Integer offer_id,Integer expected_cents,java.util.List<String> expected_address) {
    public OrderInput(Integer p,String m,Integer a,Integer o,Integer cents){this(p,m,a,o,cents,null);}
    public OrderInput(Integer product,String method,Integer address,Integer offer){this(product,method,address,offer,null);}
    public OrderInput(Integer product,String method,Integer address){this(product,method,address,null);}
  }

  public record ShippingInput(String carrier, String tracking_no) {}

  public record TextInput(String content) {}

  public record ConversationInput(Integer peer_id, Integer product_id) {
    public ConversationInput(Integer peer_id) { this(peer_id, null); }
  }

  public record RefundInput(String content, String refund_type) {}

  public record ReturnInput(String return_method, String carrier, String tracking_no, String note) {}

  public record ReadInput(Integer last_message_id) {}

  public record ListingInput(String action) {}

  public record HoldResolutionInput(String action, String note) {}

  public record DecisionInput(Boolean agree, String note,String expected_reason,String expected_type) {
    public DecisionInput(Boolean agree,String note){this(agree,note,null,null);}
  }
}
