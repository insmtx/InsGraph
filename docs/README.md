# InsGraph 文档索引

本目录面向开发者、架构与产品规划。新增文档先按 [AGENTS.md](./AGENTS.md) 归位，并在这里登记入口。

## 产品文档

| 文档 | 内容 |
| --- | --- |
| [product/InsGraph产品定位.md](./product/InsGraph产品定位.md) | 产品定位、目标问题、产品边界与战略定位 |
| [product/InsGraph产品架构与核心能力蓝图.md](./product/InsGraph产品架构与核心能力蓝图.md) | 产品架构、七大能力域、Graph Engine、数据所有权、接口协作与建设优先级（长期基线） |

## 技术架构设计（P0）

| 文档 | 内容 |
| --- | --- |
| [design/V1.0_领域模型规范.md](./design/V1.0_领域模型规范.md) | Entity/Relation/Fact/Event/Evidence/Ontology 领域模型、生命周期、合并拆分与版本时间语义 |
| [design/V1.0_CoreKG集成契约.md](./design/V1.0_CoreKG集成契约.md) | 集成边界与流程规范：GraphSourceBinding、沿用现有认证、EvidenceReference 版本身份、固定版本 API/错误/缓存、生命周期事件与乱序/抽取幂等/水位线、回传投影与独立运行 |
| [design/V1.0_集成数据契约.md](./design/V1.0_集成数据契约.md) | 可执行的跨产品数据交换契约：DTO 字段/必填性/版本规则/生命周期、事件信封与 payload、canonical hash 与 extractionKey 算法、ConsumerWatermark、错误信封；CoreKG API 与 SDK 的唯一类型依据 |
| [design/V1.0_图存储架构.md](./design/V1.0_图存储架构.md) | PostgreSQL 权威存储、表模型、索引约束、迁移与派生数据 |
| [design/V1.0_图查询架构.md](./design/V1.0_图查询架构.md) | 查询计划、遍历/路径、预算控制、权限下推与 Graph Visualization Model |
| [design/V1.0_渐进式图谱探索架构.md](./design/V1.0_渐进式图谱探索架构.md) | 渐进式探索原则、确定性/智能探索模式、View/Exploration 状态与三层数据边界、版本语义、三层预算、增量提交/移除/授权失效、暂停取消状态机与多 Renderer 预留 |

## 开发入口

| 文档 | 内容 |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | 项目身份、仓库现状、技术栈、工作约束与文档入口 |
| [docs/AGENTS.md](./AGENTS.md) | 文档目录归位与维护规则 |
| [decisions/2026-12-27-v1.0-baseline.md](./decisions/2026-12-27-v1.0-baseline.md) | V1.0 架构决策基线（冻结结论、评审修订结论、唯一出处、待办设计清单） |
| [decisions/2026-12-27-product-relationship.md](./decisions/2026-12-27-product-relationship.md) | 产品关系正式 ADR：CoreKG 平台 + InsGraph 可选独立子产品、五层定义、双向可选非对称适配、独立部署与仓库边界 |
| [decisions/2026-12-28-m1-prerequisites-decisions.md](./decisions/2026-12-28-m1-prerequisites-decisions.md) | M1 启动前置决策：契约包发布、存量迁移与回滚、认证适配器最小接口、旧阶段 4 能力归属 |
| [contributing/集成测试场景.md](./contributing/集成测试场景.md) | 真实 PostgreSQL 业务级集成测试必备场景 |

## 实施与审计

| 文档 | 内容 |
| --- | --- |
| [plans/2026-12-27-corekg-embedded-graph-convergence-audit.md](./plans/2026-12-27-corekg-embedded-graph-convergence-audit.md) | CoreKG 内嵌图谱能力向 InsGraph 收敛审计（只读审计，未迁移代码） |
| [plans/2026-12-28-corekg-graph-migration-manifest.md](./plans/2026-12-28-corekg-graph-migration-manifest.md) | CoreKG 图谱存量 → InsGraph 仓库迁移清单（资产映射、批次、验收与待决事项） |
| [plans/2026-12-28-m0-independent-workspace-bootstrap.md](./plans/2026-12-28-m0-independent-workspace-bootstrap.md) | M0 独立仓库基线实施计划（独立 workspace、最小中立框架、CI 与 corekg 转发检查） |
| [plans/2026-12-28-m1-legacy-graph-data-migration-mapping.md](./plans/2026-12-28-m1-legacy-graph-data-migration-mapping.md) | 旧 CoreKG 图谱数据库 → InsGraph 新模型完整迁移映射、预检阻断、账本与对账规则（M1-C 依据） |
| [plans/2026-12-28-m1-implementation-design.md](./plans/2026-12-28-m1-implementation-design.md) | M1-A 独立语义存储 / M1-B 语义核心迁移 / M1-C 存量数据迁移验证的实施设计、验收标准与 Go/No-Go |

## 待建目录

后续随设计推进按需建立，并同步更新本索引：

- `design/`：P1/P2 设计文档（Processing / Computing / Engine / Discovery / Intelligence）
- `contributing/`：迁移、前端交互等贡献规范
- `roadmap/`：能力与接口规划（目标态）
