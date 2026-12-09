package com.example.demo.model;

/** messages：对应最终报告，数据访问只通过 Repository。 */
public class Message {
  public String message_type = "TEXT";
  public Integer product_id;
  public String snapshot_title;
  public Integer snapshot_price_cents;

  public Integer message_id;
  public Integer conversation_id;
  public Integer sender_id;
  public String content;
  public String sent_at;
}
