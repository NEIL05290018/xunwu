package com.example.demo;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class ApiContractTests extends DatabaseTestSupport {
  @Autowired MockMvc mvc;

  @Test
  void bindingRoutingAndBodyFailuresUseErrorContract() throws Exception {
    for (String path : new String[] {"/api/products/abc", "/api/products?minPrice=1.5"}) {
      mvc.perform(get(path).session(userSession(1)))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("INVALID"))
          .andExpect(jsonPath("$.message").isNotEmpty());
    }
    mvc.perform(patch("/api/products/101").session(userSession(1))
            .with(csrf().asHeader()))
        .andExpect(status().isMethodNotAllowed())
        .andExpect(header().exists("Allow"))
        .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
    mvc.perform(post("/api/products").session(userSession(1))
            .with(csrf().asHeader()).contentType("text/plain").content("{}"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
    for (String json : new String[] {"{", "null", ""}) {
      mvc.perform(post("/api/products").session(userSession(1))
              .with(csrf().asHeader()).contentType("application/json").content(json))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("INVALID_JSON"));
    }
    mvc.perform(get("/api/no-such-resource").session(userSession(1)))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    mvc.perform(get("/api/products?q=绝不匹配的查询关键字").session(userSession(1)))
        .andExpect(status().isOk()).andExpect(content().json("[]"));
  }

  @Test
  void itemShellAndNestedCategoryFiltersUseNormalRoutes() throws Exception {
    mvc.perform(get("/item/101")).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
    jdbc.update("UPDATE products SET category='数码配件/键盘' WHERE product_id=101");
    for (String category : new String[] {"数码配件", "数码配件/键盘"}) {
      mvc.perform(get("/api/products").param("category", category).param("q", "机械").session(userSession(1)))
          .andExpect(status().isOk()).andExpect(jsonPath("$[0].product_id").value(101));
    }
    mvc.perform(get("/api/products").param("category", "数码配件/耳机")
            .param("q", "机械").session(userSession(1)))
        .andExpect(status().isOk()).andExpect(content().json("[]"));
  }

  @Test
  void protectedWritesDistinguishMissingSessionFromMissingCsrf() throws Exception {
    mvc.perform(post("/api/orders"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    mvc.perform(post("/api/orders").session(userSession(1)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("CSRF"));
    mvc.perform(put("/api/admin/products/111/audit").session(userSession(1)).with(csrf().asHeader()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    for (String path : new String[] {"/api/auth/login", "/api/auth/register", "/api/auth/logout"}) {
      mvc.perform(post(path))
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.code").value("CSRF"));
    }
  }

  @Test
  void adminDashboardOnlyReturnsDataNeededForModeration() throws Exception {
    mvc.perform(get("/api/admin/dashboard")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/admin/dashboard").session(userSession(1))).andExpect(status().isForbidden());
    mvc.perform(get("/api/market").session(adminSession(1))).andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/dashboard").session(adminSession(1)))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
        .andExpect(jsonPath("$.products[0].product_id").value(111))
        .andExpect(jsonPath("$.products[0].seller_nickname").isNotEmpty())
        .andExpect(jsonPath("$.product_images[0].image_url").isNotEmpty())
        .andExpect(jsonPath("$.reports[0].product_title").isNotEmpty())
        .andExpect(jsonPath("$.refunds[0].total_cents").value(7000))
        .andExpect(jsonPath("$.users").doesNotExist())
        .andExpect(jsonPath("$.addresses").doesNotExist())
        .andExpect(jsonPath("$.conversations").doesNotExist())
        .andExpect(jsonPath("$.messages").doesNotExist())
        .andExpect(jsonPath("$.orders").doesNotExist());
  }

  @Test
  void createdLocationsIdentifyReadableResources() throws Exception {
    var product = mvc.perform(post("/api/products").session(userSession(1))
            .with(csrf().asHeader()).contentType("application/json").content("""
              {"title":"接口验证台灯","description":"功能正常","price_cents":4500,
               "category":"生活用品","support_express":false,"support_pickup":true}
              """))
        .andExpect(status().isCreated()).andExpect(header().exists("Location")).andReturn();
    var productId = testMapper.readTree(product.getResponse().getContentAsString()).get("product_id").asInt();
    assertEquals("/api/products/" + productId, product.getResponse().getHeader("Location"));
    mvc.perform(get(product.getResponse().getHeader("Location")).session(userSession(1)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.product_id").value(productId));
    for (String path : new String[] {"/api/products/", "/api/queries/products/"}) {
      mvc.perform(get(path + productId).session(userSession(2)))
          .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    var order = mvc.perform(post("/api/orders").session(userSession(4))
            .with(csrf().asHeader()).contentType("application/json")
            .content("{\"product_id\":112,\"delivery_method\":\"自提\"}"))
        .andExpect(status().isCreated()).andExpect(header().exists("Location")).andReturn();
    var orderId = testMapper.readTree(order.getResponse().getContentAsString()).get("order_id").asInt();
    assertEquals("/api/orders/" + orderId, order.getResponse().getHeader("Location"));
    mvc.perform(get(order.getResponse().getHeader("Location")).session(userSession(4)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.order_id").value(orderId));
  }

  @Test
  void ordersAreAvailableOnlyToBuyerAndSeller() throws Exception {
    for (int uid : new int[] {2, 3}) {
      mvc.perform(get("/api/orders/202").session(userSession(uid)))
          .andExpect(status().isOk()).andExpect(jsonPath("$.order_id").value(202));
      var result = mvc.perform(get("/api/orders").session(userSession(uid)))
          .andExpect(status().isOk()).andReturn();
      boolean found = false;
      for (var row : testMapper.readTree(result.getResponse().getContentAsString()))
        if (row.get("order_id").asInt() == 202) found = true;
      assertTrue(found, "买家和卖家均应能列出此订单");
    }
    mvc.perform(get("/api/orders/202").session(userSession(4)))
        .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
    var unrelated = mvc.perform(get("/api/orders").session(userSession(4)))
        .andExpect(status().isOk()).andReturn();
    for (var row : testMapper.readTree(unrelated.getResponse().getContentAsString()))
      assertNotEquals(202, row.get("order_id").asInt());
    mvc.perform(get("/api/orders/999999").session(userSession(2)))
        .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    mvc.perform(get("/api/orders/202"))
        .andExpect(status().isUnauthorized());
    mvc.perform(get("/api/orders/202").session(adminSession(1)))
        .andExpect(status().isForbidden());
  }

  @Test
  void disabledAccountsCannotUseJoinQueriesOrOrders() throws Exception {
    jdbc.update("UPDATE users SET account_status='停用' WHERE user_id=1");
    for (String path : new String[] {"/api/queries/products/101", "/api/queries/favorites",
        "/api/queries/purchases", "/api/orders", "/api/orders/201"}) {
      mvc.perform(get(path).session(userSession(1)))
          .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
    mvc.perform(get("/api/queries/purchases").session(userSession(999999)))
        .andExpect(status().isNotFound());
  }

  @Test
  void repeatedFavoritePreservesTimestampAndHiddenFavoriteCanBeRemoved() throws Exception {
    mvc.perform(put("/api/products/112/favorite").session(userSession(4))
            .with(csrf().asHeader()))
        .andExpect(status().isNoContent()).andExpect(content().string(""));
    jdbc.update("UPDATE favorites SET favorited_at='2001-01-01 00:00:00' WHERE user_id=4 AND product_id=112");
    mvc.perform(put("/api/products/112/favorite").session(userSession(4))
            .with(csrf().asHeader()))
        .andExpect(status().isNoContent());
    assertEquals("2001-01-01 00:00:00", jdbc.queryForObject(
        "SELECT favorited_at FROM favorites WHERE user_id=4 AND product_id=112", String.class));
    jdbc.update("UPDATE products SET audit_status='待审核',product_status='草稿' WHERE product_id=112");
    for (int attempt = 0; attempt < 2; attempt++) {
      mvc.perform(delete("/api/products/112/favorite").session(userSession(4))
              .with(csrf().asHeader()))
          .andExpect(status().isNoContent()).andExpect(content().string(""));
    }
    assertEquals(0, jdbc.queryForObject(
        "SELECT COUNT(*) FROM favorites WHERE user_id=4 AND product_id=112", Integer.class));
  }

  @Test
  void unknownLoginRoleIsRejectedAndOmittedRoleDefaultsToUser() throws Exception {
    mvc.perform(post("/api/auth/login").session(userSession(1))
            .with(csrf().asHeader()).contentType("application/json")
            .content("{\"account\":\"19900000001\",\"password\":\"TestUser_2026\",\"role\":\"ROOT\"}"))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID"));
    mvc.perform(post("/api/auth/login").session(userSession(1))
            .with(csrf().asHeader()).contentType("application/json")
            .content("{\"account\":\"19900000001\",\"password\":\"TestUser_2026\"}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("USER"));
  }
}
