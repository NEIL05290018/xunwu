package com.example.demo.controller;

import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.service.AccountService;
import com.example.demo.service.AuthService.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AccountController {
  private final AccountService service;

  public AccountController(AccountService service) {
    this.service = service;
  }

  @GetMapping("/market")
  public ResponseEntity<Bootstrap> bootstrap(@AuthenticationPrincipal Principal principal) {
    return ResponseEntity.ok(service.bootstrap(principal.id()));
  }

  @PostMapping("/addresses")
  public ResponseEntity<AddressResponse> create(
      @AuthenticationPrincipal Principal principal, @RequestBody AddressInput input) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.address(principal.id(), null, input));
  }

  @PutMapping("/addresses/{id}")
  public ResponseEntity<AddressResponse> update(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody AddressInput input) {
    return ResponseEntity.ok(service.address(principal.id(), id, input));
  }
}
