package com.example.demo;

import com.example.demo.security.MarketAuthenticationProvider;
import com.example.demo.security.Passwords;
import com.example.demo.service.AuthService.Principal;
import com.fasterxml.jackson.databind.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** 所有测试只连接独立的 xunwu_test 数据库，每项测试恢复夹具。 */
abstract class DatabaseTestSupport {
  @DynamicPropertySource
  static void configureTestDatabase(DynamicPropertyRegistry properties) {
    String url = System.getenv().getOrDefault("TEST_DB_URL",
        "jdbc:mysql://localhost:3306/xunwu_v4_test?allowPublicKeyRetrieval=true&useSSL=false&serverTimezone=Asia/Shanghai");
    String safeUrl = requireTestDatabaseUrl(url);
    // 在 DataSource、schema.sql 和启动种子初始化之前检查，避免误连业务库后才拒绝清空。
    properties.add("spring.datasource.url", () -> safeUrl);
  }

  static String requireTestDatabaseUrl(String url) {
    if (url == null || !url.matches("jdbc:mysql://[^/]+/[A-Za-z0-9_]+_test(?:\\?[^\\r\\n]*)?"))
      throw new IllegalStateException("TEST_DB_URL 必须指定名称以 _test 结尾的独立 MySQL 测试库");
    return url;
  }

  @Autowired JdbcTemplate jdbc;
  @Autowired ObjectMapper testMapper;
  private static final String[] TABLES = {
    "admins",
    "users",
    "addresses",
    "products",
    "product_images",
    "orders",
    "conversations",
    "messages",
    "refunds",
    "reviews",
    "reports",
    "favorites"
  };

  @BeforeEach
  void resetDatabase() throws Exception {
    String db = jdbc.queryForObject("SELECT DATABASE()", String.class);
    if (db == null || !db.endsWith("_test"))
      throw new IllegalStateException("测试数据库名称必须以 _test 结尾，拒绝清空其他库");
    jdbc.update("DELETE FROM offers");
    jdbc.update("DELETE FROM order_events");
    for (int i = TABLES.length - 1; i >= 0; i--) jdbc.update("DELETE FROM `" + TABLES[i] + "`");
    JsonNode seed = testMapper.readTree(new ClassPathResource("demo-seed.json").getInputStream());
    for (String table : TABLES)
      for (JsonNode row : seed.get(table)) {
        List<String> columns = new ArrayList<>();
        List<Object> values = new ArrayList<>();
        row.fields()
            .forEachRemaining(
                entry -> {
                  columns.add(entry.getKey());
                  values.add(testMapper.convertValue(entry.getValue(), Object.class));
                });
        if (table.equals("users") || table.equals("admins")) {
          columns.add("password_hash");
          values.add("test-placeholder");
        }
        jdbc.update(
            "INSERT INTO `"
                + table
                + "` ("
                + String.join(",", columns)
                + ") VALUES ("
                + String.join(",", Collections.nCopies(columns.size(), "?"))
                + ")",
            values.toArray());
      }
    jdbc.update("UPDATE users SET password_hash=?", Passwords.hash("TestUser_2026"));
    jdbc.update("UPDATE admins SET password_hash=?", Passwords.hash("TestAdmin_2026"));
  }

  protected MockHttpSession userSession(int id) {
    return session(id, "USER");
  }

  protected MockHttpSession adminSession(int id) {
    return session(id, "ADMIN");
  }

  private MockHttpSession session(int id, String role) {
    var authentication = MarketAuthenticationProvider.authenticated(new Principal(id, "测试用户", role));
    MockHttpSession session = new MockHttpSession();
    session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
        new SecurityContextImpl(authentication));
    return session;
  }
}
