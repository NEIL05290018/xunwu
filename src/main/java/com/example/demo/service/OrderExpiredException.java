package com.example.demo.service;

/** 超时取消必须提交，随后仍以 409 告知付款者本次付款没有执行。 */
public class OrderExpiredException extends BusinessException {
  public OrderExpiredException() {
    super(Kind.CONFLICT, "付款期限已过，订单已自动取消，请重新选择商品");
  }
}
