package com.example.demo;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.mapper.OrderEventMapper;
import com.example.demo.model.OrderEvent;
import com.example.demo.repository.MarketRepository;
import com.example.demo.service.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

@ActiveProfiles("test")
@SpringBootTest
class CoreWorkflowTests extends DatabaseTestSupport {
  @Autowired TradeService trades;
  @Autowired CatalogService catalog;
  @Autowired CommunityService community;
  @Autowired AccountService accounts;
  @Autowired OrderWorkflow workflow;
  @Autowired MarketRepository repository;
  @MockitoSpyBean OrderEventMapper events;

  private ProductInput input(String title, List<String> images) {
    return new ProductInput(title,"原始成色：九成新，边缘有划痕",12345,"生活用品",true,true,images);
  }
  private int product() {
    int id=catalog.save(2,null,input("核心流程实测",List.of("/assets/lamp.svg"))).product_id();
    catalog.audit(1,id,new DecisionInput(true,"实测审核通过")); return id;
  }
  private TradeOrderResponse order(boolean paid) {
    var o=trades.create(1,new OrderInput(product(),"自提",null));
    return paid?trades.transition(1,o.order_id(),"pay",null):o;
  }
  private RefundResponse request(TradeOrderResponse o,String type) {
    return trades.refund(1,o.order_id(),new RefundInput("实物功能存在问题",type));
  }
  private void uphold(TradeOrderResponse o) {
    int id=community.report(3,o.product_id(),new TextInput("存在描述不符问题")).report_id();
    community.decideReport(1,id,new DecisionInput(true,"核对图片及说明后成立"));
  }
  private void statusOf(int id,String state) {assertEquals(state,repository.tradeOrder().findById(id).order_status);}

  @Test void reportCancelsUnpaidAndNeverResurrectsListing() {
    var o=order(false);uphold(o);statusOf(o.order_id(),"已取消");
    assertThrows(BusinessException.class,()->trades.transition(1,o.order_id(),"pay",null));
    assertEquals("下架",repository.product().findById(o.product_id()).product_status);
    assertThrows(BusinessException.class,()->catalog.listing(2,o.product_id(),"relist"));
    assertTrue(trades.events(1,o.order_id()).stream().anyMatch(e->e.action().equals("MODERATION_CANCEL")));
  }
  @Test void paidHoldBlocksFulfillmentAndAdminCanRefund() {
    var o=order(true);uphold(o);
    assertEquals(1,trades.detail(1,o.order_id()).fulfillment_hold());
    assertThrows(BusinessException.class,()->trades.transition(2,o.order_id(),"ship",null));
    assertEquals(1,accounts.dashboard(1).held_orders().size());
    trades.resolveHold(1,o.order_id(),"refund","核对尚未交付，双方同意退款");
    statusOf(o.order_id(),"已退款");assertEquals("下架",repository.product().findById(o.product_id()).product_status);
    assertEquals("退款成功",repository.refund().findByOrder(o.order_id()).refund_status);
  }
  @Test void heldOrderCanResumeOnlyAfterOpenAfterSaleIsResolved() {
    var o=order(true);uphold(o);var r=request(o,"仅退款");
    assertThrows(BusinessException.class,()->trades.resolveHold(1,o.order_id(),"resume","已核实可继续"));
    trades.decideRefund(2,r.refund_id(),new DecisionInput(false,"已提供检测说明，等待核实"));
    trades.resolveHold(1,o.order_id(),"resume","双方核对功能正常，同意履约");
    assertEquals(0,trades.detail(1,o.order_id()).fulfillment_hold());
    trades.transition(2,o.order_id(),"ship",null);trades.transition(1,o.order_id(),"receive",null);
    statusOf(o.order_id(),"已完成");
    assertEquals(1,repository.product().findById(o.product_id()).moderation_hold);
  }
  @Test void deadlineRejectsPaymentAndCancellationCommits() {
    var o=order(false);jdbc.update("UPDATE orders SET payment_deadline='2000-01-01 00:00:00' WHERE order_id=?",o.order_id());
    assertThrows(OrderExpiredException.class,()->trades.transition(1,o.order_id(),"pay",null));
    statusOf(o.order_id(),"已取消");assertEquals("在售",repository.product().findById(o.product_id()).product_status);
    assertEquals(1,trades.events(1,o.order_id()).stream().filter(e->e.action().equals("EXPIRE")).count());
    assertFalse(workflow.expireOne(o.order_id()));
  }
  @Test void overdueReservationIsReleasedWhenNextBuyerCreatesOrder() {
    var o=order(false);jdbc.update("UPDATE orders SET payment_deadline='2000-01-01 00:00:00' WHERE order_id=?",o.order_id());
    var next=trades.create(3,new OrderInput(o.product_id(),"自提",null));
    statusOf(o.order_id(),"已取消");statusOf(next.order_id(),"待付款");
    assertEquals(1,repository.tradeOrder().activeCount(o.product_id()));
  }
  @Test void timeoutAndPaymentRaceDoesNotCreateContradictoryStates() throws Exception {
    var o=order(false);jdbc.update("UPDATE orders SET payment_deadline='2000-01-01 00:00:00' WHERE order_id=?",o.order_id());
    ExecutorService pool=Executors.newFixedThreadPool(2);CountDownLatch start=new CountDownLatch(1);
    try {
      Future<?> a=pool.submit(()->{await(start);try{trades.transition(1,o.order_id(),"pay",null);}catch(BusinessException expected){}});
      Future<?> b=pool.submit(()->{await(start);workflow.expireOne(o.order_id());});start.countDown();
      a.get(10,TimeUnit.SECONDS);b.get(10,TimeUnit.SECONDS);statusOf(o.order_id(),"已取消");
      assertEquals(1,trades.events(1,o.order_id()).stream().filter(e->e.action().equals("EXPIRE")).count());
      assertEquals(0,repository.tradeOrder().activeCount(o.product_id()));
    } finally{pool.shutdownNow();}
  }
  private static void await(CountDownLatch latch){try{latch.await();}catch(InterruptedException ex){Thread.currentThread().interrupt();throw new RuntimeException(ex);}}
  @Test void reportAndPaymentRaceAlwaysLeavesOrderSafe() throws Exception {
    var o=order(false);int report=community.report(3,o.product_id(),new TextInput("商品有问题")).report_id();
    ExecutorService pool=Executors.newFixedThreadPool(2);CountDownLatch start=new CountDownLatch(1);
    try {
      Future<?> a=pool.submit(()->{await(start);try{trades.transition(1,o.order_id(),"pay",null);}catch(BusinessException expected){}});
      Future<?> b=pool.submit(()->{await(start);community.decideReport(1,report,new DecisionInput(true,"核实成立"));});
      start.countDown();a.get(10,TimeUnit.SECONDS);b.get(10,TimeUnit.SECONDS);
      var latest=trades.detail(1,o.order_id());
      assertTrue("已取消".equals(latest.order_status())||("待交付".equals(latest.order_status())&&latest.fulfillment_hold()==1));
      assertEquals(1,repository.product().findById(o.product_id()).moderation_hold);
    }finally{pool.shutdownNow();}
  }
  @Test void pickupNeedsBothPartiesAndCannotBeCompletedTwice() {
    var o=order(true);assertEquals("待收货",trades.transition(2,o.order_id(),"ship",null).order_status());
    assertThrows(BusinessException.class,()->trades.transition(2,o.order_id(),"receive",null));
    statusOf(o.order_id(),"待收货");trades.transition(1,o.order_id(),"receive",null);
    assertThrows(BusinessException.class,()->trades.transition(1,o.order_id(),"receive",null));
    assertEquals("已售",repository.product().findById(o.product_id()).product_status);
  }
  @Test void rejectionNeedsReasonAndReapplicationPreservesEventHistory() {
    var o=order(true);var r=request(o,"仅退款");
    assertThrows(BusinessException.class,()->trades.decideRefund(2,r.refund_id(),new DecisionInput(false,"  ")));
    assertEquals("待处理",repository.refund().findById(r.refund_id()).refund_status);
    trades.decideRefund(2,r.refund_id(),new DecisionInput(false,"请提供具体故障说明"));
    assertEquals("请提供具体故障说明",repository.refund().findById(r.refund_id()).seller_reply);
    assertEquals(r.refund_id(),request(o,"仅退款").refund_id());
    trades.refundAction(1,r.refund_id(),"withdraw",new TextInput(""));
    assertEquals(r.refund_id(),request(o,"仅退款").refund_id());
    assertTrue(trades.events(1,o.order_id()).stream().anyMatch(e->e.detail().contains("请提供具体故障说明")));
    assertEquals(3,trades.events(1,o.order_id()).stream().filter(e->e.action().equals("REFUND_REQUEST")).count());
  }
  @Test void returnRefundWaitsForActualReturnAndSellerConfirmation() {
    var o=order(true);trades.transition(2,o.order_id(),"ship",null);var r=request(o,"退货退款");
    trades.decideRefund(2,r.refund_id(),new DecisionInput(true,"同意退回核对"));
    assertEquals("待退回",repository.refund().findById(r.refund_id()).refund_status);statusOf(o.order_id(),"待收货");
    assertThrows(BusinessException.class,()->trades.refundAction(2,r.refund_id(),"confirm-return",null));
    assertThrows(BusinessException.class,()->trades.returnGoods(1,r.refund_id(),new ReturnInput("快递","顺丰","!","")));
    assertThrows(BusinessException.class,()->trades.returnGoods(2,r.refund_id(),new ReturnInput("自提",null,null,"")));
    trades.returnGoods(1,r.refund_id(),new ReturnInput("快递","顺丰","SF123456789","请查收"));
    assertThrows(BusinessException.class,()->trades.refundAction(1,r.refund_id(),"withdraw",null));
    trades.refundAction(2,r.refund_id(),"confirm-return",null);statusOf(o.order_id(),"已退款");
    assertEquals("下架",repository.product().findById(o.product_id()).product_status);
    catalog.listing(2,o.product_id(),"relist");
    assertEquals("在售",repository.product().findById(o.product_id()).product_status);
    assertThrows(BusinessException.class,()->catalog.delete(2,o.product_id()));
  }
  @Test void eitherPartyCanEscalateAndAdminCannotSkipReturnBeforeRefund() {
    var o=order(true);trades.transition(2,o.order_id(),"ship",null);var r=request(o,"退货退款");
    trades.decideRefund(2,r.refund_id(),new DecisionInput(false,"需要核实物品"));
    trades.refundAction(1,r.refund_id(),"escalate",new TextInput("双方无法达成一致"));
    trades.arbitrate(1,r.refund_id(),new DecisionInput(true,"核实后同意先退回"));
    assertEquals("待退回",repository.refund().findById(r.refund_id()).refund_status);statusOf(o.order_id(),"待收货");
    trades.returnGoods(1,r.refund_id(),new ReturnInput("自提",null,null,"已当面交回"));
    trades.refundAction(2,r.refund_id(),"escalate",new TextInput("需平台核对物品状况"));
    trades.arbitrate(1,r.refund_id(),new DecisionInput(false,"补充核对记录后再处理"));
    assertEquals("待收退货",repository.refund().findById(r.refund_id()).refund_status);
    assertThrows(BusinessException.class,()->trades.transition(1,o.order_id(),"receive",null));
    assertThrows(BusinessException.class,()->request(o,"仅退款"));
    trades.refundAction(1,r.refund_id(),"escalate",new TextInput("补充交接证明"));
    trades.arbitrate(1,r.refund_id(),new DecisionInput(true,"核实已当面退回，确认全额退款"));statusOf(o.order_id(),"已退款");
  }
  @Test void activeRefundBlocksReviewUntilWithdrawal() {
    var o=order(true);
    trades.transition(2,o.order_id(),"ship",null);
    trades.transition(1,o.order_id(),"receive",null);
    var r=request(o,"仅退款");
    var comment=new TextInput("交易评价");
    for(int uid: List.of(1,2)) {
      assertThrows(BusinessException.class,()->trades.review(uid,o.order_id(),comment));
      assertEquals(0,repository.review().countByAuthor(o.order_id(),uid));
    }
    assertFalse(trades.events(1,o.order_id()).stream().anyMatch(e->"REVIEW".equals(e.action())));
    trades.refundAction(1,r.refund_id(),"withdraw",null);
    trades.review(1,o.order_id(),comment);
    assertEquals(1,repository.review().countByAuthor(o.order_id(),1));
  }
  @Test void activeTradeBlocksEditAuditAndVoluntaryWithdraw() {
    var o=order(false);
    assertThrows(BusinessException.class,()->catalog.save(2,o.product_id(),input("擅改价格",List.of("/assets/lamp.svg"))));
    assertThrows(BusinessException.class,()->catalog.audit(1,o.product_id(),new DecisionInput(true,"重审")));
    assertThrows(BusinessException.class,()->catalog.listing(2,o.product_id(),"withdraw"));
    trades.transition(1,o.order_id(),"cancel",null);
    catalog.listing(2,o.product_id(),"withdraw");
    assertThrows(BusinessException.class,()->trades.create(3,new OrderInput(o.product_id(),"自提",null)));
    catalog.listing(2,o.product_id(),"relist");assertEquals("在售",repository.product().findById(o.product_id()).product_status);
  }
  @Test void snapshotAndTimelineAreStablePrivateAndAtomic() {
    var o=order(false);trades.transition(1,o.order_id(),"cancel",null);
    catalog.save(2,o.product_id(),new ProductInput("更新的说明","更新描述",22222,"生活用品",true,true,List.of("/assets/camera.svg")));
    var old=trades.detail(1,o.order_id());assertEquals("核心流程实测",old.snapshot_title());
    assertTrue(old.snapshot_description().contains("划痕"));assertEquals("/assets/lamp.svg",old.snapshot_image());
    assertThrows(BusinessException.class,()->trades.events(3,o.order_id()));
    assertThrows(BusinessException.class,()->trades.adminEvents(1,o.order_id()));
    var another=order(false);doThrow(new org.springframework.dao.DataIntegrityViolationException("模拟操作记录写入失败")).when(events).insert(any(OrderEvent.class));
    assertThrows(org.springframework.dao.DataAccessException.class,()->trades.transition(1,another.order_id(),"pay",null));
    statusOf(another.order_id(),"待付款");
  }
  @Test void chatContextIncrementalReadAndMembershipAreReal() {
    int unread=community.conversations(2).stream().filter(x->x.peer_id()==1).mapToInt(ChatSummary::unread_count).findFirst().orElse(0);
    int p=product();int c=community.conversation(1,new ConversationInput(2,p)).conversation_id();
    assertEquals(c,community.conversation(1,new ConversationInput(2,p)).conversation_id());
    assertEquals(1,community.messages(1,c,0).stream().filter(m->"PRODUCT".equals(m.message_type())).count());
    var sent=community.send(1,c,new TextInput("划痕具体在哪个位置？"));
    assertEquals(unread+2,community.conversations(2).stream().filter(x->x.conversation_id()==c).findFirst().orElseThrow().unread_count());
    community.markRead(2,c,sent.message_id());community.markRead(2,c,0);
    assertEquals(0,community.conversations(2).stream().filter(x->x.conversation_id()==c).findFirst().orElseThrow().unread_count());
    var reply=community.send(2,c,new TextInput("右侧边框，功能正常"));
    assertEquals(List.of(reply.message_id()),community.messages(1,c,sent.message_id()).stream().map(MessageResponse::message_id).toList());
    assertThrows(BusinessException.class,()->community.messages(3,c,0));
    assertThrows(BusinessException.class,()->community.markRead(3,c,reply.message_id()));
    int other=community.conversation(3,new ConversationInput(4)).conversation_id();
    var unrelated=community.send(3,other,new TextInput("不相关消息"));
    assertThrows(BusinessException.class,()->community.markRead(1,c,unrelated.message_id()));
  }
  @Autowired TradeRules rules;

  @Test void pausedTimeCannotBeExtendedByRepeatedWithdrawal(){
    int id=order(true).order_id();
    jdbc.update("UPDATE trade_deadlines SET due_at=DATE_ADD(?,INTERVAL 90 SECOND) WHERE order_id=?",
        java.time.LocalDateTime.now(java.time.ZoneId.of("Asia/Shanghai")).withNano(0).toString().replace('T',' '),id);
    for(int i=0;i<2;i++){
      var r=request(trades.detail(1,id),"仅退款");
      int left=jdbc.queryForObject("SELECT remaining_seconds FROM paused_trade_clocks WHERE order_id=?",Integer.class,id);
      assertTrue(left>0&&left<=90);
      trades.refundAction(1,r.refund_id(),"withdraw",null);
    }
  }
  @Test void finalReturnDecisionKeepsProofAndPreventsReopening(){
    var o=order(true);
    trades.transition(2,o.order_id(),"ship",null);
    int id=request(o,"退货退款").refund_id();
    trades.decideRefund(2,id,new DecisionInput(true,"同意退回核对"));
    trades.returnGoods(1,id,new ReturnInput("快递","顺丰","SF123456789","请查收"));
    var reason=new TextInput("承运方已核实此单未揽收");
    assertThrows(BusinessException.class,()->trades.denyReturn(1,id,reason));
    trades.refundAction(2,id,"escalate",reason);
    trades.denyReturn(1,id,reason);
    assertEquals("SF123456789",repository.refund().findById(id).return_tracking_no);
    assertThrows(BusinessException.class,()->trades.refundAction(1,id,"escalate",reason));
    assertThrows(BusinessException.class,()->trades.denyReturn(1,id,reason));
    statusOf(o.order_id(),"待收货");
  }

  @Test void overdueRefundEscalatesOnceWithoutMovingFunds(){
    var o=order(true);var r=request(o,"仅退款");
    trades.escalateOverdue(o.order_id());
    assertEquals("待处理",repository.refund().findByOrder(o.order_id()).refund_status);
    jdbc.update("UPDATE refunds SET created_at='2020-01-01 00:00:00' WHERE refund_id=?",r.refund_id());
    trades.escalateOverdue(o.order_id());trades.escalateOverdue(o.order_id());
    assertEquals("待仲裁",repository.refund().findByOrder(o.order_id()).refund_status);
    statusOf(o.order_id(),"待交付");
    assertEquals(1,trades.events(1,o.order_id()).stream().filter(e->"REFUND_TIMEOUT".equals(e.action())).count());
  }
  @Test void chatContextAndLiveOrderAreRestrictedToParticipants(){
    int pid=product();
    int chat=community.conversation(1,new ConversationInput(2,pid)).conversation_id();
    assertThrows(BusinessException.class,()->community.send(2,chat,new TextInput("无关商品"),product()));
    assertEquals(pid,community.send(2,chat,new TextInput("可以面交"),pid).product_id());
    int id=trades.create(1,new OrderInput(pid,"自提",null)).order_id();
    assertEquals(id,rules.board(2,pid).current_item().get(0).get("order_id"));
    assertNull(rules.board(3,pid).current_item().get(0).get("order_id"));
  }

  @Test void stalePreviewCannotConsumeNewDiscountOrChangedAddress(){
    int pid=product();
    assertThrows(BusinessException.class,()->trades.create(1,new OrderInput(pid,"快递",1,null,12345,List.of("旧名","旧电话","旧址"))));
    int chat=community.conversation(1,new ConversationInput(2,pid)).conversation_id();
    rules.privatePrice(2,chat,new TradeRules.PrivatePrice(pid,8900));
    assertThrows(BusinessException.class,()->trades.create(1,new OrderInput(pid,"自提",null,null,12345)));
    assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM offers WHERE product_id=? AND state='已接受'",Integer.class,pid));
  }
  private int offer(int pid){
    rules.bid(1,new TradeRules.Bid(pid,9500));
    return jdbc.queryForObject("SELECT offer_id FROM offers WHERE product_id=? AND open_buyer=1",Integer.class,pid);
  }
  @Test void offerIsPrivateSingleUseAndAtomic(){
    int pid=product(),id=offer(pid);
    var input=new OrderInput(pid,"自提",null,id);
    assertThrows(BusinessException.class,()->trades.create(1,input));
    assertThrows(BusinessException.class,()->rules.decide(3,id,"accept"));
    assertThrows(BusinessException.class,()->offer(pid));
    rules.decide(2,id,"accept");
    assertThrows(BusinessException.class,()->trades.create(3,input));
    assertThrows(BusinessException.class,()->trades.create(1,new OrderInput(pid,"快递",null,id)));
    var o=trades.create(1,input);
    assertEquals(9500,o.deal_price_cents());
    assertEquals(12345,repository.product().findById(pid).price_cents);
    trades.transition(1,o.order_id(),"cancel",null);
    assertThrows(BusinessException.class,()->trades.create(1,input));
  }
  @Test void staleSellerDecisionDoesNotApproveChangedRequest(){
    var o=order(true);var r=request(o,"仅退款");
    trades.refundAction(1,r.refund_id(),"withdraw",null);
    trades.refund(1,o.order_id(),new RefundInput("新的理由","仅退款"));
    assertThrows(BusinessException.class,()->trades.decideRefund(2,r.refund_id(),new DecisionInput(true,"同意","实物功能存在问题","仅退款")));
    statusOf(o.order_id(),"待交付");
  }
  @Test void invalidOffersCannotBeReused(){
    int pid=product();
    assertThrows(BusinessException.class,()->rules.bid(1,new TradeRules.Bid(pid,12345)));
    int id=offer(pid);rules.decide(1,id,"withdraw");
    assertThrows(BusinessException.class,()->rules.decide(2,id,"accept"));
    int second=offer(pid);rules.decide(2,second,"reject");
    int third=offer(pid);
    jdbc.update("UPDATE offers SET created_at=DATE_SUB(NOW(),INTERVAL 3 DAY),expires_at=DATE_SUB(NOW(),INTERVAL 2 DAY) WHERE offer_id=?",third);
    assertThrows(BusinessException.class,()->rules.decide(2,third,"accept"));
    int fourth=offer(pid);rules.decide(2,fourth,"accept");
    catalog.listing(2,pid,"withdraw");catalog.listing(2,pid,"relist");
    assertThrows(BusinessException.class,()->trades.create(1,new OrderInput(pid,"自提",null,fourth)));
  }
  private void due(int id){
    assertEquals(1,jdbc.update("UPDATE trade_deadlines SET due_at='2020-01-01' WHERE order_id=?",id));
  }
  @Test void overdueShipRefundsOnce(){
    var o=order(true);int id=o.order_id();due(id);
    assertThrows(BusinessException.class,()->trades.transition(2,id,"ship",null));
    trades.settleDue(id);trades.settleDue(id);
    statusOf(id,"已退款");
    assertEquals("退款成功",repository.refund().findByOrder(id).refund_status);
    assertEquals("下架",repository.product().findById(o.product_id()).product_status);
    assertEquals(1,workflow.events(id).stream().filter(e->"SHIP_TIMEOUT".equals(e.action)).count());
  }
  @Test void pendingRefundSuspendsAndWithdrawalRestarts(){
    var o=order(true);int id=o.order_id();var r=request(o,"仅退款");
    trades.settleDue(id);statusOf(id,"待交付");
    trades.refundAction(1,r.refund_id(),"withdraw",null);
    due(id);trades.settleDue(id);statusOf(id,"已退款");
  }
  @Test void pickupNeverAutoCompletesAndLateRequestFails(){
    var o=order(true);int id=o.order_id();
    trades.transition(2,id,"ship",null);trades.settleDue(id);statusOf(id,"待收货");
    assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM trade_deadlines WHERE order_id=?",Integer.class,id));
    trades.transition(1,id,"receive",null);due(id);
    assertThrows(BusinessException.class,()->request(o,"仅退款"));
  }
  @Test void expressAutoReceiptAndDisputeProtection(){
    var o=order(true);int id=o.order_id();
    jdbc.update("UPDATE orders SET delivery_method='快递',recipient_name='张三',recipient_phone='13800000000',recipient_address='测试地址' WHERE order_id=?",id);
    trades.transition(2,id,"ship",new ShippingInput("顺丰","SF123456789"));
    due(id);trades.settleDue(id);statusOf(id,"已完成");
    assertEquals("已售",repository.product().findById(o.product_id()).product_status);
    request(o,"退货退款");
  }

  @Test void chatPriceBelongsToOneBuyerAndProduct(){
    int pid=product(),other=product();
    assertThrows(BusinessException.class,()->trades.create(1,new OrderInput(pid,"自提",null,null,9999)));
    var c=community.conversation(1,new ConversationInput(2,pid));
    int cid=c.conversation_id();
    var offer=new TradeRules.PrivatePrice(pid,8100);
    assertThrows(BusinessException.class,()->rules.privatePrice(3,cid,offer));
    assertThrows(BusinessException.class,()->rules.privatePrice(1,cid,offer));
    assertThrows(BusinessException.class,()->rules.privatePrice(2,cid,new TradeRules.PrivatePrice(other,500)));
    assertThrows(BusinessException.class,()->rules.privatePrice(2,cid,new TradeRules.PrivatePrice(pid,12345)));
    rules.privatePrice(2,cid,offer);
    int id=jdbc.queryForObject("SELECT offer_id FROM offers WHERE product_id=? AND open_buyer=1",Integer.class,pid);
    var input=new OrderInput(pid,"自提",null,id);
    assertThrows(BusinessException.class,()->trades.create(3,input));
    assertThrows(BusinessException.class,()->trades.create(1,new OrderInput(other,"自提",null,id)));
    assertThrows(BusinessException.class,()->rules.privatePrice(2,cid,offer));
    rules.privatePrice(2,cid,new TradeRules.PrivatePrice(pid,7500,id));
    assertThrows(BusinessException.class,()->trades.create(1,input));
    assertThrows(BusinessException.class,()->rules.privatePrice(2,cid,new TradeRules.PrivatePrice(pid,0,id)));
    int next=jdbc.queryForObject("SELECT offer_id FROM offers WHERE product_id=? AND open_buyer=1",Integer.class,pid);
    rules.privatePrice(2,cid,new TradeRules.PrivatePrice(pid,0,next));
    assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM offers WHERE product_id=? AND open_buyer=1",Integer.class,pid));
    rules.privatePrice(2,cid,offer);
    int last=jdbc.queryForObject("SELECT offer_id FROM offers WHERE product_id=? AND open_buyer=1",Integer.class,pid);
    assertEquals(8100,trades.create(1,new OrderInput(pid,"自提",null,last)).deal_price_cents());
  }

}
