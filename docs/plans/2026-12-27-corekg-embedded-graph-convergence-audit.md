# CoreKG 内嵌图谱能力向 InsGraph 收敛审计

- 日期：2026-12-27
- 性质：只读审计；本文不迁移代码、不创建工程骨架
- 审计对象：`/root/go/src/corekg` 当前工作树（包含未提交的 55 项图谱治理改动）
- 基线：`docs/decisions/2026-12-27-v1.0-baseline.md`、`docs/decisions/2026-12-27-product-relationship.md`、`docs/product/InsGraph产品架构与核心能力蓝图.md`、`docs/design/V1.0_CoreKG集成契约.md`、`docs/design/V1.0_集成数据契约.md`

## 1. 结论

CoreKG 当前内嵌了一套完整图谱产品，而非零散辅助代码：

- `packages/modules/semantic`：图谱容器、Entity/Relation/Fact/Event、Ontology、Resolution、实体操作与修订、图查询、导入、识别、图谱搜索向量；
- `packages/modules/extraction`：图谱语义抽取、候选生成/编辑/发布、候选证据与抽取重试；
- `packages/modules/curation`：审核、发布、发布记录与恢复；
- `packages/modules/evidence`：通用证据存储/定位 + 图谱目标 `evidence_links`；
- `backend/insgraph`、`backend/corekg`、`backend/workers/ts`：服务装配、图谱 chat 读取器、图谱任务与消费者；
- `backend/cli/insgraph`、前端图谱页面/API client、contracts/SDK/MCP、权限与插件门控、部署配置及旧图谱文档；
- 31 张图谱专属表与 2 张证据表。

按现行 ADR 与 V1.0 边界：

1. **产品组合层**采用 CoreKG 平台 + InsGraph 可选独立子产品；InsGraph 不是 CoreKG 的内部领域模块、插件或普通 Sub Model。
2. **领域层**：Entity、Relation、Fact、Event、Ontology、Resolution、治理、发现、分析、探索全部归 InsGraph；CoreKG 只保留文档、IR、Passage、检索与来源证据内容。
3. **工程与运行层**：两产品独立服务、数据库、迁移、Worker 与生命周期；组合部署只做编排与体验整合。
4. **集成层**：双向可选但非对称。CoreKG 侧通过 Integration Adapter 调用 InsGraph 公开能力；InsGraph 侧通过可选 Source Adapter 接入 CoreKG 内容；不共享领域模型、数据库表、业务服务或内部模块。

CoreKG 内嵌图谱实现应视为**迁移存量**；在收敛前冻结 CoreKG 图谱领域扩展。

## 2. 资产清单与处置

| 资产 | 现状（实际职责） | 目标归属 | 处置决定 |
| --- | --- | --- | --- |
| `packages/modules/semantic` | 96 个源文件、51 个测试；图谱 CRUD/查询/本体/消歧/治理语义/修订/实体操作/导入/索引 | InsGraph | 整体迁移并重构为 InsGraph 领域；不复用 Namespace 绑定模型、旧表结构与跨库依赖 |
| `packages/modules/extraction` | 18 个源文件、10 个测试；`graph.extract`、`passage.created` 消费者、LLM 本体约束抽取、候选治理；无独立通用抽取实现 | InsGraph | 整包迁移为 InsGraph 图谱语义抽取；CoreKG 保留解析/IR/Passage/检索；抽取输入只经公开固定版本 API/事件 |
| `packages/modules/curation` | 9 个源文件、4 个测试；审核、批准/拒绝、发布、发布记录与恢复 | InsGraph | 整体迁移，与 InsGraph Candidate → Review → Published/Rejected/Archived 治理合并 |
| `packages/modules/evidence` | 9 个源文件、2 个测试；`evidences` 保存定位与原文 `content`；`evidence_links` 关联 `entity/relation/fact/event/passage`；Passage writer/lookup、公开与内部证据路由 | 拆分：通用来源证据归 CoreKG；语义证据引用归 InsGraph | CoreKG 保留文档/Passage 来源定位与原文读取；语义链接迁入 InsGraph；InsGraph 只存 `EvidenceReference` 与支持关系，不导入原文 |
| `backend/insgraph` | 组合网关/租户/权限/semantic/extraction/curation，共享 CoreKG 数据库、认证与模型配置 | InsGraph | 保留服务入口，重写装配为 InsGraph 独立产品；独立配置/数据库/迁移/认证适配/Worker |
| `backend/corekg` 与 chat | 注册证据模块、`semanticGraphManifest`、`createGraphChatReader`、`createGraphReadContextAuthority`；chat graph 模式直连数据库 | CoreKG 保留内容与通用问答；图谱能力归 InsGraph | 删除图谱直连 reader；如保留 graph chat 入口，只能通过 InsGraph 公开 Capability API 的薄端口 |
| `backend/workers/ts` | 注册 `graph.extract`、`graph.resolve`、`graph.index.entity` 与图谱消费者 | InsGraph | 移出图谱 handler、任务注册与消费者到 InsGraph 服务组 |
| `backend/cli/insgraph` | 查询 InsGraph API，但仍依赖 `@corekg/sdk` 与 `COREKG_BASE_URL` 回退 | InsGraph | 迁为 InsGraph 独立 CLI/SDK 依赖 |
| 前端 V3 图谱页面 | `frontend/web/src/v3/pages/graph` 18 个文件与 `api/v3/domains/{graph,ontology,resolution}.ts` | InsGraph | 迁移并改为 InsGraph API client；从 CoreKG 路由/导航/功能开关移除 |
| 前端旧图谱代码 | `pages/graph`、`api/graph`、Forest 图谱组件、旧重定向 | 旧实现 | 优先清理；仍有入口的功能改调 InsGraph API，不带入旧 Forest 模型 |
| 权限与插件 | `packages/modules/permission` 的 `GraphReadContextAuthority`、Namespace reviewer、read filter；`ResourceType` 的 entity/relation/fact；`semantic.graph` 插件门控 | InsGraph 图谱权限；CoreKG 通用身份/空间权限 | 迁出/替换图谱权限与门控；InsGraph 自管 `Organization → Workspace → GraphScope`；CoreKG 不传“已授权结论” |
| contracts/SDK/MCP | 图谱/本体/抽取/候选/治理/证据 DTO、图谱事件、SDK graph/entity/fact/evidence、MCP `query_graph`/`query_facts`/`get_evidence` | InsGraph 领域契约；跨产品仅保留集成契约 | 拆分契约与导出；MCP 图谱工具如保留，仅作 InsGraph API 薄代理 |
| 部署 | `corekg`、`insgraph`、`worker` 共享 `corekg_v3`；nginx 仅代理部分图谱前缀 | 两独立服务组 | 拆分数据库、迁移、Worker 与组合部署编排；兼容期只允许只读代理/重定向 |
| 文档 | CoreKG V3_3 图谱文档及旧 spec 将图谱作为 Namespace 内嵌能力 | 旧设计文档 | 评审后标记 superseded；V1.0 InsGraph 文档为唯一基线 |
| 测试 | 图谱模块/worker/装配/集成测试 | 随能力迁移 | 语义/抽取/治理测试迁入 InsGraph；CoreKG 保留通用内容/证据测试与集成契约测试 |

### 2.1 路由面

- `semantic`：`/v3/graphs` 及 `/graphs/:id/*`（nodes/edges/relations/query/tags/template/import/ontology/conflicts/resolutions）、`/v3/entities`（aliases/merge/split）、`/v3/relations`、`/v3/facts`（conflicts/deprecate/revisions）、`/v3/events`（deprecate/revisions）、`/v3/ontologies`（classes/relations/rules/drafts/impact/publish/validate）、`/v3/entity-operations`（revert）、`/v3/resolutions/candidates`（merge/reject）、`/v3/recognitions`。
- `extraction`：`/v3/extractions/:id`（candidates/retry）、`/v3/graphs/:id/extractions` 与 `source-candidates`、`/v3/candidates/:id`。
- `curation`：`/v3/graphs/:id/{publish,publish-records,reviews,deprecate}`、`/v3/publish-records/:id`（restore）、`/v3/reviews/:id/{approve,reject}`。
- `evidence`：公开 `/v3/evidences/:public_id`；内部 `/internal/v3/evidences`（写入/查询/失效）。

### 2.2 异步任务

- `graph.extract`（`passage.created` 消费者触发）
- `graph.resolve`（图谱语义事件触发消歧）
- `graph.index.entity`（实体图谱索引/合并等触发）
- 以上 handler 与消费者注册在 CoreKG worker 中，目标全部迁出到 InsGraph。

## 3. 数据库表拆分

### 3.1 图谱专属表（31 张）全部迁出 CoreKG

| 分类 | 表 |
| --- | --- |
| 图谱容器 | `knowledge_graphs` |
| 本体 | `ontologies`、`ontology_classes`、`ontology_properties`、`ontology_relations`、`ontology_rules`、`ontology_families`、`ontology_effective_versions`、`ontology_effective_version_members`、`graph_ontology_binding_events` |
| 语义对象 | `entities`、`entity_aliases`、`relations`、`facts`、`fact_values`、`events` |
| 消歧/操作/修订/索引 | `resolution_candidates`、`entity_merges`、`entity_splits`、`entity_operations`、`entity_operation_changes`、`fact_revisions`、`event_revisions`、`graph_search_vectors` |
| 抽取 | `extraction_runs`、`extraction_run_blocks`、`candidates`、`candidate_edits`、`candidate_publications` |
| 治理 | `review_tasks`、`publish_records` |

相关迁移集中在 `v3.1_0001`–`0005`、`v3.6_0002`–`0011` 及后续 namespace 约束迁移；目标全部落入 InsGraph 独立数据库与迁移历史。

### 3.2 证据表（2 张）必须拆分

| 表 | 处置 |
| --- | --- |
| `evidences` | 保留在 CoreKG 作为通用来源证据/原文定位存储；不得把 `content` 复制到 InsGraph |
| `evidence_links` | `passage` 等通用链接保留 CoreKG；`entity/relation/fact/event` 支持关系迁入 InsGraph，指向 InsGraph `EvidenceReference` 与语义对象 |

### 3.3 跨库依赖

当前图谱表依赖 `users`、`organizations`、`namespaces`、`namespace_plugins`、`model_profiles`、`documents`、`document_versions`、`passages`、`jobs`、`outbox_events`、`evidences`、`evidence_links` 等 CoreKG 表。迁移后：

- 不创建跨库外键/视图/事务；
- InsGraph 用外部 ID 保存内容来源引用，通过 `GraphSourceBinding` 与公开 API/事件读取固定版本；
- InsGraph 使用自己的任务表、Outbox、消费水位、迁移与索引；
- 抽取配置/本体/Prompt 版本由 InsGraph 管理，模型调用经公开模型网关接口，不读 CoreKG 内部表；
- 消除 `semantic` 对 `evidences`/`evidence_links` 的原生 SQL 直接访问。

## 4. 依赖调整

| 当前耦合 | 目标调整 |
| --- | --- |
| `semantic` 依赖 `@corekg/permission`、`shared`、框架 DB/Outbox/Job 与 CoreKG 表 | InsGraph 自有领域/权限/仓储/任务；仅共享中立技术基础与跨产品契约 |
| `extraction` 直接消费 Passage/Document 数据与 Namespace 插件/模型配置 | 改为 CoreKG 固定版本公开 API + 事件 + `ExtractionSourceSnapshot`；InsGraph 自管抽取配置 |
| `curation` 与 semantic/extraction 同库事务 | InsGraph 内同事务边界；跨产品 Outbox + 幂等消费者 |
| `evidence` 混合 CoreKG 通用证据与图谱目标链接 | 拆表/拆接口；InsGraph 只存引用，原文通过来源系统授权读取 |
| CoreKG chat 直连 `createGraphChatReader` | 改为 InsGraph Capability API 薄适配器 |
| 权限模块包含图谱授权与 reviewer 角色 | InsGraph 实现 GraphScope 权限、治理角色与查询下推；认证走适配器，不预先设计身份联邦/授权委托 |
| 共享数据库与 Worker | 独立数据库、迁移、服务与 Worker；组合部署仅编排 |
| 共享 contracts 混有图谱 DTO/事件 | 拆出 InsGraph 领域契约/SDK；跨产品只保留 Integration Contracts |

## 5. 收敛顺序与退役条件

### 5.1 前置顺序

1. 产品关系 ADR、基线与文档同步（本阶段）；
2. 工程归属审计与迁移清单（识别旧 CoreKG 图谱代码与存量数据）；
3. Integration Contracts 复核定稿；
4. CoreKG 最小 API Specification；
5. Event & Extraction Specification；
6. 端到端集成验证；
7. SDK 与正式实现；
8. 数据/API 切换与旧实现清理。

### 5.2 退役条件

- CoreKG 不再有图谱领域表、API、任务、消费者、权限分支、插件门控与前端页面；
- `backend/corekg` 不再直接读取图谱表；graph chat 如保留仅经 InsGraph 公开接口；
- CoreKG worker 不再注册图谱任务/消费者；
- CoreKG 与 InsGraph 使用独立数据库/迁移/凭据，无跨库外键或事务；
- InsGraph 只保存 `EvidenceReference`，原文读取经来源系统授权；
- 所有 UI/CLI/SDK/MCP/Agent 已切换到 InsGraph；
- 旧图谱 API 流量归零且兼容代理移除；
- 旧数据（如有）完成核对，无法定位的证据进入隔离治理；
- 权限隔离、版本固定、证据逐条授权与故障隔离验收通过；
- 旧 V3_3 文档标记 superseded，测试迁移完成。

## 6. 下一步

按 ADR 与更新后的蓝图/契约，进入**工程归属审计与迁移清单**：只识别旧 CoreKG 图谱代码、表、路由、任务、前端与数据迁移项，不开始代码迁移或创建空服务骨架。
