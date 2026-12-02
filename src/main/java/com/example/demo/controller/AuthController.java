package com.example.demo.controller;

import com.example.demo.dto.MarketResponses.ErrorResponse;
import com.example.demo.security.LoginRateLimiter;
import com.example.demo.security.MarketAuthenticationProvider;
import com.example.demo.security.MarketAuthenticationProvider.LoginIdentity;
import com.example.demo.service.AuthService;
import com.example.demo.service.AuthService.Principal;
import jakarta.servlet.http.*;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
  private final AuthService service;
  private final AuthenticationManager authenticationManager;
  private final SecurityContextRepository contextRepository;
  private final SessionAuthenticationStrategy sessions;

  public AuthController(AuthService service, AuthenticationManager authenticationManager,
      SecurityContextRepository contextRepository, SessionAuthenticationStrategy sessions) {
    this.service = service;
    this.authenticationManager = authenticationManager;
    this.contextRepository = contextRepository;
    this.sessions = sessions;
  }

  public record Login(String account, String password, String role) {}

  public record Registration(String nickname, String phone, String password) {}

  public record SessionInfo(
      Integer user_id, Integer admin_id, String nickname, String role, String csrf) {}

  @GetMapping("/session")
  public SessionInfo session(@AuthenticationPrincipal Principal principal, HttpServletRequest request) {
    return sessionInfo(principal, request);
  }

  @PostMapping("/login")
  public ResponseEntity<?> login(
      @RequestBody Login input, HttpServletRequest request, HttpServletResponse response) {
    var identity = new LoginIdentity(input.account(), input.role(), request.getRemoteAddr());
    try {
      var authentication = authenticationManager.authenticate(
          UsernamePasswordAuthenticationToken.unauthenticated(identity, input.password()));
      return ResponseEntity.ok(establishSession(authentication, request, response));
    } catch (BadCredentialsException error) {
      return ResponseEntity.status(401).body(new ErrorResponse("UNAUTHORIZED", error.getMessage()));
    } catch (LoginRateLimiter.Limited error) {
      return ResponseEntity.status(429)
          .header(HttpHeaders.RETRY_AFTER, Long.toString(error.retryAfterSeconds()))
          .body(new ErrorResponse("TOO_MANY_REQUESTS", "登录尝试过多，请稍后重试"));
    }
  }

  @PostMapping("/register")
  public ResponseEntity<SessionInfo> register(
      @RequestBody Registration input, HttpServletRequest request, HttpServletResponse response) {
    var principal = service.register(input.nickname(), input.phone(), input.password());
    var authentication = MarketAuthenticationProvider.authenticated(principal);
    return ResponseEntity.status(201).body(establishSession(authentication, request, response));
  }

  private SessionInfo establishSession(
      Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
    sessions.onAuthentication(authentication, request, response);
    var context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    SecurityContextHolder.setContext(context);
    contextRepository.saveContext(context, request, response);
    return sessionInfo((Principal) authentication.getPrincipal(), request);
  }

  private SessionInfo sessionInfo(Principal principal, HttpServletRequest request) {
    String csrf = ((CsrfToken) request.getAttribute(CsrfToken.class.getName())).getToken();
    if (principal == null) return new SessionInfo(null, null, null, null, csrf);
    return new SessionInfo(
        "USER".equals(principal.role()) ? principal.id() : null,
        "ADMIN".equals(principal.role()) ? principal.id() : null,
        principal.nickname(), principal.role(), csrf);
  }
}
