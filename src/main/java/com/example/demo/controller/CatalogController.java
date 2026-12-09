package com.example.demo.controller;

import com.example.demo.dto.MarketRequests.*;
import com.example.demo.dto.MarketResponses.*;
import com.example.demo.service.AuthService.Principal;
import com.example.demo.service.CatalogService;
import java.net.URI;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/products")
public class CatalogController {
  private final CatalogService service;

  public CatalogController(CatalogService service) {
    this.service = service;
  }

  @GetMapping
  public ResponseEntity<List<ProductResponse>> find(
      @AuthenticationPrincipal Principal principal,
      @RequestParam(required = false) String category,
      @RequestParam(required = false) String q,
      @RequestParam(defaultValue = "market") String scope,
      @RequestParam(required = false) Integer minPrice,
      @RequestParam(required = false) Integer maxPrice) {
    return ResponseEntity.ok(service.find(principal.id(), category, q, scope, minPrice, maxPrice));
  }

  public record BatchDeleteInput(List<Integer> ids) {}

  @PostMapping("/{id}/listing")
  public ResponseEntity<ProductResponse> listing(@AuthenticationPrincipal Principal principal,
      @PathVariable int id, @RequestBody ListingInput input) {
    return ResponseEntity.ok(service.listing(principal.id(), id, input.action()));
  }

  @PostMapping("/batch-delete")
  public java.util.Map<String, Integer> deleteBatch(
      @AuthenticationPrincipal Principal principal, @RequestBody BatchDeleteInput input) {
    return java.util.Map.of("deleted", service.deleteBatch(principal.id(), input.ids()));
  }

  @GetMapping("/{id}")
  public ResponseEntity<ProductResponse> detail(
      @AuthenticationPrincipal Principal principal, @PathVariable int id) {
    return ResponseEntity.ok(service.detail(principal.id(), id));
  }

  @PostMapping
  public ResponseEntity<ProductResponse> create(
      @AuthenticationPrincipal Principal principal, @RequestBody ProductInput input) {
    ProductResponse saved = service.save(principal.id(), null, input);
    return ResponseEntity.created(URI.create("/api/products/" + saved.product_id())).body(saved);
  }

  @PutMapping("/{id}")
  public ResponseEntity<ProductResponse> update(
      @AuthenticationPrincipal Principal principal, @PathVariable int id, @RequestBody ProductInput input) {
    return ResponseEntity.ok(service.save(principal.id(), id, input));
  }

  @DeleteMapping("/{id}")
  public ResponseEntity<Void> delete(@AuthenticationPrincipal Principal principal, @PathVariable int id) {
    service.delete(principal.id(), id);
    return ResponseEntity.noContent().build();
  }

  @PutMapping("/{id}/favorite")
  public ResponseEntity<Void> favorite(@AuthenticationPrincipal Principal principal, @PathVariable int id) {
    service.favorite(principal.id(), id, true);
    return ResponseEntity.noContent().build();
  }

  @DeleteMapping("/{id}/favorite")
  public ResponseEntity<Void> unfavorite(
      @AuthenticationPrincipal Principal principal, @PathVariable int id) {
    service.favorite(principal.id(), id, false);
    return ResponseEntity.noContent().build();
  }
}
