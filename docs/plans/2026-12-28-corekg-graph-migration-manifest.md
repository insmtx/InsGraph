# CoreKG 图谱存量 → InsGraph 仓库迁移清单

- 日期：2026-12-28
- 性质：迁移规划；不移动代码
- 依据：`docs/decisions/2026-12-27-product-relationship.md`（2026-12-28 仓库形态修订）、`docs/plans/2026-12-27-corekg-embedded-graph-convergence-audit.md`、corekg `docs/decisions/2026-12-28-insgraph-independent-repo-submodule.md`
- 基线：corekg commit `292a18e44`（旧图谱阶段 0–3 已提交并冻结；阶段 4 暂停/改道，不再作为 CoreKG 开发目标）；InsGraph M0 commit `332016c`（独立 workspace、最小框架与独立 CI）。
- 状态表：

| 项 | 状态 | 基线 / 入口 |
| --- | --- | --- |
| V1.0 产品与架构文档 | 冻结 | `docs/decisions/2026-12-27-v1.0-baseline.md` |
| M0 独立仓库基线 | 完成 | InsGraph `332016c`；`docs/plans/2026-12-28-m0-independent-workspace-bootstrap.md` |
| M1 启动前置决策与实施设计 | 完成 | `docs/decisions/2026-12-28-m1-prerequisites-decisions.md`、`docs/plans/2026-12-28-m1-legacy-graph-data-migration-mapping.md`、`docs/plans/2026-12-28-m1-implementation-design.md` |
| M1-A 独立语义存储 | 未开始（可启动） | `docs/plans/2026-12-28-m1-implementation-design.md` §2 |
| M1-B 语义核心迁移 | 未开始（依赖 M1-A） | 同上 §3 |
| M1-C 存量数据迁移验证 | 未开始（依赖 M1-A/B） | 同上 §4 |
| M2 抽取与治理 | 未开始（依赖 M1） | §3 批次表 |
| M3 证据与集成 | 未开始 | §3 批次表 |
| M4 消费端切换 / M5 退役清理 | 未开始 | §3 批次表 |

## 1. 目标仓库布局（InsGraph 独立仓库）

```text
InsGraph/
├── AGENTS.md / Makefile / package.json / pnpm-workspace.yaml / turbo.json
├── backend/                 # insgraph API / workers / cli（独立装配与部署单元）
├── packages/                # framework（中立技术子集）/ contracts / modules / integrations / shared
├── database/                # InsGraph 独立数据库迁移与生成类型
├── frontend/                # InsGraph 前端（图谱探索/本体/审核等）
├── deployment/              # 独立与组合部署（combined 只编排）
└── docs/                    # 本仓库文档（现行基线与计划）
```

约束：InsGraph 独立 workspace/锁文件/CI；不依赖 `@corekg/*` 包，不读写 `corekg_v3` 数据库；需要与 CoreKG 共享的只有版本化跨产品契约与公开 API/事件。

## 2. 资产映射

| corekg 存量资产 | 规模（当前工作树） | InsGraph 目标位置 | 搬迁改造点 |
| --- | --- | --- | --- |
| `packages/modules/semantic` | ~512 文件（109 src + 测试） | `packages/modules/semantic` | 以 GraphScope 替代 `namespace_id`/`knowledge_graphs` 容器；权限改自管 `Organization → Workspace → GraphScope`；删除对 CoreKG 表/权限/框架包的直接依赖；保留 EOV/Entity/Relation/Fact/Event/操作日志/修订/查询/索引能力 |
| `packages/modules/extraction` | ~121 文件（18 src） | `packages/modules/extraction` | 输入改 `ExtractionSourceSnapshot` + CoreKG 固定版本公开 API/事件；抽取配置/本体/Prompt/模型调用自管；任务表/Outbox 迁入 InsGraph |
| `packages/modules/curation` | ~76 文件（9 src） | `packages/modules/curation` | 与 InsGraph Candidate → Review → Published/Rejected/Archived 治理合并；固化阶段 2 发布快照/恢复/历史/禁止自审语义 |
| `packages/modules/evidence` | ~53 文件（9 src） | 拆分：CoreKG 保留 `evidences` + Passage 通用链接；InsGraph 新增 `packages/modules/evidence`（M1-A 先落 `EvidenceReference` 与四张同 Scope 关联表，M3 接内容来源适配） | InsGraph 只存 `EvidenceReference` 与 entity/relation/fact/event 同 Scope 关联（四张带外键表），不存原文/Passage `content`；读原文经来源系统授权 |
| `backend/insgraph` | 33 文件 | `backend/insgraph` | 重写装配为独立产品：独立配置/数据库/迁移/认证适配/Worker/模型网关；不依赖 `backend/corekg` |
| `backend/workers/ts` 图谱任务 | `graph.extract`/`graph.resolve`/`graph.index*` 与消费者 | `backend/workers`（InsGraph） | 移出 CoreKG worker；InsGraph 自有 jobs/Outbox/ConsumerWatermark/重试与监控 |
| `backend/cli/insgraph` | 21 文件 | `backend/cli/insgraph` | 去掉 `@corekg/sdk`/`COREKG_BASE_URL` 回退，改用 InsGraph SDK/API |
| `packages/contracts/src/api/{graph,entity,entity-operations,event,fact,relation,ontology,ontology-binding,resolution,candidate,extraction,evidence}.ts`、`packages/contracts/sdk` 图谱部分、MCP 图谱工具 | 契约/SDK/MCP | `packages/contracts`（InsGraph 领域契约） | 图谱 DTO/事件/SDK/MCP 移入 InsGraph；跨产品仅保留 `GraphSourceBinding`、`EvidenceReference`、`ExtractionSourceSnapshot`、`IntegrationEvent` 等（与领域契约分开维护） |
| `packages/modules/permission` 图谱部分（`AuthorizedGraphReadContext`、图谱 ReadFilter、namespace reviewer/role） | 权限图谱分支 | `packages/modules/permission`（InsGraph） | InsGraph 实现 GraphScope ACL、审核角色、查询下推；CoreKG 保留通用身份/组织/空间权限，不共享授权上下文实现 |
| `packages/framework`、`integrations` 的中立能力 | 框架/适配 | InsGraph `packages/framework` / `integrations` | 只迁 InsGraph 需要的最小实现（DI/配置/日志/DB/事务/Outbox/Job/ID），不建立对 `@corekg/*` 的依赖 |
| 图谱迁移 `v3.1_0001`（semantic）、`v3.1_0003__create_graphs`、`v3.1_0004__create_extraction`、`v3.1_0005__create_curation`、`v3.6_0002`–`v3.6_0012` | 图谱表 + 阶段 0–3 迁移 | `database/migrations/`（InsGraph 独立库） | 按 InsGraph 领域模型重构（GraphScope、`graph_scope_versions`、双时态、四张证据关联表、EOV 等），不直接照搬 namespace 外键/表结构；保留 forward-only 规则 |
| 图谱 31 张专属表 + `evidence_links` 语义部分（清单见收敛审计 §3） | 表 | InsGraph 独立数据库 | 不建跨库外键/视图/事务；外部内容用外部 ID + `GraphSourceBinding` 引用；CoreKG 只保留通用证据表 |
| `frontend/web/src/v3/pages/graph`（26 文件）、`OntologyManagementPage.tsx`、`OntologyDetailPage.tsx`、`api/v3/domains/{graph,ontology,resolution}.ts`、`pages/graph` 旧代码 | 前端 | `frontend/`（InsGraph） | 改用 InsGraph API client；从 corekg 路由/导航/功能开关移除；旧 Forest 图谱模型不带入 |
| CoreKG chat 的 `createGraphChatReader`/`createGraphReadContextAuthority` | 后端直连 | InsGraph Capability API 薄适配器（如保留入口） | CoreKG 删除直连图谱表 reader，只经 InsGraph 公开接口 |
| corekg 旧图谱文档 `V3_3.0`–`V3_3.7`、`docs/plans/2026-12-04-v3-{graph-product,knowledge-graph}.md` | 文档 | 已标记 superseded；保留历史 | 新设计只写 InsGraph `docs/design/V1.0_*.md` |

## 3. 分批迁移顺序与验收

| 批次 | 内容 | 验收 |
| --- | --- | --- |
| M0 基线冻结 | 固定 corekg 阶段 3 提交点与子模块指针；在 InsGraph 建独立 workspace/CI/Makefile 与最小中立框架 | 已完成：InsGraph 可独立 `make check`（含真实 PG 迁移测试）；corekg `make check` 不回归 |
| M1-A 独立语义存储 | InsGraph 独立 database/migrations + tenancy/evidence/semantic 存储层：Organization/Workspace/Principal、GraphScope/Graph Data Version、Ontology/EOV/绑定、Entity/Relation/Fact/Event、修订、操作日志与幂等、四张证据关联表、真实外键/同 Scope 约束/索引 | 真实 PG 迁移与约束负向测试通过；无 `@corekg/*` 依赖；无跨库查询；契约测试覆盖领域不变量 |
| M1-B 语义核心迁移 | 迁移旧 `semantic` 真正图谱领域能力：创建/更新/合并/拆分/撤销、别名/消歧、事实事件修订、冲突/历史查询、搜索索引；权限改 InsGraph 自管 ACL/ReadFilter；契约改 InsGraph 自有包 | 旧 capabilities 对照测试与真实 PG 集成测试通过；搜索索引可从权威数据重建；无 CoreKG 表/权限/包依赖 |
| M1-C 存量数据迁移验证 | 按映射文档实现显式迁移程序与验证工具：旧表→新表、ID/身份/关联、修订与证据、查询结果对比、重复执行/断点恢复/失败回滚 | 预检与对账零未解释差异；重复执行安全；失败可回滚/续跑；真实旧库快照验证报告通过 |
| M2 抽取与治理 | `extraction` + `curation` + 抽取/审核任务与 Outbox | 阶段 2 能力（run 快照/块重试/证据核验/候选发布/发布记录恢复/禁止自审）在 InsGraph 闭环 |
| M3 证据与集成 | evidence 拆分、CoreKG 最小固定版本 API Specification、Integration Contracts、事件与最小端到端集成验证 | 9 类集成场景（重复/乱序/版本过期/断连恢复/双 Scope/分页固定版本/生命周期）通过；CoreKG 不读图谱表 |
| M4 消费端切换 | InsGraph 前端、CLI、SDK、MCP；corekg 图谱路由改为薄代理或移除 | 前端/CLI/SDK/MCP 全部走 InsGraph API；旧流量归零 |
| M5 退役清理 | 删除 corekg 图谱表/模块/任务/权限分支/插件门控/前端；保留兼容代理到下线条件满足；旧数据按决策迁移或重建 | 收敛审计 §5.2 退役条件逐条验收；corekg `make check` 通过 |

## 4. 待决事项（已定案）

四项均在 M1 启动前置决策中定案，唯一出处为 `docs/decisions/2026-12-28-m1-prerequisites-decisions.md`：

1. 跨产品契约包发布/引用方式：按版本化契约包消费，禁止 deep import/submodule 相对导入；M1 只需 InsGraph 内部契约，跨产品包在 M3 集成前落发布流水线。
2. 存量数据迁移与回滚：保留 CoreKG 旧库作为只读迁移来源，在 InsGraph 独立库按新模型显式迁移、核对后冻结切换；不直接复制、不保留旧表兼容层、不污染新领域模型、核对前不删除旧数据。
3. 认证适配器：最小“认证适配器 + Principal 解析 + 本地 ACL”接口；沿用基础认证能力，不设计身份联邦、组织同步或授权委托。
4. 旧阶段 4 能力处置：CoreKG 阶段 4 停止扩展并改道；GraphRAG 拆分归属、自动发布/合并与高级批量治理归 InsGraph Governance、图谱语义检索归 InsGraph、图谱探索可视化归 InsGraph Phase 2、CoreKG 文档检索留在 CoreKG。

## 5. 相关交付物

- 决策记录：`docs/decisions/2026-12-28-m1-prerequisites-decisions.md`
- 旧库→新模型完整迁移映射：`docs/plans/2026-12-28-m1-legacy-graph-data-migration-mapping.md`
- M1-A/M1-B/M1-C 实施设计与验收标准：`docs/plans/2026-12-28-m1-implementation-design.md`
