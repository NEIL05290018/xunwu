package com.example.demo.service;

import static com.example.demo.service.BusinessException.Kind.*;

import com.example.demo.mapper.OrderEventMapper;
import com.example.demo.model.*;
import com.example.demo.repository.MarketRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrderWorkflow extends MarketSupport {
  private final OrderEventMapper events;
  private final long paymentSeconds;
  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
  public static final List<String> OPEN_REFUNDS =
      List.of("待处理", "已同意", "待退回", "待收退货", "待仲裁");

  public OrderWorkflow(MarketRepository repository, ObjectMapper mapper, OrderEventMapper events,
      @Value("${xunwu.order-ttl-seconds:900}") long paymentSeconds) {
    super(repository, mapper);
    require(paymentSeconds >= 5 && paymentSeconds <= 86400, INVALID, "付款期限配置需要在5至86400秒之间");
    this.events = events;
    this.paymentSeconds = paymentSeconds;
  }

  public String deadline() {
    return LocalDateTime.now(ZoneId.of("Asia/Shanghai")).plusSeconds(paymentSeconds).format(TIME);
  }

  /** 所有订单写操作统一先锁商品，再锁订单，售后记录随后锁定。 */
  public Locked lock(int orderId) {
    TradeOrder hint = repository.tradeOrder().findById(orderId);
    require(hint != null, NOT_FOUND, "订单不存在");
    Product product = lockProduct(hint.product_id);
    TradeOrder order = lockOrder(orderId);
    require(order.product_id.equals(product.product_id), CONFLICT, "订单关联商品发生变化，请刷新");
    return new Locked(product, order);
  }

  public record Locked(Product product, TradeOrder order) {}

  public boolean expired(TradeOrder order) {
    return "待付款".equals(order.order_status) && order.payment_deadline != null
        && order.payment_deadline.compareTo(now()) <= 0;
  }

  public boolean saleAllowed(Product product) {
    return "通过".equals(product.audit_status)
        && !Integer.valueOf(1).equals(product.moderation_hold)
        && !Integer.valueOf(1).equals(product.seller_paused);
  }

  public void restore(Product product) {
    product.product_status = saleAllowed(product)
        && repository.tradeOrder().activeCount(product.product_id) == 0 ? "在售" : "下架";
    repository.product().update(product);
  }

  public void record(TradeOrder order, String role, Integer actorId, String action,
      String from, String detail) {
    OrderEvent event = new OrderEvent();
    event.order_id = order.order_id;
    event.actor_role = role;
    event.actor_id = actorId;
    event.actor_name = "系统";
    if ("USER".equals(role)) {
      User actor = repository.user().findById(actorId);
      event.actor_name = actor == null ? "用户" : actor.nickname;
    } else if ("ADMIN".equals(role)) {
      Admin actor = repository.admin().findById(actorId);
      event.actor_name = actor == null ? "管理员" : actor.login_name;
    }
    event.action = action;
    event.from_status = from;
    event.to_status = order.order_status;
    event.detail = detail;
    event.created_at = now();
    events.insert(event);
  }

  public boolean expireLocked(Product product, TradeOrder order) {
    if (!expired(order)) return false;
    String from = order.order_status;
    order.order_status = "已取消";
    repository.tradeOrder().update(order);
    restore(product);
    record(order, "SYSTEM", null, "EXPIRE", from, "超过付款截止时间，自动取消并按商品销售资格释放占用");
    return true;
  }

  public void expireProductLocked(Product product) {
    for (TradeOrder candidate : repository.tradeOrder().findActiveByProduct(product.product_id)) {
      if ("待付款".equals(candidate.order_status)) {
        TradeOrder locked = lockOrder(candidate.order_id);
        expireLocked(product, locked);
      }
    }
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
  public boolean expireOne(int id) {
    Locked locked = lock(id);
    return expireLocked(locked.product(), locked.order());
  }

  public List<OrderEvent> events(int orderId) { return events.findByOrder(orderId); }
}
