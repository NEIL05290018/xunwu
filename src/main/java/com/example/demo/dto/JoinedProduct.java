package com.example.demo.dto;

/** 商品与卖家的公开信息；不包含手机号或密码。 */
public class JoinedProduct extends com.example.demo.model.Product {
  public int completed_sales;
  public int buyer_reviews;
  public int favorite_count;
  public String seller_nickname;
  public String favorited_at;
}
