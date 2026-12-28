# ADR-2026-12-27：CoreKG 平台 + InsGraph 可选独立子产品

- 状态：现行，正式架构决策
- 日期：2026-12-27
- 作用：确定 CoreKG 与 InsGraph 的产品组合关系、独立性边界与工程禁止事项；作为 V1.0 架构决策基线的补充，不改变领域、数据所有权与语义治理归属。

## 决策

采用 **“CoreKG 产品平台 + InsGraph 可选独立子产品”** 模式。

InsGraph 是 CoreKG 产品组合中的可选集成的独立子产品，**不是** CoreKG 的内部领域模块、插件或普通 Sub Model。**CoreKG 与 InsGraph 在领域、运行和数据层独立对等；产品组合层采用 CoreKG 平台 + InsGraph 可选独立子产品；双方仅通过公开 API、事件与集成契约协作。** 工程层分属两个独立代码仓库：InsGraph 为独立 Git 仓库，CoreKG 仓库通过 git submodule 挂载并在同一工作区开发维护；不因组合开发而合并。

## 五层定义

| 层次 | 定义 |
| --- | --- |
| 产品组合层 | CoreKG 是知识库平台产品；InsGraph 是可选集成的图谱产品，可独立销售/部署，也可与 CoreKG 组成组合产品交付 |
| 领域层 | CoreKG 拥有文档、IR、Passage、检索、内容索引和原始来源证据；InsGraph 拥有 Entity、Relation、Fact、Event、Ontology、EvidenceReference、语义治理、图计算、关系发现与图谱探索 |
| 工程层 | InsGraph 为独立 Git 仓库；CoreKG 仓库通过 git submodule 挂载（`products/insgraph`）以在同一工作区开发维护；各自拥有独立 workspace 与构建/测试；可以共享中立的工程基础设施、CI/CD、可观测、部署工具和跨产品契约，不共享领域模型与内部业务模块；共享包必须产品中立 |
| 运行与数据层 | 独立服务、独立数据库、独立迁移、独立 Worker 和独立生命周期；`combined` 仅是部署与产品体验组合，不是单体融合 |
| 集成层 | 双向可选 Adapter + 公开 API + 事件 + 集成契约；双方不直接读写对方数据库或内部模块 |

## 产品形态

| 产品形态 | 组成 | 说明 |
| --- | --- | --- |
| CoreKG | CoreKG | 独立知识库产品，不依赖 InsGraph 存在 |
| InsGraph | InsGraph | 独立图谱产品，可通过其他数据源接入并独立运行 |
| 组合产品 | CoreKG + InsGraph | 产品组合与组合部署；对外名称可另定（示例：CoreKG Intelligence），不是新的单体产品 |

`deployment/combined` 只负责组合部署编排和产品体验整合，不合并服务、数据库、迁移或业务模块。

## 双向可选但非对称

CoreKG 与 InsGraph 的集成是**双向可选**的，但双方职责不对称，不要求实现相同规模的集成层：

- **CoreKG → InsGraph**：CoreKG 侧提供图谱集成入口、图谱能力展示和调用适配，通过 InsGraph 公开 API/事件/契约使用图谱能力。
- **InsGraph → CoreKG**：InsGraph 侧提供可选的内容来源适配器（CoreKG Source Adapter），通过 CoreKG 公开 API/事件读取文档、IR、Passage、来源定位与证据原文。

**InsGraph 的核心业务不能依赖 CoreKG 的内容模型。** CoreKG 只是 InsGraph 的可选内容来源之一；独立部署的 InsGraph 可通过其他来源适配器运行。任一产品不可用时，另一方核心能力仍可按集成契约独立运行或降级。

## 组织、认证与权限边界

- InsGraph 自己管理 `Organization → Workspace → GraphScope`；独立部署时使用自有组织体系。
- 认证沿用现有基础认证能力，通过适配器接入；当前不设计复杂身份联邦、跨产品组织同步或授权委托系统。
- 接入 CoreKG 时，CoreKG 的 `KnowledgeSpace` 作为可选外部内容范围，通过 `GraphSourceBinding` 关联 `GraphScope`。
- 组织映射只解决必要的归属关系，不自动继承内容权限；`KnowledgeSpace` 与 `GraphScope` 权限互不推导。
- 证据原文读取仍由来源系统负责并逐条校验权限；InsGraph 只保存 `EvidenceReference`，不复制原文或 Passage。

## 仓库边界与禁止事项

**独立仓库 + git submodule 组合开发是代码组织方式，不是产品边界定义。产品边界优先于仓库边界。**

代码仓库与协作方式（2026-12-28 修订）：

- InsGraph 拥有独立 Git 仓库（`github.com/insmtx/InsGraph`），包含自己的文档、源码、迁移、测试、CI 与发布；可独立克隆、构建、测试和部署。
- CoreKG 仓库通过 git submodule 在 `products/insgraph` 挂载 InsGraph，用于在同一项目工作区内组合开发和集成验证；corekg 记录并锁定 InsGraph 的提交指针。
- 组合开发流程：在 `products/insgraph` 内修改并先在 InsGraph 仓库提交推送，再在 corekg 更新 submodule 指针提交；不得只更新指针而未推送对应提交。
- InsGraph 仓库自包含自己的 workspace/lockfile；corekg 根 workspace 不接管其依赖；corekg 根 `make check` 通过转发脚本调用 InsGraph 检查，保持单项目维护体验。

允许：

- 共享 CI、开发工具、基础设施、可观测与部署工具；
- 共享产品中立的跨产品集成契约、通用生成基础；
- 跨产品集成契约与各产品公开 API/事件契约、SDK 类型分开维护，不混为一套；
- 共享中立的通用技术包。

禁止：

- 因位于同一工作区或通过 submodule 引用而共享领域模型、数据库表、业务服务或内部模块；
- CoreKG 直接导入 InsGraph 内部领域包（如 `semantic`、`extraction`、`curation`）；
- 任一产品直接访问对方数据库或依赖对方内部实现；
- 组合部署合并服务、数据库、迁移或 Worker。

每个产品必须能够独立构建、测试、发布和部署。契约必须版本化，只通过公开接口与事件协作；共享包必须保持产品中立。

## 后果

1. 原有“CoreKG 与 InsGraph 平级”“两个基础产品”“上游产品：CoreKG”的产品层表述统一修订为：CoreKG 与 InsGraph 在领域、运行和数据层独立对等；产品组合层采用 CoreKG 平台 + InsGraph 可选独立子产品；双方仅通过公开 API、事件与集成契约协作。
2. InsGraph 可独立接入其他数据源；CoreKG 不是 InsGraph 成立的前提，InsGraph 也不是 CoreKG 的强制依赖。
3. CoreKG 中现有内嵌图谱能力的收敛方向不变：图谱领域能力全部归 InsGraph，CoreKG 仅保留通用内容能力与可选的公开集成适配器/消费侧投影。
4. 工程层仓库形态（2026-12-28 修订）：由“同一 Monorepo 内两个产品模块”调整为“InsGraph 独立 Git 仓库 + CoreKG 仓库 git submodule（`products/insgraph`）组合开发”；产品、领域、运行与数据层边界不变。
5. 本 ADR 不迁移代码、不创建工程骨架；后续工程归属审计与迁移清单以此为准。
