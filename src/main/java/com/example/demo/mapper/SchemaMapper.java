package com.example.demo.mapper;

import org.apache.ibatis.annotations.Param;

public interface SchemaMapper {
  int featureVersion();
  int conversationVersion();

  int adminCount();

  int userCount();

  int registerDemoSeed(@Param("key") String key);
}
