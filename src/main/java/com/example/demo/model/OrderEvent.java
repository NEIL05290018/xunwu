package com.example.demo.model;

/** 与订单状态在同一事务保存的业务操作记录。 */
public class OrderEvent {
  public Integer event_id;
  public Integer order_id;
  public String actor_role;
  public Integer actor_id;
  public String actor_name;
  public String action;
  public String from_status;
  public String to_status;
  public String detail;
  public String created_at;
}
