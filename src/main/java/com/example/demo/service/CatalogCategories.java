package com.example.demo.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
public class CatalogCategories {
  private final Set<String> paths;

  public CatalogCategories(ObjectMapper mapper) throws IOException {
    List<Group> groups;
    try (var input = new ClassPathResource("static/data/categories.json").getInputStream()) {
      groups = mapper.readValue(input, new TypeReference<List<Group>>() {});
    }
    var values = new HashSet<String>();
    for (Group group : groups) {
      values.add(group.name());
      for (String item : group.items()) values.add(group.name() + "/" + item);
    }
    paths = Set.copyOf(values);
  }

  public boolean includes(String category) {
    return category != null && paths.contains(category);
  }

  private record Group(String name, String icon, List<String> items) {}
}
