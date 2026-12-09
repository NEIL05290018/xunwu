package com.example.demo.model;

/** refunds：对应最终报告，数据访问只通过 Repository。 */
public class Refund {
  public String refund_type = "仅退款";
  public String seller_reply;
  public String processed_at;
  public String return_method;
  public String return_carrier;
  public String return_tracking_no;
  public String returned_at;
  public String dispute_reason;

  public Integer refund_id;
  public Integer order_id;
  public String reason;
  public String refund_status;
  public Integer admin_id;
  public String admin_opinion;
  public String created_at;
}
