package com.example.demo.controller;

import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.service.AuthService.Principal;
import com.example.demo.service.CommunityService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class CommunityController {
  private final CommunityService service;

  public CommunityController(CommunityService service) {
    this.service = service;
  }

  @PostMapping("/conversations")
  public ResponseEntity<ConversationResponse> conversation(
      @AuthenticationPrincipal Principal principal, @RequestBody ConversationInput input) {
    return ResponseEntity.ok(service.conversation(principal.id(), input));
  }

  @PostMapping("/conversations/{id}/messages")
  public ResponseEntity<MessageResponse> message(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody TextInput input) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.send(principal.id(), id, input));
  }

  @PostMapping("/products/{id}/reports")
  public ResponseEntity<ReportResponse> report(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody TextInput input) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.report(principal.id(), id, input));
  }
}
