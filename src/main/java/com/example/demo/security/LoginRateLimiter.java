package com.example.demo.security;

import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class LoginRateLimiter {
  private static final long WINDOW_NANOS = TimeUnit.MINUTES.toNanos(5);
  private static final int ACCOUNT_LIMIT = 5;
  private static final int SOURCE_LIMIT = 20;
  private static final int MAX_KEYS = 10_000;
  private static final Pattern ACCENTS = Pattern.compile("\\p{M}+");

  private final LinkedHashMap<String, Window> accounts = new LinkedHashMap<>();
  private final LinkedHashMap<String, Window> sources = new LinkedHashMap<>();

  public <T> T verify(String account, String role, String source, Supplier<T> authenticate) {
    String normalized = ACCENTS.matcher(Normalizer.normalize(account, Normalizer.Form.NFKD))
        .replaceAll("").toLowerCase(Locale.ROOT);
    String accountKey = role + ":" + normalized;
    Attempt attempt = reserve(accountKey, source);
    T result = authenticate.get();
    if (result != null) release(accountKey, source, attempt);
    return result;
  }

  private synchronized Attempt reserve(String account, String source) {
    long now = System.nanoTime();
    removeExpired(accounts, now);
    removeExpired(sources, now);
    long wait = Math.max(waitTime(accounts, account, ACCOUNT_LIMIT, now),
        waitTime(sources, source, SOURCE_LIMIT, now));
    if (wait > 0) throw new Limited(TimeUnit.NANOSECONDS.toSeconds(wait - 1) + 1);
    Window accountWindow = accounts.computeIfAbsent(account, key -> new Window(now + WINDOW_NANOS));
    Window sourceWindow = sources.computeIfAbsent(source, key -> new Window(now + WINDOW_NANOS));
    accountWindow.attempts++;
    sourceWindow.attempts++;
    return new Attempt(accountWindow, sourceWindow);
  }

  private synchronized void release(String account, String source, Attempt attempt) {
    if (--attempt.account.attempts == 0) accounts.remove(account, attempt.account);
    if (--attempt.source.attempts == 0) sources.remove(source, attempt.source);
  }

  private static long waitTime(LinkedHashMap<String, Window> windows, String key, int limit, long now) {
    Window window = windows.get(key);
    if (window != null) return window.attempts >= limit ? window.expiresAt - now : 0;
    if (windows.size() >= MAX_KEYS) return windows.values().iterator().next().expiresAt - now;
    return 0;
  }

  private static void removeExpired(LinkedHashMap<String, Window> windows, long now) {
    var iterator = windows.values().iterator();
    while (iterator.hasNext() && iterator.next().expiresAt - now <= 0) iterator.remove();
  }

  private static final class Window {
    private final long expiresAt;
    private int attempts;

    private Window(long expiresAt) {
      this.expiresAt = expiresAt;
    }
  }

  private record Attempt(Window account, Window source) {}

  public static final class Limited extends RuntimeException {
    private final long retryAfterSeconds;

    private Limited(long retryAfterSeconds) {
      this.retryAfterSeconds = retryAfterSeconds;
    }

    public long retryAfterSeconds() {
      return retryAfterSeconds;
    }
  }
}
