package com.example.demo.controller;

import com.example.demo.dto.MarketResponses.ErrorResponse;
import com.example.demo.service.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {
  private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);
  @ExceptionHandler(BusinessException.class)
  public ResponseEntity<ErrorResponse> business(BusinessException error) {
    int code =
        switch (error.kind) {
          case INVALID -> 400;
          case NOT_FOUND -> 404;
          case FORBIDDEN -> 403;
          case CONFLICT -> 409;
        };
    return ResponseEntity.status(code)
        .body(new ErrorResponse(error.kind.name(), error.getMessage()));
  }

  @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
  public ResponseEntity<ErrorResponse> integrity(Exception error) {
    return ResponseEntity.status(409).body(new ErrorResponse("CONFLICT", "操作与已有数据冲突，请刷新后重试"));
  }

  /** 保留 Spring 提供的 Allow 等协议响应头，统一参数绑定和路由错误的响应体。 */
  @Override
  protected ResponseEntity<Object> handleExceptionInternal(
      Exception error, Object body, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
    String code;
    String message;
    if (error instanceof HttpMessageNotReadableException) {
      code = "INVALID_JSON";
      message = "请求 JSON 类型或格式有误";
    } else {
      code = switch (status.value()) {
        case 400 -> "INVALID";
        case 404 -> "NOT_FOUND";
        case 405 -> "METHOD_NOT_ALLOWED";
        case 406 -> "NOT_ACCEPTABLE";
        case 415 -> "UNSUPPORTED_MEDIA_TYPE";
        default -> status.is5xxServerError() ? "INTERNAL_ERROR" : "REQUEST_ERROR";
      };
      message = switch (status.value()) {
        case 400 -> "请求参数缺失、类型或格式有误";
        case 404 -> "请求的资源不存在";
        case 405 -> "此资源不支持该 HTTP 方法";
        case 406 -> "不支持请求指定的响应格式";
        case 415 -> "请使用 application/json 提交请求体";
        default -> "请求处理失败，请稍后重试";
      };
    }
    return super.handleExceptionInternal(
        error, new ErrorResponse(code, message), headers, status, request);
  }

  @ExceptionHandler(Exception.class)
  public ResponseEntity<ErrorResponse> unexpected(Exception error) {
    log.error("API request failed", error);
    return ResponseEntity.internalServerError()
        .body(new ErrorResponse("INTERNAL_ERROR", "服务暂时不可用，请稍后重试"));
  }
}
