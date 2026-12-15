package com.example.demo.controller;

import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.service.AuthService.Principal;
import com.example.demo.service.TradeService;
import java.net.URI;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class TradeController {
  @org.springframework.beans.factory.annotation.Autowired private com.example.demo.service.TradeRules rules;
  @PostMapping("/conversations/{id}/private-price")
  public void privatePrice(@AuthenticationPrincipal Principal p,@PathVariable int id,
      @RequestBody com.example.demo.service.TradeRules.PrivatePrice input){
    rules.privatePrice(p.id(),id,input);
  }
  @GetMapping("/offers")
  public Object offers(@AuthenticationPrincipal Principal p,@RequestParam(required=false) Integer productId){return rules.board(p.id(),productId);}
  @PostMapping("/offers")
  public void bid(@AuthenticationPrincipal Principal p,@RequestBody com.example.demo.service.TradeRules.Bid bid){rules.bid(p.id(),bid);}
  @PostMapping("/offers/{id}/{action}")
  public void decide(@AuthenticationPrincipal Principal p,@PathVariable int id,@PathVariable String action){rules.decide(p.id(),id,action);}

  private final TradeService service;
  public TradeController(TradeService service) {
    this.service = service;
  }

  @GetMapping("/orders")
  public ResponseEntity<List<TradeOrderResponse>> orders(@AuthenticationPrincipal Principal principal) {
    return ResponseEntity.ok(service.find(principal.id()));
  }

  @GetMapping("/orders/{id}")
  public ResponseEntity<TradeOrderResponse> detail(
      @AuthenticationPrincipal Principal principal, @PathVariable int id) {
    return ResponseEntity.ok(service.detail(principal.id(), id));
  }

  @PostMapping("/orders")
  public ResponseEntity<TradeOrderResponse> create(
      @AuthenticationPrincipal Principal principal, @RequestBody OrderInput input) {
    TradeOrderResponse saved = service.create(principal.id(), input);
    return ResponseEntity.created(URI.create("/api/orders/" + saved.order_id())).body(saved);
  }

  @GetMapping("/orders/{id}/events")
  public List<OrderEventResponse> events(@AuthenticationPrincipal Principal principal, @PathVariable int id) {
    return service.events(principal.id(), id);
  }

  @PostMapping("/orders/{id}/actions/{action}")
  public ResponseEntity<TradeOrderResponse> transition(
      @AuthenticationPrincipal Principal principal,
      @PathVariable int id,
      @PathVariable String action,
      @RequestBody(required = false) ShippingInput input) {
    return ResponseEntity.ok(service.transition(principal.id(), id, action, input));
  }

  @PostMapping("/orders/{id}/refunds")
  public ResponseEntity<RefundResponse> refund(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody RefundInput input) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.refund(principal.id(), id, input));
  }

  @PutMapping("/refunds/{id}")
  public ResponseEntity<RefundResponse> decideRefund(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody DecisionInput input) {
    return ResponseEntity.ok(service.decideRefund(principal.id(), id, input));
  }

  @PostMapping("/refunds/{id}/return")
  public RefundResponse returnGoods(@AuthenticationPrincipal Principal principal,
      @PathVariable int id, @RequestBody ReturnInput input) {
    return service.returnGoods(principal.id(), id, input);
  }

  @PostMapping("/refunds/{id}/actions/{action}")
  public RefundResponse refundAction(@AuthenticationPrincipal Principal principal,
      @PathVariable int id, @PathVariable String action, @RequestBody(required = false) TextInput input) {
    return service.refundAction(principal.id(), id, action, input);
  }

  @PostMapping("/orders/{id}/reviews")
  public ResponseEntity<ReviewResponse> review(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody TextInput input) {
    return ResponseEntity.status(HttpStatus.CREATED).body(service.review(principal.id(), id, input));
  }
}
