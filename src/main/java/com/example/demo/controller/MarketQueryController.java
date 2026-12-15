package com.example.demo.controller;

import com.example.demo.dto.*;
import com.example.demo.service.AuthService.Principal;
import com.example.demo.service.MarketQueryService;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/queries")
public class MarketQueryController {
  private final MarketQueryService service;

  public MarketQueryController(MarketQueryService service) {
    this.service = service;
  }

  @GetMapping("/products/{id}")
  public JoinedProduct detail(@AuthenticationPrincipal Principal principal, @PathVariable int id) {
    return service.detail(principal.id(), id);
  }

  @GetMapping("/updates")
  public List<java.util.Map<String,Object>> updates(@AuthenticationPrincipal Principal principal){
    return service.updates(principal.id());
  }

  @GetMapping("/favorites")
  public List<JoinedProduct> favorites(@AuthenticationPrincipal Principal principal) {
    return service.favorites(principal.id());
  }

  @GetMapping("/purchases")
  public List<PurchaseSummary> purchases(@AuthenticationPrincipal Principal principal) {
    return service.purchases(principal.id());
  }
}
