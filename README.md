<div align="center">

<img src="src/main/resources/static/assets/logo.svg" width="72" alt="循物标志">

# 循物 · Xunwu

**让闲置找到下一位主人。**

一个面向个人闲置交易的 Java Web 项目，支持在线议价、专拍价成交、快递与面交，以及退货争议处理。

![Java](https://img.shields.io/badge/Java-17-252525?style=flat-square)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.5.16-477D24?style=flat-square)
![MyBatis](https://img.shields.io/badge/MyBatis-3.0.4-B44337?style=flat-square)
![MySQL](https://img.shields.io/badge/MySQL-8.0.16%2B-286887?style=flat-square)
![Xunwu](https://img.shields.io/badge/循物-v4.3.0-FFE600?style=flat-square&labelColor=252525)

[交易流程](#交易流程) · [关键设计](#关键设计) · [本地运行](#本地运行) · [源码导览](#源码导览) · [测试](#测试)

</div>

![循物桌面首页，左侧为分类目录，右侧为主题专区，下方为可原地筛选的商品列表](docs/images/xunwu-home.jpg)

## 交易流程

一件标价 **¥123.45** 的商品，买家已经打开结算窗口，卖家这时在聊天里给出了 **¥89** 的专拍价。旧窗口提交时，循物会先拦截请求，显示最新价格。买家再次确认后，订单按 ¥89 成交。选择快递时，另加 ¥6 运费，合计 **¥95**。

这也是循物处理交易的基本原则。**买家最后确认的价格和地址，要与订单保存的内容一致。**

```mermaid
flowchart LR
    A[浏览商品] --> B[商品详情]
    B -->|立即购买| E[确认价格与交付方式]
    B -->|聊一聊| C[咨询与议价]
    C -->|接受出价或设置专拍价| E
    E --> F[待付款]
    F -->|超时或取消| G[释放商品占用]
    F -->|模拟付款| H[快递发货或当面交付]
    H --> I[确认收货]
    I --> J[双方评价]
    H --> K[申请售后]
    I -->|售后期内| K
    K -->|双方有争议| L[平台核对凭证]
    K -->|双方达成一致| M[仅退款或退货退款]
    L --> M
    L -->|退回不成立| N[恢复原交易]
    classDef key fill:#ffe600,stroke:#bb9d00,color:#181818
    class E,C,L key
```

| 角色 | 可以做什么 |
| --- | --- |
| 买家 | 在首页切换推荐分类，按条件搜索，收藏商品，联系卖家，出价、下单、确认收货和申请售后 |
| 卖家 | 发布和管理闲置，回复咨询，给指定买家设置专拍价，安排交付，核实退货 |
| 管理员 | 审核商品，处理举报，核查暂停履约的订单，调阅交易记录并裁决争议 |

> 本项目用于课程学习。订单、报价、消息和售后记录实际写入 MySQL。付款、物流和退款到账采用模拟流程，不涉及真实资金划转。

## 关键设计

| 交易中会遇到的问题 | 循物的处理方式 |
| --- | --- |
| 两个人同时购买同一件闲置 | 创建订单前锁定商品行，再由生成列 `active_product_id` 上的唯一索引限制有效订单数量。 |
| 卖家只想给某位买家优惠 | 服务端从会话确定买家，校验商品归属、报价状态与有效期。专拍价有效期为 24 小时，议价期间不锁库存。 |
| 结算时价格或地址发生变化 | 提交时重新核对报价和收货信息。发生冲突时要求买家重新确认，成交后保存商品、价格与地址快照。 |
| 反复申请、撤销售后拖延交易 | 暂停履约时保存剩余秒数，恢复时按剩余时间继续计时。 |
| 买家说已退回，卖家说没收到 | 平台可以要求补充凭证、确认退款或终审认定未退回。退回记录和裁决依据保留在售后记录与订单时间线中。 |

<details>
<summary><b>查看默认交易时限</b></summary>

| 阶段 | 默认时限 | 到期处理 |
| --- | ---: | --- |
| 待付款 | 15 分钟 | 自动取消订单，按商品销售资格释放占用 |
| 付款后待交付 | 48 小时 | 未按期交付时模拟全额退款，商品下架 |
| 快递待收货 | 7 天 | 无进行中售后且履约未暂停时自动完成 |
| 面交待确认 | 买家主动确认 | 卖家标记交付后，由买家验货并确认 |
| 完成后申请售后 | 7 天 | 超期停止受理新申请 |
| 售后待处理、待退回、待收退货 | 每阶段 72 小时 | 转平台核对，避免仅凭超时判定退款 |

计时规则见 [TradeRules.java](src/main/java/com/example/demo/service/TradeRules.java)，定时扫描见 [OrderExpiryJob.java](src/main/java/com/example/demo/service/OrderExpiryJob.java)。

</details>

## 本地运行

准备 **JDK 17** 和 **MySQL 8.0.16 或更高版本**。项目包含 Gradle Wrapper，前端由 Spring Boot 直接提供，无需单独启动前端服务。

### 1. 初始化 MySQL

首次安装时，使用有建库和授权权限的账号打开 [create-database.sql](database/create-database.sql)，在 SQL 编辑器中将示例密码换成本机密码后执行。应用启动时会自动建表。

> 已有数据库请先备份。4.1 升级需先执行 [4.1 → 4.2](database/migrate-v4.1-to-v4.2.sql)，再执行 [4.2 → 4.3](database/migrate-v4.2-to-v4.3.sql)。已有 4.3 库启动时会自动补建暂停计时表。

### 2. 配置环境变量

在项目根目录复制 [环境配置模板](.env.example)。已有 `.env` 时直接编辑原文件。

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```bash
# macOS / Linux
cp .env.example .env
```

| 配置项 | 填写说明 |
| --- | --- |
| `DB_URL`、`DB_USER`、`DB_PASSWORD` | 本机 MySQL 的连接地址、账号和实际密码 |
| `XUNWU_ADMIN_PASSWORD` | 初始管理员密码，8–72 个字符 |
| `XUNWU_SEED_DEMO` | 设为 `true` 加载示例数据，设为 `false` 从空市场开始 |
| `XUNWU_DEMO_PASSWORD` | 启用示例数据时设置，8–72 个字符 |
| `PORT` | 默认 `8080` |

请替换模板中的示例密码，勿将 `.env` 或含真实密码的 SQL 提交到仓库。

### 3. 从源码启动

```powershell
# Windows PowerShell
.\gradlew.bat bootRun
```

```bash
# macOS / Linux
sh ./gradlew bootRun
```

打开 **[localhost:8080](http://localhost:8080)**。也可以在 IntelliJ IDEA 中运行 [DemoApplication.java](src/main/java/com/example/demo/DemoApplication.java)，工作目录设为项目根目录。

**体验双人交易**时，用普通窗口和隐私窗口分别登录两个示例用户，选择其中一人发布的在售商品，即可同时观察双方的报价、消息与订单变化。

| 身份 | 初始账号 | 密码来源 |
| --- | --- | --- |
| 普通用户 | `19900000001` 至 `19900000005` | 首次初始化时的 `XUNWU_DEMO_PASSWORD` |
| 管理员 | `admin01` | 首次初始化时的 `XUNWU_ADMIN_PASSWORD` |

已有账号的密码不会随配置文件修改而重置。更多安装与排错说明见 [部署运行](docs/部署运行.md)。

## 源码导览

后端使用 Spring Boot、Spring Security 和 MyBatis。前端使用原生 HTML、CSS 与 JavaScript 模块。想了解下单时发生了什么，可以从 `TradeService.create()` 开始读。

| 想了解的内容 | 入口 |
| --- | --- |
| 商品发布、审核与上下架 | [CatalogService.java](src/main/java/com/example/demo/service/CatalogService.java) |
| 商品咨询、聊天与已读状态 | [CommunityService.java](src/main/java/com/example/demo/service/CommunityService.java) · [chat.js](src/main/resources/static/js/chat.js) |
| 议价、专拍价与计时规则 | [TradeRules.java](src/main/java/com/example/demo/service/TradeRules.java) |
| 下单、交付、退款与仲裁 | [TradeService.java](src/main/java/com/example/demo/service/TradeService.java) |
| 订单加锁、超时取消与操作记录 | [OrderWorkflow.java](src/main/java/com/example/demo/service/OrderWorkflow.java) |
| 表结构、约束与关联查询 | [schema.sql](database/schema.sql) · [MyBatis 映射](src/main/resources/mapper) · [Navicat 查询](database/navicat.sql) |
| 首页、结算与订单操作 | [app.js](src/main/resources/static/js/app.js) · [business-ui.js](src/main/resources/static/js/business-ui.js) |

## 测试

当前版本已在独立 MySQL 实例上通过 **71 项后端测试**和 **23 项核心浏览器检查**。另行验证了结算期间改价、地址变更、聊天与订单跳转、退货终审和快递自动确认。

> [!WARNING]
> 测试会重置数据。请单独创建名称以 `_test` 结尾的空库，并设置 `TEST_DB_URL`、`TEST_DB_USER`、`TEST_DB_PASSWORD`。测试账号只应拥有测试库权限。

```powershell
# Windows PowerShell · 运行后端测试并构建 JAR
.\gradlew.bat test bootJar
```

```bash
# macOS / Linux
sh ./gradlew test bootJar
```

测试报告生成在 `build/reports/tests/test/index.html`，新 JAR 位于 `build/libs/`。使用 `start.ps1` 或 `start.sh` 启动前，需要将新 JAR 同步到 `release/`。

浏览器检查需另行启动连接独立测试库的应用，并准备 Playwright 和 Chrome。可查看 [核心流程测试](scripts/core-browser-acceptance.mjs)、[议价测试](scripts/offer-browser-acceptance.mjs)和[退货争议测试](scripts/dispute-browser-acceptance.mjs)中的环境变量与计时要求。

---

[项目资料库](docs/README.md) · [数据库设计](docs/数据库设计.md) · [接口设计](docs/接口设计.md) · [架构与代码](docs/架构与代码导览.md)

部分历史文档基于 4.2 版本。当前交易规则、表结构与接口以仓库中的源码和 SQL 为准。

