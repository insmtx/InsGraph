# AGENTS.md

InsGraph — 面向复杂知识网络的图语义管理、图计算、关系发现与智能分析平台（Graph Intelligence）。

## 仓库现状（先读这一节）

- 已建立独立 pnpm/Turborepo workspace（根 `package.json`、`pnpm-workspace.yaml`、`turbo.json`、`eslint.config.js`、`Makefile`）与基础包 `@insgraph/framework`（config / logging / id / db migrate）；M0 完成于 `332016c`；M1 启动前置决策与 M1-A/B/C 实施设计已完成（见下方文档入口），下一步启动 M1-A 独立语义存储。业务模块按 M1 起按需落地，不创建空服务或空模块骨架，不把两个产品合成一个单体。
- **产品关系**：采用“CoreKG 平台 + InsGraph 可选独立子产品”模式（见 `docs/decisions/2026-12-27-product-relationship.md`）。InsGraph 是 CoreKG 可选集成的独立子产品，不是 CoreKG 的内部领域模块、插件或普通 Sub Model；领域、工程、运行、数据层保持独立。集成双向可选但非对称：CoreKG 侧通过 Integration Adapter 调用 InsGraph 公开能力，InsGraph 侧通过可选 Source Adapter 接入 CoreKG 等来源。InsGraph 核心业务不依赖 CoreKG 内容模型，可独立部署并接入其他数据源。
- **仓库形态**：InsGraph 是独立 Git 仓库（`github.com/insmtx/InsGraph`），拥有自己的文档、源码、迁移、CI 与发布；CoreKG 仓库通过 git submodule 在 `products/insgraph` 挂载本仓库，以在同一工作区内组合开发。日常协作：先在 InsGraph 仓库提交并推送，再在 CoreKG 更新 submodule 指针；本仓库必须可独立克隆、构建、测试和部署，不依赖 corekg 根 workspace/锁文件。
- 同级 `../corekg/AGENTS.md` 与 `../corekg/docs/V3_技术栈.md` 是技术栈与工程约定的参照来源；但 **CoreKG 的产品职责与目录结构不代表 InsGraph 的职责**，不可直接照搬其知识管理模块。
- 产品定位、能力域与建设优先级以 `docs/product/InsGraph产品架构与核心能力蓝图.md`（V1.0 已冻结）为唯一出处；技术架构以 `docs/design/V1.0_*.md` P0 文档为基线，决策与唯一出处见 `docs/decisions/2026-12-27-v1.0-baseline.md`。本文只保留摘要与链接，不复述全文。
- 源码在 `packages/framework/`（`@insgraph/framework`）；新增规范或架构决策写入 `docs/`，参考 `docs/AGENTS.md` 与 `docs/README.md`。

## 开工前

1. 读本文件、`docs/decisions/2026-12-27-v1.0-baseline.md` 与 `docs/product/InsGraph产品架构与核心能力蓝图.md`（至少读 §1、§11、§14–§15）。
2. 落地代码前读对应 P0 设计：领域模型、CoreKG 集成契约、图存储架构、图查询架构（见 `docs/README.md`）。
3. 涉及产品边界、证据契约、治理流程时回到对应章节，不凭印象实现。
4. 参考 `../corekg/AGENTS.md` 的工程决策原则与四层模块结构，但不要复制 CoreKG 的业务模块。

## 技术栈（与 CoreKG 一致）

- TypeScript strict 全套（`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` 等，见 `../corekg/tsconfig.base.json`），Node.js >= 22。
- 本仓库独立 workspace：pnpm workspace + Turborepo；根脚本沿用 `lint` / `typecheck` / `test` / `build`，`make check` 转发四项检查；自有锁文件与 CI。独立仓库与 submodule 是代码组织方式，不是产品边界；每个产品必须能独立构建、测试、发布和部署，共享只限中立的工程基础设施、CI/CD、可观测、部署工具与跨产品契约。
- 后端：Fastify、Zod、显式 DI、Kysely + pg、SQL First 迁移、Outbox + jobs（`FOR UPDATE SKIP LOCKED`）、Pino / OpenTelemetry。
- 前端：React 18 + Vite + TypeScript，Ant Design、Zustand、Vitest；图谱渲染不要直接依赖 CoreKG 现有页面组件。
- 模块结构沿用 `domain / application / infrastructure / interfaces` 分层与包公开入口 `src/index.ts`；依赖方向 `interfaces → application → domain`，外部禁止深层导入。
- 遵循 `../corekg` 的工程决策原则：长期质量、清晰边界、避免过度设计；不新增第二套基础设施或第二套连接池/日志/事件通道。

## 关键约束（详见蓝图）

- **数据所有权**：CoreKG 拥有文件/Document/IR/Passage/索引/原始来源证据；InsGraph 拥有 Entity/Relation/Fact/Event/Ontology/EvidenceReference/治理/发现/分析/布局/探索状态。不共享内部数据库、不直接读写对方表、不允许跨库事务、不依赖内存事件。CoreKG 只是 InsGraph 的可选内容来源之一；其他来源通过来源适配器接入。
- **产品边界优先于仓库边界**：不因同处一个工作区或 submodule 引用而共享领域模型、数据库表、业务服务或内部模块；CoreKG 不得直接导入 InsGraph 内部领域包，InsGraph 不得依赖 CoreKG 内部实现；组合部署仅做编排与体验整合。
- **Evidence 用引用**：保存 `EvidenceReference`，通过 CoreKG API 在授权范围内取原文；禁止复制原始文档或 Passage。
- **候选≠正式知识**：抽取与发现结果默认进入治理流程（Candidate → Pending Review → Published/Rejected/Archived），不得绕过审核；AI 生成结果不得直接作为事实。
- **语义规则**：实体身份稳定不以名称/属性为身份；Fact ≠ Relation（可多实体、属性、多证据、时间）；冲突保留与裁决，不用最后写入覆盖；本体版本化。
- **权限**：InsGraph 自己管理 `Organization → Workspace → GraphScope`；认证通过适配器接入现有基础认证能力，不预先设计身份联邦、组织同步或授权委托。CoreKG 的 KnowledgeSpace 是可选外部内容范围，通过 GraphSourceBinding 接入，不自动成为权限父级或映射为权限；证据原文读取由来源系统逐条校验。权限过滤必须下推到查询层，并覆盖缓存、预计算、视口加载与分析结果，禁止先取后滤。
- **Agent**：只通过 Capability API/Tool 调用；不直接访问数据库、图计算内部对象或 Graph Engine GPU Buffer；权限、事务、幂等、审计留在服务端。
- **Graph Engine**：独立 Package，只做布局、GPU 渲染（WebGL2/WebGPU 渐进增强）、空间索引、LOD、交互；不承担语义/查询/治理/权限，不依赖 CoreKG/InsGraph 内部结构。
- **大规模优先**：全局概览靠聚合，局部靠视口加载与增量更新；禁止每节点一 DOM、主线程大规模布局、少量新增触发全量重算；计算区分在线/异步/预计算。
- **建设顺序**：Phase 0 契约与基础模型 → Phase 1 Ingestion+Semantics+Governance 闭环 → Phase 2 Computing+Explorer+Graph Engine → Phase 3 Discovery+Intelligence → Phase 4 Evolution；首期非目标见蓝图 §15。

## 文档入口

- 文档索引：`docs/README.md`
- 文档归位规则：`docs/AGENTS.md`
- 产品定位：`docs/product/InsGraph产品定位.md`
- 架构与能力蓝图：`docs/product/InsGraph产品架构与核心能力蓝图.md`
- 决策基线：`docs/decisions/2026-12-27-v1.0-baseline.md`
- 产品关系 ADR：`docs/decisions/2026-12-27-product-relationship.md`
- M1 启动前置决策：`docs/decisions/2026-12-28-m1-prerequisites-decisions.md`
- M1 实施设计与验收：`docs/plans/2026-12-28-m1-implementation-design.md`
- 旧库→新模型迁移映射：`docs/plans/2026-12-28-m1-legacy-graph-data-migration-mapping.md`
- CoreKG 图谱收敛审计：`docs/plans/2026-12-27-corekg-embedded-graph-convergence-audit.md`
- P0 技术架构：`docs/design/V1.0_领域模型规范.md`、`V1.0_CoreKG集成契约.md`、`V1.0_集成数据契约.md`、`V1.0_图存储架构.md`、`V1.0_图查询架构.md`、`V1.0_渐进式图谱探索架构.md`
- 集成测试场景：`docs/contributing/集成测试场景.md`

## 工作约束

- 一次业务用例决定事务边界，放在 application 层；Repository 不自开事务；跨存储用 Outbox 异步投影。
- 所有重要知识操作记录审计：操作者、时间、对象、原值、新值、原因、关联任务、审核记录。
- 计算任务与分析结果记录图谱数据版本，避免图谱更新后把旧结果当当前结果。
- 配置与密钥不入库，只提交 `*.example`；生成的客户端/DB 类型不手改。
- 新增非平凡逻辑配最小测试；依赖真实中间件的测试用环境变量守卫，缺环境时 skip。
- 声称“完成”前实际运行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`（或 `make check`）并贴出输出。
