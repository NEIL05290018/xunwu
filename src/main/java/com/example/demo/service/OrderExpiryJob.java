package com.example.demo.service;

import com.example.demo.mapper.TradeOrderMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "xunwu.scheduling-enabled", havingValue = "true", matchIfMissing = true)
public class OrderExpiryJob {
  private static final Logger log = LoggerFactory.getLogger(OrderExpiryJob.class);
  private final TradeOrderMapper orders;
  private final OrderWorkflow workflow;
  public OrderExpiryJob(TradeOrderMapper orders, OrderWorkflow workflow) {
    this.orders = orders;
    this.workflow = workflow;
  }

  @Scheduled(fixedDelayString = "${xunwu.expiry-scan-ms:5000}",
      initialDelayString = "${xunwu.expiry-startup-delay-ms:5000}")
  public void closeExpiredOrders() {
    for (int id : orders.findExpired(MarketSupport.now())) {
      try { workflow.expireOne(id); }
      catch (RuntimeException failure) { log.warn("超时订单{}处理失败，将在下一轮重试", id, failure); }
    }
  }
}
