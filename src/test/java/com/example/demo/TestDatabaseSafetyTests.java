package com.example.demo;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class TestDatabaseSafetyTests {
  @Test
  void acceptsExplicitTestDatabaseNames() {
    for (String url : new String[] {"jdbc:mysql://localhost:3306/xunwu_test",
        "jdbc:mysql://127.0.0.1:13316/xunwu_course_test?useSSL=false"})
      assertEquals(url, DatabaseTestSupport.requireTestDatabaseUrl(url));
  }

  @Test
  void rejectsBusinessOrMissingDatabaseBeforeConnecting() {
    for (String url : new String[] {null, "", "jdbc:mysql://localhost:3306/xunwu",
        "jdbc:mysql://localhost:3306/xunwu?name=fake_test", "jdbc:mysql://localhost:3306/",
        "jdbc:mysql://localhost:3306/xunwu_test_backup", "jdbc:mysql://localhost:3306/%78unwu_test"})
      assertThrows(IllegalStateException.class, () -> DatabaseTestSupport.requireTestDatabaseUrl(url));
  }
}
