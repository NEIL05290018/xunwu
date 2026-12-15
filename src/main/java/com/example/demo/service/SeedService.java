package com.example.demo.service;

import com.example.demo.mapper.SchemaMapper;
import com.example.demo.model.*;
import com.example.demo.repository.MarketRepository;
import com.example.demo.security.Passwords;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SeedService {
  private final MarketRepository db;
  private final SchemaMapper schema;
  private final ObjectMapper json;
  private final OrderWorkflow workflow;
  private final boolean demo;
  private final String adminPassword, userPassword;

  public SeedService(
      MarketRepository db,
      SchemaMapper schema,
      ObjectMapper json,
      OrderWorkflow workflow,
      @Value("${xunwu.seed-demo:false}") boolean demo,
      @Value("${xunwu.admin-password:}") String adminPassword,
      @Value("${xunwu.demo-password:}") String userPassword) {
    this.db = db;
    this.schema = schema;
    this.json = json;
    this.workflow = workflow;
    this.demo = demo;
    this.adminPassword = adminPassword;
    this.userPassword = userPassword;
  }

  @Transactional(rollbackFor = Exception.class)
  public void initialize() throws Exception {
    if (schema.conversationVersion() != 2)
      throw new IllegalStateException(
          "检测到旧数据库结构，请先备份并执行 database/migrate-v3-to-v4.sql，或新建空数据库。不会自动清空旧数据。");
    boolean firstStart = schema.adminCount() == 0;
    if (!demo && !firstStart) return;
    MarketState seed = new MarketState();
    if (demo) {
      try (var input = new ClassPathResource("demo-seed.json").getInputStream()) {
        seed = json.readValue(input, MarketState.class);
      }
    }
    if (firstStart) initializeBase(seed);
    if (demo) expandCatalog(seed);
  }

  private void initializeBase(MarketState seed) {
    if (schema.userCount() > 0) throw new IllegalStateException("数据库有用户却没有管理员，拒绝覆盖，请检查初始化状态。");
    Passwords.validate(adminPassword);
    if (demo) Passwords.validate(userPassword);
    if (!demo) {
      Admin admin = new Admin();
      admin.admin_id = 1;
      admin.login_name = "admin01";
      seed.admins.add(admin);
    }
    for (Admin admin : seed.admins) admin.password_hash = Passwords.hash(adminPassword);
    for (User user : seed.users) user.password_hash = Passwords.hash(userPassword);
    for (Admin value : seed.admins) db.admin().insert(value);
    for (User value : seed.users) db.user().insert(value);
    for (Address value : seed.addresses) db.address().insert(value);
    for (Product value : seed.products) db.product().insert(value);
    for (ProductImage value : seed.product_images) db.productImage().insert(value);
    for (TradeOrder value : seed.orders) {
      Product product = db.product().findById(value.product_id);
      value.snapshot_description = product.description;
      List<String> images = db.productImage().findUrlsByProduct(value.product_id);
      value.snapshot_image = images.isEmpty() ? "/assets/placeholder.svg" : images.get(0);
      if ("待付款".equals(value.order_status)) value.payment_deadline = workflow.deadline();
      db.tradeOrder().insert(value);
      workflow.record(value,"SYSTEM",null,"DEMO_IMPORT",null,"课程演示历史订单，按初次导入时的商品资料保存快照；付款期限从本次导入起计算");
    }
    for (Conversation value : seed.conversations) db.conversation().insert(value);
    for (Message value : seed.messages) db.message().insert(value);
    for (Refund value : seed.refunds) db.refund().insert(value);
    for (Review value : seed.reviews) db.review().insert(value);
    for (Report value : seed.reports) db.report().insert(value);
    for (Favorite value : seed.favorites) db.favorite().insert(value);
  }

  private void expandCatalog(MarketState base) throws Exception {
    for (User fixture : base.users) {
      User seller = db.user().findById(fixture.user_id);
      if (seller == null || !Objects.equals(seller.phone, fixture.phone)) return;
    }
    // 同一数据库只导入一次。记录与商品写入共用事务，初始化中断后可重试。
    importBatch(base,"catalog-2026-12","demo-catalog.json");
    importBatch(base,"market-2026-12-v2","market-catalog.json");
  }

  private void importBatch(MarketState base,String key,String resource) throws Exception {
    if (schema.registerDemoSeed(key) == 0) return;
    DemoCatalog catalog;
    try (var input = new ClassPathResource(resource).getInputStream()) {
      catalog = json.readValue(input, DemoCatalog.class);
    }
    for (DemoEnhancement update : catalog.updates()) {
      Product original = base.products.stream()
          .filter(product -> product.product_id == update.id()).findFirst().orElseThrow();
      Product current = db.product().lockById(update.id());
      if (current == null || !Objects.equals(current.seller_id, original.seller_id)
          || !Objects.equals(current.title, original.title)
          || !Objects.equals(current.category, original.category)
          || !Objects.equals(current.description, original.description)) continue;
      current.category = update.category();
      current.description = update.description();
      db.product().update(current);
      List<String> originalPhotos = base.product_images.stream()
          .filter(image -> image.product_id == update.id()).map(image -> image.image_url).toList();
      if (originalPhotos.equals(db.productImage().findUrlsByProduct(update.id())))
        addPhotos(update.id(), update.photos());
    }
    for (DemoListing listing : catalog.items()) {
      Product product = Product.builder()
          .seller_id(listing.seller()).title(listing.title()).description(listing.description())
          .price_cents(listing.price()).category(listing.category())
          .support_express(listing.pickupOnly() ? 0 : 1).support_pickup(1)
          .product_status("在售").audit_status("通过").audit_note("课程演示商品").build();
      db.product().insert(product);
      addPhotos(product.product_id, listing.photos());
      if(listing.asset()!=null){
        ProductImage cover=new ProductImage();
        cover.product_id=product.product_id;
        cover.image_url="/assets/"+listing.asset()+".svg";
        if(!new ClassPathResource("static"+cover.image_url).exists())
          throw new IllegalStateException("商品封面不存在："+cover.image_url);
        db.productImage().insert(cover);
      }
    }
  }

  private void addPhotos(int productId, List<Integer> photos) {
    for (int photo : photos) {
      ProductImage image = new ProductImage();
      image.product_id = productId;
      image.image_url = "/assets/photos/catalog/pexels-" + photo + ".jpg";
      db.productImage().insert(image);
    }
  }

  private record DemoCatalog(List<DemoListing> items, List<DemoEnhancement> updates) {}
  private record DemoListing(
      int seller, String title, String category, int price, boolean pickupOnly,
      String description, List<Integer> photos,String asset) {}
  private record DemoEnhancement(int id, String category, String description, List<Integer> photos) {}
}
