package com.example.demo.mapper;

import com.example.demo.dto.MarketResponses.*;
import java.util.List;

public interface AdminDashboardMapper {
  List<DashboardProduct> products();

  List<DashboardImage> images();

  List<DashboardReport> reports();

  List<DashboardRefund> refunds();
}
