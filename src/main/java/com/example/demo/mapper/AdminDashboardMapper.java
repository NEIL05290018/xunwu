package com.example.demo.mapper;

import com.example.demo.dto.MarketResponses.*;
import java.util.List;

public interface AdminDashboardMapper {
  java.util.List<com.example.demo.dto.MarketResponses.HeldOrder> heldOrders();
  List<DashboardProduct> products();

  List<DashboardImage> images();

  List<DashboardReport> reports();

  List<DashboardRefund> refunds();
}
