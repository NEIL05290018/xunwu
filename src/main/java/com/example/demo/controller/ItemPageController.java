package com.example.demo.controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class ItemPageController {
  @GetMapping("/item/{id:[0-9]+}")
  public String item() {
    return "forward:/index.html";
  }
}
