# 循物二手交易平台

循物是个人闲置交易课程项目，包含商品发布审核、分类搜索、收藏聊天、订单交付、退款评价与举报。后端为 JDK 17、Spring Boot 3.5.16、MyBatis 3.0.4、Spring Security 与 MySQL；前端为原生 HTML/CSS/JavaScript。

**[进入项目资料库](docs/README.md)**，或双击 `docs/index.html` 使用离线全文检索。历史资料库对应 4.2。当前 4.3 的操作、表结构和测试以[现场手册](docs/4.3现场演示.md)为准。Windows 课堂演示双击 demo.cmd，Navicat 查询在 database/navicat.sql。4.2 升级请先备份，新增两表见 database/migrate-v4.2-to-v4.3.sql。

## 运行

配置 IDEA 的 Project SDK 和 Gradle JVM 为 JDK 17，准备 MySQL 8.0.16 及以上，先按 `database/create-database.sql` 建库和授权，复制 `.env.example` 为 `.env` 并填写本机配置。运行 DemoApplication，或在 JDK 17 环境执行 `powershell -ExecutionPolicy Bypass -File .\start.ps1`，访问 http://localhost:8080。

自动初始化与手工 SQL 两种方案、已有数据库升级、账号密码和排错见[部署运行](docs/部署运行.md)。付款、物流和退款到账为状态模拟。

## 当前资料

- [项目总览](docs/项目总览.md)与[业务流程](docs/业务流程与模型.md)
- [架构与代码](docs/架构与代码导览.md)、[数据库](docs/数据库设计.md)、[字段字典](docs/字段字典.md)
- [接口设计](docs/接口设计.md)、[界面与交互](docs/界面与交互.md)
- [完成情况与验证](docs/完成情况与验证.md)、[课程与答辩](docs/课程与答辩.md)
- [版本裁决与维护](docs/资料维护与版本裁决.md)

数据库当前是 13张业务表加1张 demo_seed_history 技术表；分类为 8 个一级和 38 个细分类；全新自动演示库包含 33 件商品。源码与本轮构建包一致，包哈希见[构建清单](release/构建清单.json)。

## 验证与修改

2026-12-15 版本 4.3 在独立 MySQL 实测通过 65 项后端、5 项图片、23 项核心浏览器检查和 6 项议价及争议专项检查。docs 中 12 月 9 日截图为历史资料。新增 scripts/offer-browser-acceptance.mjs 和 dispute-browser-acceptance.mjs 分别需要在独立测试实例将交付或快递签收配置为 6 秒，扫描间隔 1000 毫秒。测试复现需独立 `_test` 数据库，设置 TEST_DB_URL、TEST_DB_USER、TEST_DB_PASSWORD，再运行 `gradlew.bat test bootJar`。

修改源码后重新构建 bootJar，并将 build/libs 中的新包同步至 release；两处包不会因源码修改自动更新。`.env`、业务数据库、日志和旧资料备份不进入仓库。资料清理已保存在本机，未自动提交或推送。

已有v4.0/v4.1库先停应用并备份，执行v4.2迁移；不要直接重建业务库。核心演示见课程与答辩，当前源码、运行包和证据配套。
