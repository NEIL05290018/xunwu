package com.example.demo.service;

import static com.example.demo.service.BusinessException.Kind.*;

import com.example.demo.model.*;
import com.example.demo.repository.MarketRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/** 各业务服务共享的查找、输入检查和 DTO 转换。 */
public abstract class MarketSupport {
  protected final MarketRepository repository;
  protected final ObjectMapper mapper;

  protected MarketSupport(MarketRepository repository, ObjectMapper mapper) {
    this.repository = repository;
    this.mapper = mapper;
  }

  protected <T> T dto(Object value, Class<T> type) {
    return mapper.convertValue(value, type);
  }

  protected static void require(boolean ok, BusinessException.Kind kind, String message) {
    if (!ok) throw new BusinessException(kind, message);
  }

  protected static String text(String value, int max) {
    require(
        value != null && !value.isBlank() && value.trim().length() <= max,
        INVALID,
        "内容不能为空或超过长度限制");
    return value.trim();
  }

  protected static String now() {
    return LocalDateTime.now(ZoneId.of("Asia/Shanghai"))
        .format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
  }

  protected static String phone(String value) {
    String result = text(value, 24);
    String digits = result.replaceAll("[^0-9]", "");
    require(result.matches("\\+?[0-9][0-9 -]*[0-9]") && digits.length() >= 7
        && digits.length() <= 15, INVALID, "收货电话需为7至15位数字，可含国际区号、空格或短横线");
    return result;
  }

  protected static String tracking(String value) {
    String result = text(value, 40);
    require(result.matches("[A-Za-z0-9][A-Za-z0-9-]{5,39}"), INVALID, "快递单号需为6至40位字母、数字或短横线");
    return result;
  }

  protected static User user(MarketState s, int id) {
    for (User x : s.users)
      if (x.user_id == id) {
        require("正常".equals(x.account_status), FORBIDDEN, "账号已停用");
        return x;
      }
    throw new BusinessException(NOT_FOUND, "用户不存在");
  }

  protected static Product product(MarketState s, int id) {
    for (Product x : s.products) if (x.product_id == id) return x;
    throw new BusinessException(NOT_FOUND, "商品不存在");
  }

  protected static TradeOrder order(MarketState s, int id) {
    for (TradeOrder x : s.orders) if (x.order_id == id) return x;
    throw new BusinessException(NOT_FOUND, "订单不存在");
  }

  protected static boolean participant(MarketState s, TradeOrder o, int uid) {
    return o.buyer_id == uid || product(s, o.product_id).seller_id == uid;
  }

  protected static boolean pendingRefund(MarketState s, int id) {
    for (Refund r : s.refunds) if (r.order_id == id && OrderWorkflow.OPEN_REFUNDS.contains(r.refund_status)) return true;
    return false;
  }

  protected User user(int id) {
    User u = repository.user().findById(id);
    require(u != null, NOT_FOUND, "用户不存在");
    require("正常".equals(u.account_status), FORBIDDEN, "账号已停用");
    return u;
  }

  protected void admin(int id) {
    require(repository.admin().findById(id) != null, FORBIDDEN, "管理员不存在");
  }

  protected Product product(int id) {
    Product p = repository.product().findById(id);
    require(p != null, NOT_FOUND, "商品不存在");
    return p;
  }

  protected Product lockProduct(int id) {
    Product p = repository.product().lockById(id);
    require(p != null, NOT_FOUND, "商品不存在");
    return p;
  }

  protected TradeOrder lockOrder(int id) {
    TradeOrder o = repository.tradeOrder().lockById(id);
    require(o != null, NOT_FOUND, "订单不存在");
    return o;
  }

  protected boolean pendingRefund(int id) {
    Refund r = repository.refund().findByOrder(id);
    return r != null && OrderWorkflow.OPEN_REFUNDS.contains(r.refund_status);
  }
}
