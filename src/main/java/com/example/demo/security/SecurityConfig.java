package com.example.demo.security;

import static org.springframework.http.HttpMethod.*;

import com.example.demo.dto.MarketResponses.ErrorResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

@Configuration
public class SecurityConfig {
  private static final PathPatternRequestMatcher.Builder PATH = PathPatternRequestMatcher.withDefaults();
  private static final RequestMatcher API = PATH.matcher("/api/**");
  private static final RequestMatcher LOGIN = PATH.matcher(POST, "/api/auth/login");
  private static final RequestMatcher REGISTER = PATH.matcher(POST, "/api/auth/register");
  private static final RequestMatcher LOGOUT = PATH.matcher(POST, "/api/auth/logout");
  private static final RequestMatcher PUBLIC_AUTH_WRITES = new OrRequestMatcher(LOGIN, REGISTER, LOGOUT);
  private static final XorCsrfTokenRequestAttributeHandler CSRF_HANDLER =
      new XorCsrfTokenRequestAttributeHandler();

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http, SecurityContextRepository contextRepository,
      CsrfTokenRepository csrfTokens, ObjectMapper mapper) throws Exception {
    return http
        .securityContext(context -> context.securityContextRepository(contextRepository))
        .requestCache(AbstractHttpConfigurer::disable)
        .csrf(csrf -> csrf.csrfTokenRepository(csrfTokens).csrfTokenRequestHandler(CSRF_HANDLER))
        .headers(headers -> headers.referrerPolicy(policy -> policy.policy(ReferrerPolicy.SAME_ORIGIN)))
        .authorizeHttpRequests(rules -> rules
            .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
            .requestMatchers("/", "/index.html", "/assets/**", "/css/**", "/js/**", "/photo-credits.html")
                .permitAll()
            .requestMatchers(GET, "/item/*", "/data/categories.json").permitAll()
            .requestMatchers(PATH.matcher(GET, "/api/auth/session"), PATH.matcher(HEAD, "/api/auth/session"),
                PUBLIC_AUTH_WRITES).permitAll()
            .requestMatchers(PATH.matcher("/api/admin/**")).hasRole("ADMIN")
            .requestMatchers(API).hasRole("USER")
            .anyRequest().denyAll())
        .exceptionHandling(errors -> errors
            .authenticationEntryPoint((request, response, failure) ->
                writeError(mapper, response, 401, "UNAUTHORIZED", "请先登录"))
            .accessDeniedHandler((request, response, failure) -> {
              if (failure instanceof CsrfException) {
                var authentication = SecurityContextHolder.getContext().getAuthentication();
                boolean anonymous = authentication == null || authentication instanceof AnonymousAuthenticationToken;
                // 登录、注册和退出也校验 CSRF，受保护接口在会话失效时通知前端重新登录。
                if (anonymous && API.matches(request) && !PUBLIC_AUTH_WRITES.matches(request)) {
                  writeError(mapper, response, 401, "UNAUTHORIZED", "请先登录");
                } else {
                  writeError(mapper, response, 403, "CSRF", "页面凭据失效，请刷新后重试");
                }
              } else {
                writeError(mapper, response, 403, "FORBIDDEN", "当前身份无权访问此资源");
              }
            }))
        .logout(logout -> logout.logoutRequestMatcher(LOGOUT)
            .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
        .build();
  }

  @Bean
  AuthenticationManager authenticationManager(MarketAuthenticationProvider provider) {
    return new ProviderManager(provider);
  }

  @Bean
  SecurityContextRepository securityContextRepository() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  CsrfTokenRepository csrfTokenRepository() {
    return new HttpSessionCsrfTokenRepository();
  }

  @Bean
  SessionAuthenticationStrategy sessionAuthenticationStrategy(CsrfTokenRepository csrfTokens) {
    var rotateCsrf = new CsrfAuthenticationStrategy(csrfTokens);
    rotateCsrf.setRequestHandler(CSRF_HANDLER);
    return new CompositeSessionAuthenticationStrategy(
        List.of(new ChangeSessionIdAuthenticationStrategy(), rotateCsrf));
  }

  private static void writeError(
      ObjectMapper mapper, HttpServletResponse response, int status, String code, String message)
      throws IOException {
    response.setStatus(status);
    response.setContentType("application/json;charset=UTF-8");
    mapper.writeValue(response.getWriter(), new ErrorResponse(code, message));
  }
}
