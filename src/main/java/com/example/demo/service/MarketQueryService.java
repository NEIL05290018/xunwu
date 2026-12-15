package com.example.demo.service;

import com.example.demo.dto.*;
import com.example.demo.mapper.MarketQueryMapper;
import com.example.demo.mapper.UserMapper;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class MarketQueryService {
  private final MarketQueryMapper mapper;
  private final UserMapper users;

  public MarketQueryService(MarketQueryMapper mapper, UserMapper users) {
    this.mapper = mapper;
    this.users = users;
  }

  public JoinedProduct detail(int uid, int id) {
    activeUser(uid);
    JoinedProduct p = mapper.detail(uid, id);
    if (p == null) throw new BusinessException(BusinessException.Kind.NOT_FOUND, "商品不存在或尚未公开");
    return p;
  }

  public List<JoinedProduct> favorites(int uid) {
    activeUser(uid);
    return mapper.favorites(uid);
  }

  public List<PurchaseSummary> purchases(int uid) {
    activeUser(uid);
    return mapper.purchases(uid);
  }

  public List<java.util.Map<String,Object>> updates(int uid){
    activeUser(uid);
    return mapper.updates(uid);
  }

  private void activeUser(int uid) {
    var user = users.findById(uid);
    MarketSupport.require(user != null, BusinessException.Kind.NOT_FOUND, "用户不存在");
    MarketSupport.require("正常".equals(user.account_status), BusinessException.Kind.FORBIDDEN, "账号已停用");
  }
}
