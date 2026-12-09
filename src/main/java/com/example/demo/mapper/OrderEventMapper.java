package com.example.demo.mapper;

import com.example.demo.model.OrderEvent;
import java.util.List;
import org.apache.ibatis.annotations.Param;

public interface OrderEventMapper {
  int insert(OrderEvent event);
  List<OrderEvent> findByOrder(@Param("id") int orderId);
}
