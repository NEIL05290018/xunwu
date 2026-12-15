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

  @GetMapping("/conversations")
  public java.util.List<ChatSummary> conversations(@AuthenticationPrincipal Principal principal) {
    return service.conversations(principal.id());
  }

  @GetMapping("/conversations/{id}/messages")
  public java.util.List<MessageResponse> messages(@AuthenticationPrincipal Principal principal,
      @PathVariable int id, @RequestParam(defaultValue = "0") int after) {
    return service.messages(principal.id(), id, after);
  }

  @PostMapping("/conversations/{id}/read")
  public ResponseEntity<Void> read(@AuthenticationPrincipal Principal principal,
      @PathVariable int id, @RequestBody ReadInput input) {
    service.markRead(principal.id(), id, input.last_message_id());
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/conversations/{id}/messages")
  public ResponseEntity<MessageResponse> message(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody TextInput input,
      @RequestParam(required=false) Integer productId) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.send(principal.id(), id, input,productId));
  }

  @PostMapping("/products/{id}/reports")
  public ResponseEntity<ReportResponse> report(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody TextInput input) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.report(principal.id(), id, input));
  }
}
