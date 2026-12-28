# CoreKG 图谱存量 → InsGraph 仓库迁移清单

- 日期：2026-12-28
- 性质：迁移规划；不移动代码
- 依据：`docs/decisions/2026-12-27-product-relationship.md`（2026-12-28 仓库形态修订）、`docs/plans/2026-12-27-corekg-embedded-graph-convergence-audit.md`、corekg `docs/decisions/2026-12-28-insgraph-independent-repo-submodule.md`
- 基线：corekg commit `5dbd16f45`（submodule 接入）；corekg 工作树另有阶段 3 未提交改动（图搜索/探索），迁移前需先固定提交点。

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
| `packages/modules/evidence` | ~53 文件（9 src） | 拆分：CoreKG 保留 `evidences` + Passage 通用链接；InsGraph 新增 `packages/modules/evidence` | InsGraph 只存 `EvidenceReference` 与 entity/relation/fact/event 同 Scope 关联（四张带外键表），不存原文/Passage `content`；读原文经来源系统授权 |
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
| M0 基线冻结 | 等 corekg 当前阶段 3 未提交工作完成并提交；固定子模块指针；在 InsGraph 建独立 workspace/CI/Makefile 与最小中立框架 | InsGraph 可独立 `pnpm lint/typecheck/test/build`；corekg `make check` 不回归 |
| M1 语义核心 | 独立库迁移 + `semantic`（GraphScope/EOV/修订/操作日志/查询/索引） | InsGraph 独立库集成测试通过；无 `@corekg/*` 依赖；无跨库查询 |
| M2 抽取与治理 | `extraction` + `curation` + 抽取/审核任务与 Outbox | 阶段 2 能力（run 快照/块重试/证据核验/候选发布/发布记录恢复/禁止自审）在 InsGraph 闭环 |
| M3 证据与集成 | evidence 拆分、CoreKG 最小固定版本 API Specification、Integration Contracts、事件与最小端到端集成验证 | 9 类集成场景（重复/乱序/版本过期/断连恢复/双 Scope/分页固定版本/生命周期）通过；CoreKG 不读图谱表 |
| M4 消费端切换 | InsGraph 前端、CLI、SDK、MCP；corekg 图谱路由改为薄代理或移除 | 前端/CLI/SDK/MCP 全部走 InsGraph API；旧流量归零 |
| M5 退役清理 | 删除 corekg 图谱表/模块/任务/权限分支/插件门控/前端；保留兼容代理到下线条件满足；旧数据按决策迁移或重建 | 收敛审计 §5.2 退役条件逐条验收；corekg `make check` 通过 |

## 4. 待决事项

1. InsGraph 与原 CoreKG 的跨产品契约包发布/引用方式（独立版本化包或生成器）；不得双向 deep import。
2. 现有 CoreKG 图谱存量数据是否迁移到 InsGraph 独立库（迁移/重建/隔离），以及切换窗口与回滚策略。
3. CoreKG 与 InsGraph 认证适配器实现方式（沿用现有基础认证，不设计身份联邦/授权委托）。
4. 阶段 3 在研图谱能力（图探索/检索/MCP）是完成后再整体迁移，还是停止扩展提前迁移：当前工作树未提交，迁移前必须固定提交点。
