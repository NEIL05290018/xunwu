package com.example.demo.service;

import static com.example.demo.service.BusinessException.Kind.*;
import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.model.*;
import com.example.demo.repository.MarketRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
public class TradeService extends MarketSupport {
  @org.springframework.beans.factory.annotation.Autowired private TradeRules rules;
  private final OrderWorkflow workflow;
  public TradeService(MarketRepository repository, ObjectMapper mapper, OrderWorkflow workflow) {
    super(repository, mapper); this.workflow = workflow;
  }

  @Transactional(readOnly = true)
  public List<TradeOrderResponse> find(int uid) {
    user(uid);
    return repository.tradeOrder().findForParticipant(uid).stream()
        .map(o -> dto(o, TradeOrderResponse.class)).toList();
  }

  @Transactional(readOnly = true)
  public TradeOrderResponse detail(int uid, int id) {
    user(uid); TradeOrder order = readOrder(id);
    participant(uid, order, product(order.product_id));
    return dto(order, TradeOrderResponse.class);
  }

  @Transactional(readOnly = true)
  public List<OrderEventResponse> events(int uid, int id) {
    detail(uid, id);
    return workflow.events(id).stream().map(e -> dto(e, OrderEventResponse.class)).toList();
  }

  @Transactional(readOnly = true)
  public List<OrderEventResponse> adminEvents(int aid, int id) {
    admin(aid);
    require(repository.refund().findByOrder(id) != null || readOrder(id).fulfillment_hold == 1,
        FORBIDDEN, "只能核对售后或暂停履约订单的操作记录");
    return workflow.events(id).stream().map(e -> dto(e, OrderEventResponse.class)).toList();
  }

  public TradeOrderResponse create(int uid, OrderInput input) {
    user(uid); require(input.product_id() != null, INVALID, "请提供商品编号");
    Product product = lockProduct(input.product_id());
    require(product.seller_id != uid, FORBIDDEN, "不能购买自己的商品");
    workflow.expireProductLocked(product);
    require(workflow.saleAllowed(product) && "在售".equals(product.product_status), CONFLICT, "商品当前不可购买");
    require(repository.tradeOrder().activeCount(product.product_id) == 0, CONFLICT, "该商品已有有效订单");
    boolean express = "快递".equals(input.delivery_method());
    require(express || "自提".equals(input.delivery_method()), INVALID, "交付方式无效");
    require(express ? product.support_express == 1 : product.support_pickup == 1, INVALID, "商品不支持此交付方式");
    Address address = null;
    if (express) {
      require(input.address_id() != null, INVALID, "请选择自己的收货地址");
      address = repository.address().lockForOrder(input.address_id());
      require(address != null && address.user_id == uid, INVALID, "请选择自己的收货地址");
      require(input.expected_address()==null || input.expected_address().equals(
          List.of(address.recipient_name,address.recipient_phone,address.detail_address)),
          CONFLICT,"收货地址已变化，请重新确认");
    }
    TradeOrder order = new TradeOrder();
    order.product_id = product.product_id; order.buyer_id = uid;
    order.snapshot_title = product.title; order.snapshot_description = product.description;
    List<String> photos = repository.productImage().findUrlsByProduct(product.product_id);
    order.snapshot_image = photos.isEmpty() ? "/assets/placeholder.svg" : photos.get(0);
    order.deal_price_cents = rules.price(product,uid,input.offer_id());
    require(input.expected_cents()==null||input.expected_cents().equals(order.deal_price_cents),
        CONFLICT,"价格已变化，请重新打开购买窗口核对价格");
    order.shipping_fee_cents = express ? 600 : 0;
    order.delivery_method = input.delivery_method(); order.order_status = "待付款";
    order.created_at = now(); order.payment_deadline = workflow.deadline();
    if (express) {
      order.recipient_name = text(address.recipient_name, 80);
      order.recipient_phone = phone(address.recipient_phone);
      order.recipient_address = text(address.detail_address, 200);
    }
    repository.tradeOrder().insert(order);
    rules.consume(order,input.offer_id());
    product.product_status = "锁定"; repository.product().update(product);
    workflow.record(order, "USER", uid, "CREATE", null,
        (input.offer_id()==null?"":"议价 #"+input.offer_id()+" 成交，")+"创建" + order.delivery_method + "订单，合计" + (order.deal_price_cents + order.shipping_fee_cents) + "分，保存商品与收件快照");
    return dto(order, TradeOrderResponse.class);
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED,
      noRollbackFor = OrderExpiredException.class)
  public TradeOrderResponse transition(int uid, int id, String action, ShippingInput shipping) {
    user(uid); OrderWorkflow.Locked locked = workflow.lock(id);
    Product product = locked.product(); TradeOrder order = locked.order();
    participant(uid, order, product);
    if (workflow.expireLocked(product, order)) throw new OrderExpiredException();
    boolean buyer = order.buyer_id == uid;
    if (List.of("pay", "ship", "receive").contains(action))
      require(order.fulfillment_hold != 1, CONFLICT, "该订单因商品问题暂停履约，请查看处理原因并从售后入口处理");
    String from = order.order_status, detail;
    switch (action) {
      case "pay" -> {
        require(buyer, FORBIDDEN, "仅买家可付款");
        require("待付款".equals(order.order_status), CONFLICT, "订单不在待付款状态");
        require(product.moderation_hold != 1, CONFLICT, "商品已被暂停销售，本单不能付款");
        order.order_status = "待交付"; detail = "买家完成模拟付款，不发生真实资金扣款";
      }
      case "cancel" -> {
        require(buyer, FORBIDDEN, "仅买家可取消");
        require("待付款".equals(order.order_status), CONFLICT, "已付款订单请申请售后");
        order.order_status = "已取消"; detail = "买家取消未付款订单";
      }
      case "ship" -> {
        require(!buyer, FORBIDDEN, "仅卖家可交付");
        require("待交付".equals(order.order_status) && !pendingRefund(id), CONFLICT, "当前不能交付，请先处理售后");
        require(!rules.due(id,"交付"), CONFLICT,"交付已超时，等待系统退款");
        if ("快递".equals(order.delivery_method)) {
          require(shipping != null, INVALID, "请填写物流信息");
          String carrier = text(shipping.carrier(), 40), number = tracking(shipping.tracking_no());
          require(carrier.length() >= 2, INVALID, "快递公司至少需要两个字符");
          order.carrier = carrier; order.tracking_no = number;
          detail = "卖家发货，" + carrier + "，单号" + number;
        } else detail = "卖家标记自提已交付，等待买家确认收到";
        order.order_status = "待收货";
      }
      case "receive" -> {
        require(buyer, FORBIDDEN, "仅买家可确认收货");
        require("待收货".equals(order.order_status) && !pendingRefund(id), CONFLICT, "当前不能确认，请先处理售后");
        order.order_status = "已完成"; product.product_status = "已售";
        detail = "买家确认" + ("自提".equals(order.delivery_method) ? "已收到自提物品" : "收货") + "，交易完成";
      }
      default -> throw new BusinessException(INVALID, "不支持的订单操作");
    }
    repository.tradeOrder().update(order);
    rules.restart(order);
    if ("cancel".equals(action)) workflow.restore(product); else repository.product().update(product);
    workflow.record(order, "USER", uid, action.toUpperCase(java.util.Locale.ROOT), from, detail);
    return dto(order, TradeOrderResponse.class);
  }

  public RefundResponse refund(int uid, int id, TextInput input) {
    return refund(uid, id, new RefundInput(input.content(), null));
  }

  public RefundResponse refund(int uid, int id, RefundInput input) {
    user(uid); OrderWorkflow.Locked locked = workflow.lock(id); TradeOrder order = locked.order();
    require(order.buyer_id == uid, FORBIDDEN, "仅买家可申请售后");
    require(List.of("待交付", "待收货", "已完成").contains(order.order_status), CONFLICT, "当前订单不能申请售后");
    require(!rules.due(id,"售后申请"),CONFLICT,"已过售后申请期限");
    String type = input.refund_type() == null ? "仅退款" : input.refund_type();
    require(List.of("仅退款", "退货退款").contains(type), INVALID, "售后类型无效");
    require(!"待交付".equals(order.order_status) || "仅退款".equals(type), INVALID, "尚未交付的订单请选择仅退款");
    String reason = text(input.content(), 500);
    Refund refund = repository.refund().findByOrder(id); boolean first = refund == null;
    if (first) { refund = new Refund(); refund.order_id = id; refund.created_at = now(); }
    else {
      refund = repository.refund().lockById(refund.refund_id);
      require(List.of("已拒绝", "已撤回").contains(refund.refund_status), CONFLICT, "该订单已有进行中或已完成的售后");
      require(refund.returned_at == null, CONFLICT, "物品已经退回，请通过平台核对处理，不能重新清除退货记录");
    }
    refund.created_at = now(); refund.reason = reason; refund.refund_type = type; refund.refund_status = "待处理";
    refund.seller_reply = null; refund.processed_at = null; refund.admin_id = null;
    refund.admin_opinion = null; refund.dispute_reason = null;
    refund.return_method = null; refund.return_carrier = null; refund.return_tracking_no = null;
    if (!"已完成".equals(order.order_status)) rules.pause(id);
    if (first) repository.refund().insert(refund); else repository.refund().update(refund);
    workflow.record(order, "USER", uid, "REFUND_REQUEST", order.order_status,
        (first ? "申请" : "补充后重新申请") + type + "：" + reason);
    return dto(refund, RefundResponse.class);
  }

  public RefundResponse decideRefund(int uid, int id, DecisionInput input) {
    user(uid); Refund hint = refundRecord(id); OrderWorkflow.Locked locked = workflow.lock(hint.order_id);
    Refund refund = repository.refund().lockById(id);
    require(locked.product().seller_id == uid, FORBIDDEN, "仅订单卖家可处理售后");
    require(List.of("待处理", "已同意").contains(refund.refund_status), CONFLICT, "当前售后不能由卖家重复处理");
    require(input.agree() != null, INVALID, "请选择处理结果");
    if(input.expected_reason()!=null||input.expected_type()!=null)
      require(java.util.Objects.equals(input.expected_reason(),refund.reason)
          && java.util.Objects.equals(input.expected_type(),refund.refund_type),CONFLICT,"申请内容已变化，请刷新后重新核对");
    refund.seller_reply = input.agree() ? optionalNote(input.note(), "同意售后申请") : text(input.note(), 500);
    refund.processed_at = now(); String from = locked.order().order_status, detail;
    if (!input.agree()) { resumeClock(locked.order()); refund.refund_status = "已拒绝"; detail = "卖家拒绝售后：" + refund.seller_reply; }
    else if ("退货退款".equals(refund.refund_type)) {
      refund.refund_status = "待退回"; detail = "卖家同意退货，等待买家提交退回信息：" + refund.seller_reply;
    } else { finishRefund(locked, refund); detail = "卖家同意仅退款并关闭订单：" + refund.seller_reply; }
    repository.refund().update(refund);
    workflow.record(locked.order(), "USER", uid, input.agree() ? "REFUND_AGREE" : "REFUND_REJECT", from, detail);
    return dto(refund, RefundResponse.class);
  }

  public RefundResponse returnGoods(int uid, int id, ReturnInput input) {
    user(uid); Refund hint = refundRecord(id); OrderWorkflow.Locked locked = workflow.lock(hint.order_id);
    Refund refund = repository.refund().lockById(id);
    require(locked.order().buyer_id == uid, FORBIDDEN, "仅买家可提交退回信息");
    require("待退回".equals(refund.refund_status), CONFLICT, "当前售后不在待退回阶段");
    require("快递".equals(input.return_method()) || "自提".equals(input.return_method()), INVALID, "请选择快递退回或自提退回");
    refund.return_method = input.return_method();
    if ("快递".equals(refund.return_method)) {
      refund.return_carrier = text(input.carrier(), 40);
      require(refund.return_carrier.length() >= 2, INVALID, "快递公司至少需要两个字符");
      refund.return_tracking_no = tracking(input.tracking_no());
    } else { refund.return_carrier = null; refund.return_tracking_no = null; }
    refund.returned_at = now(); refund.refund_status = "待收退货";
    repository.refund().update(refund);
    workflow.record(locked.order(), "USER", uid, "RETURN_SUBMIT", locked.order().order_status,
        "买家提交" + refund.return_method + "退回，等待卖家确认收回。" + optionalNote(input.note(), ""));
    return dto(refund, RefundResponse.class);
  }

  public RefundResponse refundAction(int uid, int id, String action, TextInput input) {
    user(uid); Refund hint = refundRecord(id); OrderWorkflow.Locked locked = workflow.lock(hint.order_id);
    participant(uid, locked.order(), locked.product()); Refund refund = repository.refund().lockById(id);
    String from = locked.order().order_status, detail;
    switch (action) {
      case "withdraw" -> {
        require(locked.order().buyer_id == uid, FORBIDDEN, "仅买家可撤回申请");
        require(List.of("待处理", "已拒绝", "待退回").contains(refund.refund_status)
            && refund.returned_at == null, CONFLICT, "物品已提交退回或售后已结束，不能直接撤回");
        resumeClock(locked.order());
        refund.refund_status = "已撤回"; detail = "买家撤回售后，原订单流程恢复；违规暂停另行核对";
      }
      case "escalate" -> {
        require(!(refund.returned_at!=null&&"已拒绝".equals(refund.refund_status)),CONFLICT,"平台已对退回凭证作出最终裁决");
        require(!List.of("待仲裁", "已撤回", "退款成功").contains(refund.refund_status), CONFLICT, "当前售后不能重复申请平台核对");
        if (!"已完成".equals(locked.order().order_status)) rules.pause(locked.order().order_id);
        refund.dispute_reason = text(input == null ? null : input.content(), 500);
        refund.refund_status = "待仲裁"; detail = (locked.order().buyer_id == uid ? "买家" : "卖家") + "请求平台核对：" + refund.dispute_reason;
      }
      case "confirm-return" -> {
        require(locked.product().seller_id == uid, FORBIDDEN, "仅卖家可确认退回物品");
        require("待收退货".equals(refund.refund_status), CONFLICT, "尚未提交退回或该售后已经处理");
        finishRefund(locked, refund); detail = "卖家确认已收回退货，订单退款关闭";
      }
      default -> throw new BusinessException(INVALID, "不支持的售后操作");
    }
    refund.processed_at = now(); repository.refund().update(refund);
    workflow.record(locked.order(), "USER", uid, "REFUND_" + action.toUpperCase(java.util.Locale.ROOT), from, detail);
    return dto(refund, RefundResponse.class);
  }

  public RefundResponse arbitrate(int aid, int id, DecisionInput input) {
    admin(aid); String note = text(input.note(), 500);
    require(input.agree() != null, INVALID, "请选择核对结果");
    Refund hint = refundRecord(id); OrderWorkflow.Locked locked = workflow.lock(hint.order_id);
    Refund refund = repository.refund().lockById(id);
    require("待仲裁".equals(refund.refund_status), CONFLICT, "该售后不在待平台核对状态");
    String from = locked.order().order_status;
    refund.admin_id = aid; refund.admin_opinion = note; refund.processed_at = now();
    if (!input.agree()) {
      // 退回凭证已存在，不能恢复普通收货或抹掉退货记录。
      if(refund.returned_at!=null) refund.refund_status="待收退货";
      else { refund.refund_status="已拒绝"; resumeClock(locked.order()); }
    }
    else if ("退货退款".equals(refund.refund_type) && refund.returned_at == null) refund.refund_status = "待退回";
    else finishRefund(locked, refund);
    repository.refund().update(refund);
    workflow.record(locked.order(), "ADMIN", aid, "ARBITRATE", from,
        "平台核对：" + note + "；售后结果：" + refund.refund_status);
    return dto(refund, RefundResponse.class);
  }

  // 与要求补充凭证分开。只有平台确认退回不成立才终结争议，原凭证保留。
  public RefundResponse denyReturn(int aid,int id,TextInput input){
    admin(aid);
    String note=text(input.content(),500);
    Refund hint=refundRecord(id);
    var locked=workflow.lock(hint.order_id);
    Refund refund=repository.refund().lockById(id);
    require("待仲裁".equals(refund.refund_status)&&refund.returned_at!=null,
        CONFLICT,"仅可裁决已提交退回凭证的待仲裁申请");
    refund.admin_id=aid;
    refund.admin_opinion="平台终审认定退回不成立："+note;
    refund.processed_at=now();
    refund.refund_status="已拒绝";
    repository.refund().update(refund);
    resumeClock(locked.order());
    workflow.record(locked.order(),"ADMIN",aid,"RETURN_DENIED",locked.order().order_status,refund.admin_opinion);
    return dto(refund,RefundResponse.class);
  }

  public TradeOrderResponse resolveHold(int aid, int id, String action, String note) {
    admin(aid); String reason = text(note, 500); OrderWorkflow.Locked locked = workflow.lock(id);
    TradeOrder order = locked.order();
    require(order.fulfillment_hold == 1 && List.of("待交付", "待收货").contains(order.order_status), CONFLICT, "该订单不在违规暂停状态");
    String from = order.order_status;
    require("resume".equals(action) || "refund".equals(action), INVALID, "请选择恢复本单履约或退款关闭");
    if ("resume".equals(action)) {
      require(!pendingRefund(id), CONFLICT, "请先处理进行中的售后，再恢复履约");
      order.fulfillment_hold = 0; order.hold_reason = "平台核实后恢复本单履约：" + reason;
      repository.tradeOrder().update(order);
      rules.resume(order);
      locked.product().product_status = "锁定"; repository.product().update(locked.product());
    } else {
      Refund refund = repository.refund().findByOrder(id);
      if (refund == null) {
        refund = new Refund(); refund.order_id = id; refund.created_at = now();
        refund.reason = "商品问题导致履约暂停，平台核实后退款关闭"; refund.refund_status = "待仲裁";
        repository.refund().insert(refund);
      } else refund = repository.refund().lockById(refund.refund_id);
      refund.admin_id = aid; refund.admin_opinion = reason; refund.processed_at = now();
      finishRefund(locked, refund); repository.refund().update(refund);
    }
    workflow.record(order, "ADMIN", aid, "RESOLVE_HOLD", from,
        ("resume".equals(action) ? "核实后恢复本单履约，商品仍停止公开销售：" : "核实物品处置后退款关闭：") + reason);
    return dto(order, TradeOrderResponse.class);
  }

  public ReviewResponse review(int uid, int id, TextInput input) {
    user(uid); OrderWorkflow.Locked locked = workflow.lock(id); participant(uid, locked.order(), locked.product());
    require("已完成".equals(locked.order().order_status), CONFLICT, "完成交易后才可评价");
    require(!pendingRefund(id), CONFLICT, "售后处理中，请在售后结束后评价");
    require(repository.review().countByAuthor(id, uid) == 0, CONFLICT, "请勿重复评价");
    Review review = new Review(); review.order_id = id; review.reviewer_id = uid;
    review.content = text(input.content(), 500); review.created_at = now(); repository.review().insert(review);
    workflow.record(locked.order(), "USER", uid, "REVIEW", locked.order().order_status, "提交交易文字评价");
    return dto(review, ReviewResponse.class);
  }

  // 每笔独立事务，拿到商品、订单和退款锁后再次判断，避免覆盖人工处理。
  public void escalateOverdue(int orderId){
    var locked=workflow.lock(orderId);
    Refund hint=repository.refund().findByOrder(orderId);
    if(hint==null)return;
    Refund refund=repository.refund().lockById(hint.refund_id);
    if(!rules.overdueCases(orderId).contains(orderId))return;
    refund.dispute_reason=refund.refund_status+"超时，已转平台核对，请核实交付和退货凭证";
    refund.refund_status="待仲裁";
    refund.processed_at=now();
    repository.refund().update(refund);
    workflow.record(locked.order(),"SYSTEM",null,"REFUND_TIMEOUT",locked.order().order_status,refund.dispute_reason);
  }

  private void resumeClock(TradeOrder o){
    if(!"已完成".equals(o.order_status)) rules.resume(o);
  }

  public void settleDue(int id){
    var locked=workflow.lock(id);
    var o=locked.order();
    if(o.fulfillment_hold==1||pendingRefund(id))return;
    String from=o.order_status;
    if("待交付".equals(from)&&rules.due(id,"交付")){
      Refund r=repository.refund().findByOrder(id);
      if(r==null){
        r=new Refund();r.order_id=id;r.created_at=now();r.reason="卖家未按期交付";
        r.refund_status="待处理";repository.refund().insert(r);
      } else r=repository.refund().lockById(r.refund_id);
      r.processed_at=now();
      finishRefund(locked,r);repository.refund().update(r);
      workflow.record(o,"SYSTEM",null,"SHIP_TIMEOUT",from,"未按期交付，模拟全额退款，商品下架");
    }else if("待收货".equals(from)&&"快递".equals(o.delivery_method)&&rules.due(id,"快递签收")){
      o.order_status="已完成";locked.product().product_status="已售";
      repository.tradeOrder().update(o);repository.product().update(locked.product());
      rules.restart(o);
      workflow.record(o,"SYSTEM",null,"AUTO_RECEIVE",from,"快递确认期限届满且无进行中售后，自动完成");
    }
  }

  private void finishRefund(OrderWorkflow.Locked locked, Refund refund) {
    rules.clear(locked.order().order_id);
    refund.refund_status = "退款成功"; locked.order().order_status = "已退款"; locked.order().fulfillment_hold = 0;
    locked.product().seller_paused = 1; locked.product().product_status = "下架";
    repository.tradeOrder().update(locked.order()); repository.product().update(locked.product());
  }
  private void participant(int uid, TradeOrder order, Product product) {
    require(order.buyer_id == uid || product.seller_id == uid, FORBIDDEN, "只能操作自己的订单");
  }
  private TradeOrder readOrder(int id) {
    TradeOrder order = repository.tradeOrder().findById(id);
    require(order != null, NOT_FOUND, "订单不存在"); return order;
  }
  private Refund refundRecord(int id) {
    Refund refund = repository.refund().findById(id);
    require(refund != null, NOT_FOUND, "售后记录不存在"); return refund;
  }
  private String optionalNote(String note, String fallback) {
    return note == null || note.isBlank() ? fallback : text(note, 500);
  }
}
