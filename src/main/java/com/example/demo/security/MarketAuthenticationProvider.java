package com.example.demo.security;

import com.example.demo.service.AuthService;
import java.util.List;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;

@Component
public class MarketAuthenticationProvider implements AuthenticationProvider {
  private final AuthService auth;

  public MarketAuthenticationProvider(AuthService auth) {
    this.auth = auth;
  }

  public record LoginIdentity(String account, String role, String source) {}

  @Override
  public Authentication authenticate(Authentication request) {
    if (!(request.getPrincipal() instanceof LoginIdentity identity)) return null;
    var principal = auth.login(identity.account(), (String) request.getCredentials(),
        identity.role(), identity.source());
    if (principal == null) throw new BadCredentialsException("账号或密码错误");
    return authenticated(principal);
  }

  @Override
  public boolean supports(Class<?> type) {
    return UsernamePasswordAuthenticationToken.class.isAssignableFrom(type);
  }

  public static Authentication authenticated(AuthService.Principal principal) {
    return UsernamePasswordAuthenticationToken.authenticated(
        principal, null, List.of(new SimpleGrantedAuthority("ROLE_" + principal.role())));
  }
}
