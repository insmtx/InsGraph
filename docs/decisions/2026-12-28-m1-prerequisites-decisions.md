# ADR-2026-12-28：M1 启动前置决策（契约发布、存量迁移、认证适配、旧阶段 4 归属）

- 状态：现行，已定案（M1 启动前置设计交付物）
- 日期：2026-12-28
- 作用：关闭 M1 正式开发前的四项待决事项；作为唯一决策出处，细节实现分别由 M1 实施设计、迁移映射文档与对应 P0 设计承接。
- 依据：`docs/decisions/2026-12-27-v1.0-baseline.md`、`docs/decisions/2026-12-27-product-relationship.md`、`docs/design/V1.0_CoreKG集成契约.md`、`docs/design/V1.0_集成数据契约.md`、`docs/design/V1.0_领域模型规范.md`、`docs/design/V1.0_图存储架构.md`、corekg `docs/decisions/2026-12-28-insgraph-independent-repo-submodule.md`
- 基线：CoreKG 旧图谱阶段 0–3 完成并冻结于 `292a18e44`；InsGraph M0 完成于 `332016c`。

## 1. 跨产品契约包发布/引用方式

**决策**：采用“**生产方版本化契约包 + 公开入口消费 + Schema/生成客户端**”原则，不做跨仓库 deep import、不通过 submodule 相对路径导入契约源码。

- InsGraph 仓库内的 `packages/contracts` 是 InsGraph 领域/API 契约的唯一源码；跨产品协议契约（对应 `V1.0_集成数据契约.md` 的 DTO/事件/错误信封/算法定义）独立成包（如 `@insgraph/integration-contracts`），与领域内部契约分开维护。
- 消费方式：契约以不可变 semver 版本发布（包注册表或受控产物仓库；本地组合开发也通过 workspace 链接/tarball 或锁定版本产物消费，不读对方源码路径），跨产品集成只允许导入包公开入口。破坏性变更提升 major 版本并保留旧版本兼容期；事件/消息携带 schema 版本。
- CoreKG 侧集成适配器与生成客户端只依赖发布的契约包版本；InsGraph 不依赖 CoreKG 业务契约包，不形成双向依赖。
- **M1 不阻塞**：M1 只使用 InsGraph 内部领域契约（可在仓库内包间引用）；跨产品契约包的发布流水线、版本仓库与客户端生成在 M3 集成落地前完成。M1 不得在 InsGraph 代码中引入 `@corekg/*` 或 CoreKG 契约源码。

**后果**：契约变更需显式版本管理与兼容审查；避免两仓库通过源码/submodule 路径耦合或私改契约。

## 2. 存量数据迁移与回滚策略

**决策**：保留 CoreKG 旧库作为**只读迁移来源**，在 InsGraph 独立数据库按新领域模型建立目标库，通过**显式迁移程序**转换、全量对账后冻结切换。**部分阻塞已解除**：M1-A 按新模型设计数据表，不按旧 schema 兼容目标设计。

- 明确不做：直接复制旧库为新库/改名旧表；在新模型长期保留旧表或兼容视图/触发器；为迁移把 `namespace_id`、CoreKG `users` 外键、多态 `evidence_links`、旧双轨状态等带入新领域模型；核对前删除旧数据。
- 迁移程序与旧库只读连接分离，不建跨库 JOIN/FDW/dblink/跨库事务；旧库在切换及验收宽限期内保持不变，M5 退役时才处置。
- 范围与逐表规则见 `docs/plans/2026-12-28-m1-legacy-graph-data-migration-mapping.md`；M1-C 验证见 `docs/plans/2026-12-28-m1-implementation-design.md`。
- 流程要点：预检阻断清单清零/审批 → 冻结旧图谱写流量（单写窗口，不做双写）→ 迁移（分批事务 + 断点续跑 + 幂等重跑）→ 对账与查询对比 → 切换流量 → 观察。
- 回滚：切换前失败直接回旧服务（旧库未改）；切换后出现严重问题则停止新写，从切换点备份恢复 InsGraph 或基于冻结旧快照重建目标库重跑迁移；不反向回写旧库。
- 身份策略：迁移对象保留旧 `public_id`，内部主键新建并记录在独立迁移账本 schema（非领域兼容表）；旧 CoreKG 用户被引用时只映射为 InsGraph 审计 principal，不复制认证材料；旧权限体系不自动成为新权限真源。
- 失败/重复执行：未完成批次回滚且不推进 checkpoint；已完成同一源快照重跑为只读校验 no-op；源快照变化或目标已有无关数据拒绝执行。

## 3. 认证适配器最小接口

**决策**：InsGraph 自管组织/Workspace/GraphScope 与授权；认证通过最小适配器接入“基础认证能力”，**不设计身份联邦、组织同步、授权委托或跨服务委托令牌**。

最小接口（端口放 `packages/modules/tenancy`，HTTP 边界由 `interfaces` 实现适配器）：

```ts
interface AuthenticationAdapter {
  // 校验请求凭证；失败返回 null（接口层转 401），适配器异常 fail-closed。
  authenticate(request: InboundRequest): Promise<AuthenticatedIdentity | null>;
}

interface AuthenticatedIdentity {
  provider: string;          // e.g. 'corekg' | 'local'
  externalSubject: string;   // 不可变外部主体标识，如 CoreKG user public_id
  displayName?: string;
  email?: string;
}

interface PrincipalDirectory {
  // 按 (provider, externalSubject) 解析本地 principal；未关联时按策略拒绝或由运维/策略显式预置，不隐式信任外部组织/角色声明。
  resolve(identity: AuthenticatedIdentity): Promise<Principal | null>;
}
```

- `Principal` 属于 InsGraph 自有组织；`principal_identities(provider, external_subject)` 建立外部身份与本地 principal 的映射。外部提供的组织/角色声明只作线索，授权始终按 InsGraph 本地 `graph_scope_members` / `object_acl_grants` 判定；KnowledgeSpace 不自动映射为 GraphScope 权限。
- 独立部署可使用本地认证/API Key 适配器实现同一接口；CoreKG 组合部署在 M3 由 CoreKG 集成适配器实现该接口（在 CoreKG 网关完成其现有认证后，以最小可信断言传递外部主体），不引入跨服务授权委托/重放防护框架。
- 迁移导入的历史 CoreKG 用户映射为 `provider='corekg'` 的审计 principal（无密码/凭证），在适配器绑定前不可登录。
- 外部主体无法解析且无显式自动预置策略时拒绝（403）；凭证缺失/无效/适配器异常一律拒绝（fail-closed）。M1-A 落表与端口；M1-B 完成本地 Scope ACL/ReadFilter 下推，移除旧 `@corekg/permission` 依赖；M3 才接 CoreKG 适配器。

## 4. 旧阶段 4 能力处置

**决策**：CoreKG 旧图谱阶段 4 **停止扩展并改道**，不再作为 CoreKG 开发目标；能力按领域归属拆分，不把 CoreKG 阶段 4 遗留实现作为 InsGraph 新实现模板。

| 旧阶段 4 / 相关能力 | 归属 | 处置与批次 |
| --- | --- | --- |
| GraphRAG（图谱增强生成） | InsGraph 提供图检索能力；RAG 编排归 Lework/上层 | InsGraph 只提供图谱语义检索/子图/证据能力与公开接口，**不做成内置完整 RAG 系统**；检索与证据能力随 M1-B 语义搜索/查询、M3 集成契约落地，编排不在 InsGraph |
| 图谱语义检索 | InsGraph | M1-B 迁移/重建搜索索引与检索端口（关键词 + 可插拔向量嵌入，派生索引可重建）；不迁移旧向量数据 |
| 自动发布/合并、高级批量治理 | InsGraph Governance | 归 InsGraph 治理域；自动发布默认关闭策略沿用现有冻结原则（候选≠正式知识），在 M2 抽取/治理与后续治理批次按 Candidate→Review→Publish 闭环落地，不放进 M1 语义核心 |
| 图谱探索与可视化 | InsGraph Phase 2 | 旧 corekg 前端图谱页/探索能力不带入 M1；渐进式探索、Graph Engine、视图/增量协议按 InsGraph Phase 2 规划；M4 做消费端切换，M5 清理 CoreKG 旧图谱前端/路由 |
| CoreKG 文档检索 | CoreKG | 继续由 CoreKG 负责文档、IR、Passage、全文/向量索引与内容检索；InsGraph 只通过 `GraphSourceBinding`/公开 API/事件消费固定版本文档与证据引用，不复制内容索引 |

- 旧阶段 4 未提交/进行中的工作不迁移、不合入 InsGraph；旧 corekg 分支状态保留在 CoreKG 历史基线 `292a18e44` 之后另行归档，不阻塞 M1。
- M1 边界保持：M1-A/B/C 只做语义核心存储、能力迁移与存量验证；extraction、curation、前端、MCP 分别在 M2/M4 批次处理。

## 5. 决策后果与阻塞关系

| 事项 | 对 M1 的阻塞 | 本决策后 |
| --- | --- | --- |
| 契约包发布方式 | M1 不阻塞 | 原则已定；M3 前完成跨产品包发布 |
| 存量迁移与回滚 | 原“M1 数据模型设计前部分阻塞” | 已解除；M1-A 按新模型设计，M1-C 按映射与回滚方案实现 |
| 认证适配器 | M1 核心领域不阻塞 | 最小接口与本地 ACL 方向已定；M1-B 实现自管权限，M3 接 CoreKG 适配器 |
| 旧阶段 4 归属 | M1/M2 范围规划阻塞 | 已解除；GraphRAG/治理/探索/文档检索边界明确 |

## 6. 后续

1. 依据 `docs/plans/2026-12-28-m1-implementation-design.md` 启动 M1-A。
2. M1-A 完成后按 §3 推进 M1-B，再按 §4 推进 M1-C。
3. 实施中发现与本决策冲突或需调整冻结设计边界的，先补 ADR/设计文档，再改代码。
