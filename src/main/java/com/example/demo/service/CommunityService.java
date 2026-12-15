package com.example.demo.service;

import static com.example.demo.service.BusinessException.Kind.*;

import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.model.*;
import com.example.demo.repository.MarketRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
public class CommunityService extends MarketSupport {
  @org.springframework.beans.factory.annotation.Autowired private TradeRules rules;

  private final OrderWorkflow workflow;
  public CommunityService(MarketRepository repository, ObjectMapper mapper, OrderWorkflow workflow) {
    super(repository, mapper);
    this.workflow = workflow;
  }

  public ConversationResponse conversation(int uid, ConversationInput input) {
    require(input.peer_id() != null, INVALID, "请选择对方用户");
    int peer = input.peer_id();
    require(peer != uid, INVALID, "不能与自己建立会话");
    // 按编号顺序锁两个用户，避免 A→B 与 B→A 并发创建重复会话。
    repository.user().lockById(Math.min(uid, peer));
    repository.user().lockById(Math.max(uid, peer));
    user(uid);
    user(peer);
    Conversation c = repository.conversation().findPair(uid, peer);
    if (c == null) {
      c = new Conversation();
      c.initiator_id = uid;
      c.peer_id = peer;
      c.created_at = now();
      repository.conversation().insert(c);
    }
    if (input.product_id() != null) {
      Product product = product(input.product_id());
      require(product.seller_id == uid || product.seller_id == peer, INVALID, "该商品与会话双方无关");
      require(product.seller_id == uid || "通过".equals(product.audit_status), NOT_FOUND, "商品不存在或尚未公开");
      Message last = repository.message().lastMessage(c.conversation_id);
      if (last == null || !"PRODUCT".equals(last.message_type) || last.sender_id != uid
          || !product.product_id.equals(last.product_id)) {
        Message context = new Message();
        context.conversation_id = c.conversation_id; context.sender_id = uid;
        context.content = "咨询商品：" + product.title; context.sent_at = now();
        context.message_type = "PRODUCT"; context.product_id = product.product_id;
        context.snapshot_title = product.title; context.snapshot_price_cents = product.price_cents;
        repository.message().insert(context);
      }
    }
    return dto(c, ConversationResponse.class);
  }

  public MessageResponse send(int uid, int id, TextInput input) {
    return send(uid,id,input,null);
  }
  public MessageResponse send(int uid, int id, TextInput input,Integer productId) {
    user(uid);
    Conversation c = repository.conversation().findById(id);
    require(c != null, NOT_FOUND, "会话不存在");
    require(c.initiator_id == uid || c.peer_id == uid, FORBIDDEN, "当前用户不属于此会话");
    Message m = new Message();
    m.conversation_id = id;
    m.sender_id = uid;
    if(productId!=null){
      Message card=repository.message().context(id,productId);
      require(card!=null,INVALID,"请先从对应商品发起咨询");
      m.product_id=card.product_id;
      m.snapshot_title=card.snapshot_title;
    }
    m.content = text(input.content(), 500);
    m.sent_at = now();
    repository.message().insert(m);
    return dto(m, MessageResponse.class);
  }

  public ReportResponse report(int uid, int id, TextInput input) {
    user(uid);
    Product p = lockProduct(id);
    require(p.seller_id != uid, INVALID, "不能举报自己的商品");
    require("通过".equals(p.audit_status), FORBIDDEN, "商品尚未公开");
    Report r = new Report();
    r.reporter_id = uid;
    r.product_id = id;
    r.reason = text(input.content(), 500);
    r.report_status = "待处理";
    r.created_at = now();
    repository.report().insert(r);
    return dto(r, ReportResponse.class);
  }

  public ReportResponse decideReport(int aid, int id, DecisionInput input) {
    admin(aid);
    Report initial = repository.report().findById(id);
    require(initial != null, NOT_FOUND, "举报不存在");
    Product p = lockProduct(initial.product_id);
    Report r = repository.report().lockById(id);
    require("待处理".equals(r.report_status), CONFLICT, "举报已处理");
    require(input.agree() != null, INVALID, "请选择处理结果");
    r.report_status = input.agree() ? "成立" : "不成立";
    r.admin_id = aid;
    r.handle_note = text(input.note(), 500);
    repository.report().update(r);
    if (input.agree()) {
      rules.invalidate(p.product_id);
      p.moderation_hold = 1;
      p.product_status = "下架";
      repository.product().update(p);
      for (TradeOrder hint : repository.tradeOrder().findActiveByProduct(p.product_id)) {
        TradeOrder order = lockOrder(hint.order_id);
        String from = order.order_status;
        if ("待付款".equals(order.order_status)) {
          order.order_status = "已取消";
          repository.tradeOrder().update(order);
          workflow.record(order, "ADMIN", aid, "MODERATION_CANCEL", from, "商品举报成立，取消尚未付款订单：" + r.handle_note);
        } else if (java.util.List.of("待交付", "待收货").contains(order.order_status)) {
          rules.pause(order.order_id);
          order.fulfillment_hold = 1;
          order.hold_reason = "商品举报成立，履约暂停：" + r.handle_note;
          repository.tradeOrder().update(order);
          workflow.record(order, "ADMIN", aid, "MODERATION_HOLD", from,
              order.hold_reason + "。可申请售后，平台也可核实后恢复本单或退款关闭");
        } else workflow.record(order, "ADMIN", aid, "PRODUCT_MODERATION", from,
            "交易关联商品被举报下架，历史订单保留：" + r.handle_note);
      }
    }
    return dto(r, ReportResponse.class);
  }

  @Transactional(readOnly = true)
  public java.util.List<com.example.demo.dto.MarketResponses.ChatSummary> conversations(int uid) {
    user(uid);
    return repository.conversation().summaries(uid);
  }

  @Transactional(readOnly = true)
  public java.util.List<MessageResponse> messages(int uid, int id, int after) {
    member(uid, id);
    require(after >= 0, INVALID, "消息位置不能小于0");
    return repository.message().findAfter(id, after).stream().map(m -> dto(m, MessageResponse.class)).toList();
  }

  public void markRead(int uid, int id, Integer last) {
    member(uid, id);
    require(last != null && last >= 0, INVALID, "请提供有效的已读位置");
    if (last > 0) {
      Message message = repository.message().findById(last);
      require(message != null && message.conversation_id == id, INVALID, "已读位置不属于当前会话");
    }
    repository.conversation().markRead(id, uid, last);
  }

  private Conversation member(int uid, int id) {
    user(uid);
    Conversation c = repository.conversation().findById(id);
    require(c != null, NOT_FOUND, "会话不存在");
    require(c.initiator_id == uid || c.peer_id == uid, FORBIDDEN, "当前用户不属于此会话");
    return c;
  }
}
