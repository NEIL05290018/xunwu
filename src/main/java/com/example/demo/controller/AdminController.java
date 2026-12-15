package com.example.demo.controller;

import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.service.AccountService;
import com.example.demo.service.AuthService.Principal;
import com.example.demo.service.CatalogService;
import com.example.demo.service.CommunityService;
import com.example.demo.service.TradeService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** 管理员身份由服务器会话验证，业务层再次检查管理员是否存在。 */
@RestController
@RequestMapping("/api/admin")
public class AdminController {
  private final AccountService accounts;
  private final CatalogService catalog;
  private final CommunityService community;
  private final TradeService trades;

  public AdminController(AccountService accounts, CatalogService catalog, CommunityService community, TradeService trades) {
    this.accounts = accounts;
    this.catalog = catalog;
    this.community = community;
    this.trades = trades;
  }

  @PutMapping("/refunds/{id}/deny-return")
  public RefundResponse denyReturn(@AuthenticationPrincipal Principal principal,
      @PathVariable int id,@RequestBody TextInput input){
    return trades.denyReturn(principal.id(),id,input);
  }

  @PutMapping("/refunds/{id}")
  public RefundResponse arbitrate(@AuthenticationPrincipal Principal principal,
      @PathVariable int id, @RequestBody DecisionInput input) {
    return trades.arbitrate(principal.id(), id, input);
  }

  @PutMapping("/orders/{id}/resolution")
  public TradeOrderResponse resolve(@AuthenticationPrincipal Principal principal,
      @PathVariable int id, @RequestBody HoldResolutionInput input) {
    return trades.resolveHold(principal.id(), id, input.action(), input.note());
  }

  @GetMapping("/orders/{id}/events")
  public java.util.List<OrderEventResponse> events(@AuthenticationPrincipal Principal principal, @PathVariable int id) {
    return trades.adminEvents(principal.id(), id);
  }

  @GetMapping("/dashboard")
  public AdminDashboard dashboard(@AuthenticationPrincipal Principal principal) {
    return accounts.dashboard(principal.id());
  }

  @PutMapping("/products/{id}/audit")
  public ResponseEntity<ProductResponse> audit(
      @AuthenticationPrincipal Principal principal,
      @PathVariable int id,
      @RequestBody DecisionInput input) {
    return ResponseEntity.ok(catalog.audit(principal.id(), id, input));
  }

  @PutMapping("/reports/{id}")
  public ResponseEntity<ReportResponse> report(
      @AuthenticationPrincipal Principal principal,
      @PathVariable int id,
      @RequestBody DecisionInput input) {
    return ResponseEntity.ok(community.decideReport(principal.id(), id, input));
  }
}
