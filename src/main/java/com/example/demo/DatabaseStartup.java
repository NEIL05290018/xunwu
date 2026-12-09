package com.example.demo;

import com.example.demo.service.SeedService;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class DatabaseStartup implements ApplicationRunner {
  private final SeedService seeds;
  private final com.example.demo.mapper.SchemaMapper schema;

  public DatabaseStartup(SeedService seeds, com.example.demo.mapper.SchemaMapper schema) {
    this.seeds = seeds;
    this.schema = schema;
  }

  @Override
  public void run(ApplicationArguments args) throws Exception {
    if (schema.featureVersion() != 31)
      throw new IllegalStateException("检测到v4.1旧表结构。请先备份数据库并执行 database/migrate-v4.1-to-v4.2.sql，再启动。不会清空旧数据。");
    seeds.initialize();
  }
}
