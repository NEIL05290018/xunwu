# REST API

完整参数、响应字段、失败场景、状态机和事务约束见 [接口设计](接口设计.md)。本轮课程核对和取舍见 [课程与接口核对](课程与接口核对.md)。

JSON 编码 UTF-8，金额单位分。先 GET `/api/auth/session`，浏览器获得 Cookie 和 csrf；所有 POST/PUT/DELETE 带 `X-CSRF-Token`。登录后会轮换会话和 token。客户端不提供 userId/adminId；旧演示头无效。

| 方法 | 路径 | 身份/作用 |
|---|---|---|
| GET | /api/auth/session | 获取会话信息与 csrf；未登录 role 为 null |
| POST | /api/auth/register | nickname、phone、password；注册后自动登录 |
| POST | /api/auth/login | account、password、role（USER/ADMIN），连续失败会触发限流 |
| POST | /api/auth/logout | 退出，204 |
| GET | /api/market | 普通用户市场数据，按当前用户过滤隐私 |
| GET | /api/products | 普通用户；category、q、scope=market/all/mine |
| GET | /api/products/{id} | 商品详情，未公开草稿仅本人可见 |
| POST / PUT | /api/products、/api/products/{id} | 发布/编辑后待审核 |
| DELETE | /api/products/{id} | 删除自己的无历史商品 |
| PUT / DELETE | /api/products/{id}/favorite | 收藏/取消收藏 |
| POST / PUT | /api/addresses、/api/addresses/{id} | 本人地址维护 |
| GET / POST | /api/orders | 相关订单列表/下单 |
| GET | /api/orders/{id} | 仅对应买家或卖家可读取完整订单详情 |
| POST | /api/orders/{id}/actions/{action} | pay/cancel/ship/receive，按买卖双方校验 |
| POST | /api/orders/{id}/refunds | 买家申请整单退款 |
| PUT | /api/refunds/{id} | 卖家同意/拒绝退款 |
| POST | /api/orders/{id}/reviews | 完成后双方各一次文字评价 |
| POST | /api/conversations | peer_id，查找或建立会话 |
| POST | /api/conversations/{id}/messages | 会话成员发送 content |
| POST | /api/products/{id}/reports | 举报 content |
| GET | /api/admin/dashboard | 管理员；待审商品和图片、举报、退款摘要 |
| PUT | /api/admin/products/{id}/audit | 管理员；agree、note |
| PUT | /api/admin/reports/{id} | 管理员；agree、note |

查询和更新成功返回 200，新建成功返回 201，成功且无响应体时返回 204。参数错误返回 400，未登录或登录失败返回 401，角色或 CSRF 不符返回 403，资源不存在返回 404，状态或数据库约束冲突返回 409。登录限流返回 429，等待响应头 `Retry-After` 指定的秒数后再试。

API 错误使用 `{ "code": "...", "message": "..." }`，包括商品不存在、参数绑定失败、405 和 415。204 无响应体，不要直接调用 `response.json()`。商品与订单创建成功的201响应包含指向详情的 Location。普通商品详情与 JOIN 详情对他人未公开商品均返回404。

请求字段完整定义：`dto/MarketRequests.java` 及 `AuthController` 中的 record。响应定义：`dto/MarketResponses.java`。可直接执行的例子见 `requests/`。

## v4.1 新增

- `GET /api/products` 增加可选整数 `minPrice` / `maxPrice`（分，闭区间，0—100000000）。保留 q/category/scope。
- `POST /api/products/batch-delete`：`{"ids":[118,119]}`，最多100项，返回 `{"deleted":2}`；去重，整批事务。空/非法输入400，无权限403，不存在404，有交易/举报历史409。
- `GET /api/queries/products/{id}`：商品与公开卖家昵称，未公开且非本人返回404。
- `GET /api/queries/favorites`：当前用户收藏及商品、卖家昵称、收藏时间。
- `GET /api/queries/purchases`：当前用户购买记录及卖家昵称，名称使用订单快照。

新接口均需普通用户登录，写入需 X-CSRF-Token。身份以服务器会话为准，不接受 uid 参数切换用户。详见 `课堂练习-MyBatis进阶.md`。

## 2026-11-25 复核修正

- 所有 JOIN 查询会检查账号存在且未停用。
- 订单列表在 SQL 中按本人作为买家或卖家筛选；不再为查订单读取十二张表。
- 重复 PUT 收藏保留首次收藏时间；DELETE 可取消重新待审商品的收藏，重复取消仍204。
- 登录 role 省略时默认 USER；明确传入时只能为 USER/ADMIN，其他值400。
- 测试在 Spring 连接数据库前验证 TEST_DB_URL 的库名以 `_test` 结尾，并在重置夹具前再次检查实际库名。
