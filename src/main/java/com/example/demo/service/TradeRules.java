package com.example.demo.service;

import static com.example.demo.service.BusinessException.Kind.*;
import com.example.demo.model.*;
import com.example.demo.repository.MarketRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.time.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(isolation=Isolation.READ_COMMITTED)
public class TradeRules extends MarketSupport {
  private final JdbcTemplate db;
  private final OrderWorkflow workflow;
  @Value("${xunwu.ship-seconds:172800}") long ship;
  @Value("${xunwu.receipt-seconds:604800}") long receipt;
  @Value("${xunwu.after-sale-seconds:604800}") long after;
  public TradeRules(MarketRepository repo,ObjectMapper mapper,JdbcTemplate db,OrderWorkflow workflow){
    super(repo,mapper);this.db=db;this.workflow=workflow;
  }
  public record Bid(int product_id,int bid_cents) {}
  public record Board(List<Map<String,Object>> offers,List<Map<String,Object>> deadlines,
      List<Map<String,Object>> current_item) {}
  public Board board(int uid){return board(uid,null);}
  public Board board(int uid,Integer pid){
    user(uid);
    return new Board(db.queryForList("""
      SELECT b.offer_id,b.product_id,b.buyer_id,b.bid_cents,b.list_cents,p.title,
       IF(b.state IN ('待答复','已接受') AND (b.expires_at<=? OR p.product_status<>'在售' OR p.price_cents<>b.list_cents),'已失效',b.state) state,
       DATE_FORMAT(b.expires_at,'%Y-%m-%d %H:%i:%s') expires_at,b.order_id
      FROM offers b JOIN products p USING(product_id)
      WHERE b.buyer_id=? OR p.seller_id=? ORDER BY b.offer_id DESC
      """,now(),uid,uid),db.queryForList("""
      SELECT d.order_id,d.stage,DATE_FORMAT(d.due_at,'%Y-%m-%d %H:%i:%s') due_at,d.due_at<=? overdue
      FROM trade_deadlines d JOIN orders o USING(order_id) JOIN products p USING(product_id)
      WHERE o.buyer_id=? OR p.seller_id=?
      """,now(),uid,uid),pid==null?List.of():db.queryForList("""
      SELECT p.product_id,p.product_status,p.price_cents,o.order_id,o.buyer_id,o.order_status
      FROM products p LEFT JOIN orders o ON o.active_product_id=p.product_id
        AND (p.seller_id=? OR o.buyer_id=?)
      WHERE p.product_id=? AND (p.audit_status='通过' OR p.seller_id=?)
      """,uid,uid,pid,uid));
  }
  private void available(Product p){
    require("在售".equals(p.product_status)&&workflow.saleAllowed(p),CONFLICT,"商品已不可议价");
  }
  public void bid(int uid,Bid bid){
    user(uid);Product p=lockProduct(bid.product_id());available(p);
    require(p.seller_id!=uid,FORBIDDEN,"不能对自己的商品出价");
    require(bid.bid_cents()>0&&bid.bid_cents()<p.price_cents,INVALID,"出价必须大于零且低于标价");
    db.update("UPDATE offers SET state='已失效' WHERE product_id=? AND open_buyer=? AND expires_at<=?",p.product_id,uid,now());
    require(db.queryForObject("SELECT COUNT(*) FROM offers WHERE product_id=? AND open_buyer=?",Integer.class,p.product_id,uid)==0,CONFLICT,"已有有效报价，请先撤回");
    String time=now();
    db.update("INSERT INTO offers(product_id,buyer_id,list_cents,bid_cents,created_at,expires_at) VALUES(?,?,?,?,?,DATE_ADD(?,INTERVAL 24 HOUR))",p.product_id,uid,p.price_cents,bid.bid_cents(),time,time);
    notifyOffer(p,uid,uid,bid.bid_cents(),"买家出价");
  }
  private void notifyOffer(Product p,int buyer,int sender,int cents,String action){
    Conversation chat=repository.conversation().findPair(buyer,p.seller_id);
    if(chat==null)return;
    Message m=new Message();
    m.conversation_id=chat.conversation_id;m.sender_id=sender;m.sent_at=now();
    m.content="「"+p.title+"」"+action+" ¥"+java.math.BigDecimal.valueOf(cents,2).toPlainString();
    repository.message().insert(m);
  }
  public void decide(int uid,int id,String action){
    user(uid);
    var ids=db.queryForList("SELECT product_id FROM offers WHERE offer_id=?",Integer.class,id);
    require(!ids.isEmpty(),NOT_FOUND,"报价不存在");
    Product p=lockProduct(ids.get(0));
    int changed;
    if("withdraw".equals(action)){
      changed=db.update("UPDATE offers SET state='已撤回' WHERE offer_id=? AND open_buyer=? AND expires_at>?",id,uid,now());
    }else{
      require(p.seller_id==uid,FORBIDDEN,"仅卖家可以决定报价");available(p);
      require(Set.of("accept","reject").contains(action),INVALID,"操作无效");
      changed=db.update("UPDATE offers SET state=? WHERE offer_id=? AND state='待答复' AND expires_at>? AND list_cents=?",
        "accept".equals(action)?"已接受":"已拒绝",id,now(),p.price_cents);
    }
    require(changed==1,CONFLICT,"报价已变化或无权操作，请刷新");
    var bid=db.queryForMap("SELECT buyer_id,bid_cents FROM offers WHERE offer_id=?",id);
    notifyOffer(p,((Number)bid.get("buyer_id")).intValue(),uid,((Number)bid.get("bid_cents")).intValue(),
        switch(action){case "accept" -> "卖家已接受出价";case "reject" -> "卖家已拒绝出价";default -> "买家已撤回报价";});
  }
  // 调用方先锁商品。同一事务内取价、创建订单和核销。
  public int price(Product p,int uid,Integer id){
    if(id==null){
      require(db.queryForObject("SELECT COUNT(*) FROM offers WHERE product_id=? AND open_buyer=? AND state='已接受' AND list_cents=? AND expires_at>?",
          Integer.class,p.product_id,uid,p.price_cents,now())==0,CONFLICT,"卖家已设置专拍价，请核对新价格");
      return p.price_cents;
    }
    var prices=db.queryForList("SELECT bid_cents FROM offers WHERE offer_id=? AND product_id=? AND buyer_id=? AND list_cents=? AND state='已接受' AND expires_at>? FOR UPDATE",
        Integer.class,id,p.product_id,uid,p.price_cents,now());
    require(!prices.isEmpty(),CONFLICT,"报价未获接受、已失效或不属于本次交易");
    return prices.get(0);
  }
  public void consume(TradeOrder o,Integer id){
    if(id!=null)require(db.update("UPDATE offers SET state='已成交',order_id=? WHERE offer_id=? AND state='已接受' AND expires_at>?",o.order_id,id,now())==1,CONFLICT,"报价已过期");
    invalidate(o.product_id);
  }
  public void invalidate(int pid){
    db.update("UPDATE offers SET state='已失效' WHERE product_id=? AND open_buyer IS NOT NULL",pid);
  }
  @Value("${xunwu.refund-stage-seconds:259200}") long refundWindow;

  public List<Integer> overdueCases(Integer orderId){
    return db.queryForList("""
      SELECT order_id FROM refunds WHERE refund_status IN ('待处理','待退回','待收退货')
      AND GREATEST(created_at,COALESCE(processed_at,created_at),COALESCE(returned_at,created_at))
        <= DATE_SUB(?,INTERVAL ? SECOND)
      """+(orderId==null?" ORDER BY order_id LIMIT 50":" AND order_id="+orderId),
      Integer.class,now(),Math.max(60,refundWindow));
  }
  public void pause(int id){
    db.update("""
      INSERT INTO paused_trade_clocks(order_id,stage,remaining_seconds)
      SELECT order_id,stage,GREATEST(0,TIMESTAMPDIFF(SECOND,?,due_at))
      FROM trade_deadlines WHERE order_id=? AND stage<>'售后申请'
      """,now(),id);
    db.update("DELETE FROM trade_deadlines WHERE order_id=? AND stage<>'售后申请'",id);
  }
  public void resume(TradeOrder order){
    if(order.fulfillment_hold==1)return;
    int id=order.order_id;
    int restored=db.update("""
      INSERT INTO trade_deadlines(order_id,stage,due_at)
      SELECT order_id,stage,DATE_ADD(?,INTERVAL remaining_seconds SECOND)
      FROM paused_trade_clocks WHERE order_id=?
      """,now(),id);
    if(restored==1)db.update("DELETE FROM paused_trade_clocks WHERE order_id=?",id);
    else if(db.queryForObject("SELECT COUNT(*) FROM trade_deadlines WHERE order_id=?",Integer.class,id)==0)
      restart(order); // 兼容升级前已经暂停且没有剩余时间记录的订单
  }
  public void clear(int id){
    db.update("DELETE FROM paused_trade_clocks WHERE order_id=?",id);
    db.update("DELETE FROM trade_deadlines WHERE order_id=?",id);}
  public void restart(TradeOrder o){
    clear(o.order_id);
    if(o.fulfillment_hold==1)return;
    String stage=switch(o.order_status){
      case "待交付" -> "交付";
      case "待收货" -> "快递".equals(o.delivery_method)?"快递签收":null;
      case "已完成" -> "售后申请";
      default -> null;
    };
    if(stage==null)return;
    long seconds=switch(stage){case "交付" -> ship;case "快递签收" -> receipt;default -> after;};
    require(seconds>=5&&seconds<=31536000,INVALID,"期限配置超出范围");
    db.update("INSERT INTO trade_deadlines VALUES(?,?,?)",o.order_id,stage,LocalDateTime.now(ZoneId.of("Asia/Shanghai")).plusSeconds(seconds).withNano(0));
  }
  public boolean due(int id,String stage){
    return db.queryForObject("SELECT COUNT(*) FROM trade_deadlines WHERE order_id=? AND stage=? AND due_at<=?",Integer.class,id,stage,now())==1;
  }
  public List<Integer> candidates(){
    return db.queryForList("SELECT order_id FROM trade_deadlines WHERE stage IN ('交付','快递签收') AND due_at<=? ORDER BY due_at LIMIT 100",Integer.class,now());
  }
  public record PrivatePrice(int product_id,Integer bid_cents,int expected_offer_id) {
    public PrivatePrice(int product,int cents){this(product,cents,0);}
  }

  // 会话双方由服务端解析，客户端不能指定优惠接收人。
  public void privatePrice(int uid,int conversationId,PrivatePrice input){
    user(uid);
    Conversation c=repository.conversation().findById(conversationId);
    require(c!=null,NOT_FOUND,"会话不存在");
    require(c.initiator_id==uid||c.peer_id==uid,FORBIDDEN,"无权操作该会话");
    int buyer=c.initiator_id==uid?c.peer_id:c.initiator_id;
    user(buyer);
    Product p=lockProduct(input.product_id());
    require(p.seller_id==uid,FORBIDDEN,"只有该商品的卖家可以设置专拍价");
    available(p);
    require(db.queryForObject("""
      SELECT EXISTS(SELECT 1 FROM messages WHERE conversation_id=? AND product_id=?
        AND message_type='PRODUCT' AND sender_id=?)
      """,Integer.class,conversationId,p.product_id,buyer)==1,CONFLICT,"请让买家先从商品详情发起咨询");
    require(input.bid_cents()!=null,INVALID,"请填写专拍价");
    int cents=input.bid_cents();
    require(cents>=0&&cents<p.price_cents,INVALID,"专拍价须低于标价");
    // 商品行已锁定。卖家在多个标签同时操作时，旧窗口不能覆盖刚刚发送的新价格。
    int current=db.queryForObject("""
      SELECT COALESCE(MAX(offer_id),0) FROM offers WHERE product_id=? AND open_buyer=?
        AND expires_at>? AND state='已接受'
      """,Integer.class,p.product_id,buyer,now());
    require(current==input.expected_offer_id(),CONFLICT,"专拍价已变化，请关闭弹窗刷新消息后再操作");
    int replaced=db.update("""
      UPDATE offers SET state='已失效' WHERE product_id=? AND open_buyer=?
        AND state='已接受' AND expires_at>?
      """,p.product_id,buyer,now());
    if(cents==0) require(replaced==1,CONFLICT,"当前没有有效专拍价");
    else {
      db.update("UPDATE offers SET state='已失效' WHERE product_id=? AND open_buyer IS NOT NULL AND buyer_id=?",p.product_id,buyer);
      String time=now();
      db.update("""
        INSERT INTO offers(product_id,buyer_id,list_cents,bid_cents,state,created_at,expires_at)
        VALUES(?,?,?,?,'已接受',?,DATE_ADD(?,INTERVAL 24 HOUR))
        """,p.product_id,buyer,p.price_cents,cents,time,time);
    }
    Message m=new Message();
    m.conversation_id=conversationId;m.sender_id=uid;m.sent_at=now();
    m.content="「"+p.title+"」"+(cents==0?"已取消专拍价":"专拍价 ¥"+java.math.BigDecimal.valueOf(cents,2).toPlainString()+"，仅你可用，24 小时内有效。请在商品卡片核对后下单。");
    repository.message().insert(m);
  }


}
