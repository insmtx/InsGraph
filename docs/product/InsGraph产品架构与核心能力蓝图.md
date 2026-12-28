# InsGraph 产品架构与核心能力蓝图

- 文档版本：V1.0
- 日期：2026-12-27
- 文档性质：产品架构与核心能力设计
- 产品关系：CoreKG 平台 + InsGraph 可选独立子产品（见 `docs/decisions/2026-12-27-product-relationship.md`）
- 可选集成来源：CoreKG（非 InsGraph 成立前提；其他外部来源可独立接入）
- 核心技术内核：Graph Engine
- 适用范围：产品规划、系统架构、技术设计、研发任务拆解

---

# 一、设计目标与总体定位

## 1.1 产品定位

InsGraph 是面向复杂知识网络的图语义管理、图计算、关系发现与智能分析平台。

它以实体、关系、事实、事件及其证据构成的语义网络为核心对象，通过知识抽取、实体消歧、关系治理、图计算、模式发现和大规模可视化等能力，将分散的内容信息转化为结构化、可计算、可探索的知识网络。

InsGraph 不只是知识图谱展示工具，也不只是图数据库的管理界面。

它要解决的是：

1. 如何从文档、数据和其他信息源中识别出有意义的实体、关系、事实和事件。
2. 如何判断不同来源中描述的对象是否为同一个实体。
3. 如何建立可信、可追溯、可管理的知识关系。
4. 如何理解复杂知识网络的整体结构。
5. 如何发现已有数据中尚未被显式表达的潜在关联。
6. 如何通过图计算和 AI 将知识网络转化为可利用的分析结果。
7. 如何让用户在大规模知识网络中直观地理解、探索和验证知识。

## 1.2 与 CoreKG 及外部来源的总体关系

CoreKG 与 InsGraph 是两个独立产品，可采用 **“CoreKG 平台 + InsGraph 可选独立子产品”** 的产品组合模式（正式决策见 `docs/decisions/2026-12-27-product-relationship.md`）。

- **产品组合层**：InsGraph 是 CoreKG 可选集成的独立子产品，可独立销售/部署，也可与 CoreKG 组成组合产品交付；它不是 CoreKG 的内部领域模块、插件或普通 Sub Model。
- **领域、工程、运行、数据层**：两边保持独立，分别拥有权威领域模型、服务、数据库、迁移、Worker 与生命周期。
- **独立运行**：CoreKG 不部署 InsGraph 时仍是完整知识库；InsGraph 不部署 CoreKG 时可通过其他数据源独立运行。CoreKG 只是 InsGraph 的可选内容来源之一，不是其核心业务前提。
- **双向可选但非对称**：CoreKG 侧提供 InsGraph 集成入口、图谱能力展示与调用适配；InsGraph 侧提供可选的 CoreKG 内容来源适配，读取文档、IR、Passage 和证据原文。两端都只依赖公开 API、事件与集成契约，不直接导入对方内部模块或访问数据库。

两者不是简单的前后端关系，而是知识加工与图语义处理的分工关系。

| 维度 | CoreKG | InsGraph |
|---|---|---|
| 产品定位 | Knowledge Infrastructure | Graph Intelligence Infrastructure |
| 核心对象 | 文件、文档、内容、IR、Passage、索引、原始来源证据 | 实体、关系、事实、事件、本体、证据引用 |
| 核心职责 | 内容理解、知识加工、存储、检索 | 图语义处理、知识治理、图计算、关系发现 |
| AI 能力 | 内容解析、内容理解、检索上下文 | 实体关系抽取、消歧、图分析、关系发现 |
| 数据能力 | 文档检索、全文检索、语义检索、混合检索 | 图遍历、路径分析、社区分析、网络计算 |
| 用户价值 | 让知识能够被组织、检索和使用 | 让知识之间的联系能够被理解和发现 |
| 面向 Agent | 提供知识与内容能力 | 提供图语义与图智能能力 |

产品形态：

| 产品形态 | 组成 | 说明 |
| --- | --- | --- |
| CoreKG | CoreKG | 独立知识库产品，不依赖 InsGraph |
| InsGraph | InsGraph | 独立图谱产品，支持其他数据源，不要求部署 CoreKG |
| 组合产品 | CoreKG + InsGraph | 产品组合与组合部署；对外名称可另定，不合并服务或数据库 |

两者通过稳定 API、事件和集成契约协作，不共享内部数据库、领域模型或业务模块，不通过直接访问对方内部表实现业务耦合。

## 1.3 产品架构原则

InsGraph 的架构必须遵循以下原则：

1. **语义所有权明确：** 实体、关系、事实和事件的语义治理归 InsGraph。
2. **内容所有权明确：** 原始文件、Document IR、Passage 和内容索引归对应内容来源系统（接入 CoreKG 时归 CoreKG）；InsGraph 只保存自身语义对象与证据引用。
3. **证据连接两者：** 图谱中的每项重要事实都应能够追溯到来源及其内容位置。
4. **数据与计算分离：** 知识数据、分析结果、布局数据分别管理。
5. **查询与写入分离：** 分析、推测和发现不能未经治理直接变成正式知识。
6. **计算与展示分离：** 图计算不依赖某种特定前端图形引擎。
7. **Agent 与服务端解耦：** Agent 通过能力接口操作知识，不直接访问内部数据库和文件系统。
8. **可渐进演进：** 先形成可靠的知识闭环，再逐步建设高级图智能能力。

---

# 二、总体产品架构

## 2.1 产品能力全景

InsGraph 分为七个核心能力域：

1. Graph Ingestion：图知识接入与抽取。
2. Graph Semantics：图语义建模与知识管理。
3. Graph Governance：实体消歧、事实治理与知识发布。
4. Graph Computing：图查询、图计算与结构分析。
5. Graph Discovery：关系发现与模式识别。
6. Graph Intelligence：AI 驱动的图谱分析与探索。
7. Graph Explorer：大规模图谱可视化与交互探索。

其中，Graph Engine 是 Graph Explorer 的底层技术内核，不作为独立业务能力域。

## 2.2 总体架构

```text
Singer Knowledge Ecosystem
│
├── CoreKG
│   │
│   ├── File Management
│   ├── Document Management
│   ├── Content Parsing
│   ├── Document IR
│   ├── Passage Processing
│   ├── Full-text Index
│   ├── Vector Index
│   ├── Hybrid Retrieval
│   ├── Evidence Source
│   └── Knowledge Context API
│
├── InsGraph
│   │
│   ├── Graph Ingestion
│   │   ├── Entity Extraction
│   │   ├── Relation Extraction
│   │   ├── Fact Extraction
│   │   └── Event Extraction
│   │
│   ├── Graph Semantics
│   │   ├── Entity
│   │   ├── Relation
│   │   ├── Fact
│   │   ├── Event
│   │   ├── Ontology
│   │   └── Evidence Reference
│   │
│   ├── Graph Governance
│   │   ├── Entity Resolution
│   │   ├── Disambiguation
│   │   ├── Conflict Resolution
│   │   ├── Review
│   │   └── Publication
│   │
│   ├── Graph Computing
│   │   ├── Graph Query
│   │   ├── Traversal
│   │   ├── Path Finding
│   │   ├── Community Detection
│   │   ├── Centrality
│   │   └── Graph Statistics
│   │
│   ├── Graph Discovery
│   │   ├── Candidate Relation Discovery
│   │   ├── Pattern Mining
│   │   ├── Anomaly Detection
│   │   └── Cross-community Discovery
│   │
│   ├── Graph Intelligence
│   │   ├── Natural Language Query
│   │   ├── Analysis Planning
│   │   ├── Result Explanation
│   │   └── AI-assisted Exploration
│   │
│   └── Graph Explorer
│       └── Graph Engine
│           ├── Renderer
│           ├── Layout
│           ├── Spatial Index
│           ├── LOD
│           └── Interaction
│
└── AI Agent
    ├── CoreKG Capabilities
    ├── InsGraph Capabilities
    ├── Task Orchestration
    └── User Interaction
```

## 2.3 系统分层

### L1：Data Access Layer

负责与 CoreKG、外部数据源和其他图谱数据服务建立连接。

### L2：Graph Domain Layer

负责 InsGraph 的核心知识对象、语义模型、实体关系和事实事件生命周期。

### L3：Graph Processing Layer

负责抽取、消歧、治理、计算、分析和发现。

### L4：Graph Intelligence Layer

负责将图谱能力组织成可供用户和 AI Agent 使用的高级能力。

### L5：Graph Presentation Layer

负责探索界面、分析界面、可视化以及交互体验。

各层通过明确的数据契约和服务接口通信，不允许上层绕过领域接口直接操作底层数据。

---

# 三、核心能力域一：Graph Ingestion

## 3.1 定位

Graph Ingestion 负责将来自不同信息源的内容转化为候选图知识。

它通过统一来源适配边界接入内容：接入 CoreKG 时，CoreKG 负责内容理解、Document IR、Passage 与来源定位，InsGraph 负责从这些公开内容中识别图语义；接入其他来源时，由对应来源适配器提供内容和定位信息，InsGraph 不依赖 CoreKG 的内容模型。

## 3.2 输入来源

- CoreKG Document IR（可选来源接入时）
- CoreKG Passage（可选来源接入时）
- 结构化业务数据
- API 数据
- CSV / JSON 等结构化文件
- 外部知识图谱
- 用户主动提交的实体和关系
- 其他系统提供的事件和事实数据

## 3.3 核心功能

### 3.3.1 Entity Extraction

从内容中识别候选实体。

包括：

- 实体名称
- 实体类型
- 实体描述
- 实体属性
- 实体提及位置
- 实体所属领域
- 实体识别置信度

### 3.3.2 Relation Extraction

识别实体之间的关系。

包括：

- 关系主体
- 关系客体
- 关系类型
- 关系方向
- 关系描述
- 关系证据
- 关系置信度

### 3.3.3 Fact Extraction

识别具有明确语义的事实。

事实不应简单等同于实体之间的一条边。

需要支持：

- 事实主体
- 事实谓词
- 事实客体
- 时间范围
- 事实属性
- 事实来源
- 事实有效性

### 3.3.4 Event Extraction

识别具有时间和参与对象的事件。

包括：

- 事件类型
- 参与实体
- 事件时间
- 事件地点
- 事件属性
- 事件来源
- 事件关联事实

### 3.3.5 Extraction Pipeline

统一管理抽取任务：

```text
IR / Passage
      ↓
内容识别
      ↓
候选实体抽取
      ↓
候选关系抽取
      ↓
事实与事件识别
      ↓
候选结果标准化
      ↓
Evidence 关联
      ↓
提交 Graph Governance
```

## 3.4 设计要求

1. 抽取结果默认是候选知识，不直接成为正式知识。
2. 必须保留原始来源和内容位置。
3. 支持模型版本、提示词版本和抽取任务版本。
4. 支持重复处理和幂等。
5. 支持人工修正和抽取结果反馈。
6. 支持按文档、批次、数据源和任务追踪。
7. 抽取任务必须能够独立重试，不影响已发布知识。

---

# 四、核心能力域二：Graph Semantics

## 4.1 定位

Graph Semantics 是 InsGraph 的核心领域模型。

负责定义知识网络中的对象、语义和关系，使非结构化信息最终转化为可计算、可治理的知识。

## 4.2 核心知识对象

### Entity：实体

实体代表现实世界或抽象领域中的一个对象。

例如：

- 人员
- 企业
- 组织
- 材料
- 技术
- 产品
- 设备
- 专利
- 文献
- 地点
- 概念

实体具有独立身份，不应将名称直接作为实体主键。

### Relation：关系

关系描述两个实体之间的语义联系。

例如：

- 生产
- 研发
- 使用
- 包含
- 属于
- 引用
- 合作
- 替代
- 影响

关系应具有明确的类型、方向、属性和生命周期。

### Fact：事实

事实描述某个可以被验证、引用和追踪的知识陈述。

例如：

某材料在特定温度和工艺条件下具有某种性能。

事实可以关联多个实体、多个属性和多条证据，不应该被限制为简单的二元关系。

### Event：事件

事件描述在特定时间或时间范围内发生的事情。

例如：

- 技术发布
- 企业合作
- 产品升级
- 实验过程
- 专利申请
- 组织变更

事件可以关联多个参与实体和多个事实。

### Evidence：证据

Evidence 是 InsGraph 与内容来源（尤其 CoreKG）之间的关键连接对象。

它用于说明某个实体、关系、事实或事件来自哪里，以及为什么可以认为它成立。

证据至少应支持：

- 来源标识
- 文档或数据源标识
- IR / Passage 引用
- 原文位置或内容片段定位
- 证据类型
- 来源时间
- 抽取任务
- 关联对象
- 可信度或验证状态

接入 CoreKG 时，Evidence 的原始内容与定位信息由 CoreKG 管理；其他来源由对应来源系统管理。InsGraph 管理证据引用（EvidenceReference）与图语义对象之间的关联、解释和治理状态。

不得为了建立证据关系而复制整份原始文档或 Passage 到 InsGraph。

## 4.3 Ontology：本体与语义体系

负责定义图谱的语义规则。

包括：

- 实体类型体系
- 关系类型体系
- 属性定义
- 类型约束
- 关系方向
- 领域本体
- 继承关系
- 类型映射
- 语义校验规则

本体必须支持版本化，避免类型定义变化直接破坏已有知识。

## 4.4 多租户与来源边界

InsGraph 自己管理组织、工作空间与图谱范围：

```text
Organization
    └── Workspace
          └── GraphScope
                ├── Entity
                ├── Relation
                ├── Fact
                ├── Event
                └── Evidence References

CoreKG KnowledgeSpace（可选外部内容范围）
        └── GraphSourceBinding ──→ GraphScope
```

其中：

- Organization：InsGraph 的组织边界。
- Workspace：InsGraph 的工作空间边界。
- GraphScope：InsGraph 图谱计算、治理和探索范围。
- KnowledgeSpace：CoreKG 的内容管理范围，仅作为可选外部来源通过 `GraphSourceBinding` 关联 `GraphScope`，不是 InsGraph 语义对象的归属父级。

独立部署时，InsGraph 使用自有组织/工作空间/GraphScope 体系；接入 CoreKG 时，组织映射只解决必要的归属关系，不自动继承内容权限。认证沿用现有基础认证能力并通过适配器接入；当前不设计复杂身份联邦、跨产品组织同步或授权委托系统。

GraphScope 是逻辑边界，不应默认意味着每个 Scope 必须拥有独立数据库。

不同 GraphScope 之间的实体关联必须经过明确授权和跨范围规则，不能因为图计算可以跨越边界，就默认允许跨范围读取。

## 4.5 核心设计原则

1. Entity、Relation、Fact、Event 必须具有稳定身份。
2. 名称和属性不是对象身份。
3. 实体与关系支持多来源、多证据。
4. 事实与关系必须区分。
5. 知识对象支持版本和状态管理。
6. 类型和语义规则由 Ontology 约束。
7. 所有知识对象都必须具有明确的权限归属。
8. 原始来源与图语义对象保持解耦。

---

# 五、核心能力域三：Graph Governance

## 5.1 定位

Graph Governance 负责保证图谱知识的准确性、一致性、可追溯性和可维护性。

这是 InsGraph 区别于普通图数据库和图可视化工具的重要能力。

## 5.2 Entity Resolution：实体消歧

解决不同来源对同一个现实对象使用不同名称、描述或标识的问题。

核心能力：

- 名称标准化
- 别名识别
- 类型约束
- 属性相似度
- 上下文相似度
- 关系结构相似度
- 多来源实体匹配
- 候选实体排序
- 实体合并
- 实体拆分

消歧过程必须区分：

- 确认同一实体
- 确认不同实体
- 存在疑问，需要人工判断

不能仅凭名称相同就自动合并。

## 5.3 Conflict Resolution：冲突处理

不同来源可能提供相互矛盾的事实。

系统需要支持：

- 冲突识别
- 来源比较
- 时间有效性比较
- 证据质量比较
- 事实版本管理
- 人工裁决
- 冲突保留与解释

不应该简单采用最后写入的数据覆盖之前的数据。

## 5.4 Knowledge Lifecycle：知识生命周期

候选知识和正式知识应具有明确的生命周期。

建议至少区分：

- Candidate：候选
- Pending Review：待审核
- Published：已发布
- Rejected：已拒绝
- Archived：已归档

状态迁移必须具有明确规则、操作者、原因和审计记录。

## 5.5 Review & Publication：审核与发布

核心能力：

- 候选知识审核
- 实体合并审核
- 关系审核
- 事实审核
- 证据审核
- 批量审核
- 发布
- 撤销发布
- 归档
- 审核记录查询

正式发布的知识应当具有可追溯的来源与治理记录。

## 5.6 Knowledge Provenance：知识溯源

系统必须能够回答：

- 这个实体从哪里来？
- 这条关系依据什么建立？
- 这个事实有哪些来源？
- 哪些文档支持或反驳它？
- 谁确认了这条知识？
- 这条知识经过了哪些修改？
- 如果来源发生变化，哪些知识可能受到影响？

知识溯源不是一个附加字段，而是图语义模型的基础能力。

---

# 六、核心能力域四：Graph Computing

## 6.1 定位

Graph Computing 负责对正式知识网络及授权范围内的候选图数据进行查询、遍历、计算和分析。

它是 InsGraph 从知识管理走向图智能的计算基础。

## 6.2 Graph Query：图查询

包括：

- 实体查询
- 关系查询
- 多条件子图查询
- 类型约束查询
- 属性过滤
- 多跳查询
- 路径查询
- 时间范围查询
- 证据关联查询
- 跨 GraphScope 授权查询

查询接口应当同时支持结构化参数和上层自然语言生成的查询计划。

## 6.3 Graph Traversal：图遍历

支持：

- 一跳邻居
- 多跳邻居
- 指定关系类型遍历
- 指定方向遍历
- 属性约束遍历
- 排除指定节点
- 遍历深度限制
- 遍历结果规模限制

遍历必须支持预算控制，防止高连接度节点引起无界扩展。

## 6.4 Path Analysis：路径分析

支持：

- 最短路径
- 多路径搜索
- 指定关系路径
- 限定跳数路径
- 带权路径
- 约束路径
- 时间有效路径
- 路径解释

路径结果应返回完整的节点、关系和证据引用，而不只是节点 ID 序列。

## 6.5 Network Analysis：网络结构分析

核心算法能力：

- Degree Centrality
- Betweenness Centrality
- Closeness Centrality
- PageRank
- Connected Components
- Community Detection
- Modularity
- Graph Density
- Structural Similarity
- Bridge Node Detection

算法结果必须包含计算范围、参数、数据版本、运行时间和结果版本。

## 6.6 Community Analysis：社区分析

支持：

- 社区发现
- 社区成员分析
- 社区关系分析
- 社区中心节点
- 社区之间的桥接关系
- 社区结构比较
- 社区演变

社区是算法分析产生的结构，不应与 Ontology 中的实体类型混淆。

## 6.7 Graph Computing 执行机制

需要区分三类计算：

1. 在线计算：响应用户查询，强调低延迟。
2. 异步计算：执行大规模分析，支持任务状态、进度、取消和重试。
3. 预计算：提前生成社区、中心性、聚合统计和布局等结果。

不能把所有计算都放进在线查询请求中。

---

# 七、核心能力域五：Graph Discovery

## 7.1 定位

Graph Discovery 负责从现有知识网络中发现新的潜在联系、结构和模式。

它关注的是已有知识中尚未被明确表达的价值。

## 7.2 核心能力

### 关系候选发现

根据已有实体属性、关系结构、路径和语义相似度，发现潜在关系。

### 跨社区关联发现

识别不同知识社区之间的潜在连接。

### 结构模式发现

识别特定关系模式、重复结构和具有业务意义的子图。

### 异常结构检测

发现异常连接、异常聚集、结构突变和不符合预期的关系模式。

### 相似子图发现

识别结构相似或语义相似的知识网络片段。

### 关联路径发现

根据指定目标寻找可能有价值的中间实体和关系路径。

## 7.3 发现结果管理

所有发现结果必须独立于正式知识。

建议定义统一的 Discovery Result：

- Discovery ID
- Discovery Type
- Target Scope
- Candidate Entities
- Candidate Relations
- Evidence References
- Algorithm / Model Version
- Parameters
- Confidence
- Explanation
- Status
- Review Result

发现结果可以进入治理流程，但不能自动绕过审核和发布。

## 7.4 发现与正式知识的关系

```text
Existing Knowledge
        ↓
Discovery Computation
        ↓
Candidate Discovery
        ↓
Evidence Verification
        ↓
Graph Governance
        ↓
Review / Approval
        ↓
Published Knowledge
```

这是一个重要的闭环：

知识不仅可以被使用，还可以不断从已有知识中发现新知识，并通过验证后回流到知识网络。

---

# 八、核心能力域六：Graph Intelligence

## 8.1 定位

Graph Intelligence 负责将图谱查询、计算、发现和解释能力组织成面向用户及 AI Agent 的高级能力。

它不是一个独立的聊天机器人，而是建立在真实图谱数据之上的智能分析层。

## 8.2 自然语言图查询

用户可以直接提出：

- 某个企业与哪些材料供应商存在关系？
- 某项技术与哪些专利、机构和研究人员相关？
- 两个材料体系之间是否存在技术联系？
- 某个研发方向有哪些重要关联路径？

系统需要将自然语言转换为明确的查询计划，并执行真实图查询。

## 8.3 智能分析规划

将复杂问题拆解为：

1. 问题理解。
2. 实体识别。
3. 查询范围确定。
4. 查询计划生成。
5. 图查询执行。
6. 图计算或发现任务执行。
7. 证据收集。
8. 结果解释。

复杂分析应支持多步骤任务，不应将全部逻辑交给一次 LLM 输出完成。

## 8.4 结果解释

分析结果需要说明：

- 得到了什么结果。
- 使用了什么数据。
- 采用了什么计算方法。
- 结果依据是什么。
- 哪些部分是已知事实。
- 哪些部分是算法推断。
- 哪些部分仍然需要人工验证。

## 8.5 Agent 能力接口

InsGraph 应将自身能力封装为稳定的 Capability API / Tool。

例如：

- `graph.search_entities`
- `graph.get_entity`
- `graph.query_relations`
- `graph.expand_neighbors`
- `graph.find_paths`
- `graph.analyze_community`
- `graph.calculate_centrality`
- `graph.discover_relations`
- `graph.explain_subgraph`
- `graph.get_evidence`

具体名称以最终 API 规范为准。

Agent 不应直接访问数据库、图计算内部对象或 Graph Engine 的 GPU Buffer。

## 8.6 AI 可靠性原则

1. 不允许模型生成结果直接作为正式图谱事实。
2. 所有事实性结论必须有数据依据。
3. 推测和事实必须明确区分。
4. 图查询范围必须受到权限约束。
5. 查询计划需要支持审计。
6. 分析结果应能够复现或追踪其数据版本。

---

# 九、核心能力域七：Graph Explorer

## 9.1 定位

Graph Explorer 是 InsGraph 最重要的交互入口。

它将知识网络转化为可以浏览、操作、理解和分析的空间。

与传统图谱管理系统不同，Graph Explorer 不应该把所有节点和关系直接铺在画布上，而是提供从全局到局部、从概览到证据的连续探索体验。

## 9.2 全局知识地图

支持：

- 整个 GraphScope 的结构概览
- 社区与知识簇展示
- 社区之间的关系
- 核心实体分布
- 重要连接结构
- 全局搜索
- 全局过滤

全局视图主要展示结构和聚合，而不是完整绘制全部底层实体。

## 9.3 多级 LOD

规划四个视觉层级：

### L0：Global Overview

展示 GraphScope 整体结构。

以社区、主题簇和重要区域为主要对象。

### L1：Community View

展示社区内部结构、代表性实体和社区间联系。

### L2：Entity View

展示真实实体、关系、属性和邻居。

### L3：Relationship Exploration

以某个实体或目标为中心，深入探索多跳关系、路径和证据。

层级之间必须保持空间连续性，尽可能避免切换视图后失去原来的空间位置。

## 9.4 实体交互

支持：

- 点击查看实体
- 悬停预览
- 展开邻居
- 折叠分支
- 锁定节点
- 关注节点
- 搜索定位
- 类型筛选
- 属性筛选
- 关系筛选
- 节点比较
- 子图提取

## 9.5 关系交互

支持：

- 关系方向展示
- 关系类型视觉编码
- 关系属性查看
- 关系证据查看
- 路径高亮
- 关系过滤
- 关系权重展示
- 多路径对比

## 9.6 探索状态管理

用户的探索过程本身具有价值。

应支持：

- 保存探索视图
- 保存当前过滤条件
- 保存关注节点
- 保存局部布局
- 保存分析结果
- 恢复历史探索
- 分享可授权的探索结果

探索状态不应该被误认为正式知识数据。

---

# 十、Graph Engine：独立图形技术内核

## 10.1 定位

Graph Engine 是 Graph Explorer 的独立技术内核。

它负责将图数据转换为高性能、可交互的图形空间。

它不负责图谱语义、业务查询、实体治理和知识存储。

## 10.2 内部模块

### Renderer

负责 GPU 节点、边、标签和视觉效果绘制。

### Layout Engine

负责全局布局、社区布局、局部布局和增量布局。

### Spatial Index

负责视口查询、空间检索和快速命中检测。

### LOD Manager

负责根据缩放级别和视觉预算切换不同表达层次。

### Interaction Engine

负责拾取、拖动、缩放、选择、路径高亮和节点展开等交互。

### Graph Adapter

负责将标准 Graph Data Model 转换为引擎内部的高性能数据结构。

## 10.3 技术路线

初始技术建议：

| 模块 | 技术方向 |
|---|---|
| 开发语言 | TypeScript |
| 图形渲染 | WebGL2 |
| GPU 计算 | WebGPU 渐进增强 |
| 数据结构 | TypedArray |
| 并行计算 | Web Worker |
| 空间索引 | Flatbush / RBush |
| 文字渲染 | SDF / Glyph Atlas |
| 布局算法 | ForceAtlas2 / Barnes-Hut / 分层布局 |
| 数据传输 | 二进制协议 / Arrow |
| UI 框架 | React + TypeScript |

技术选型最终以性能基准测试为准。

## 10.4 性能设计原则

1. 节点和边采用批量 GPU 绘制。
2. 避免每个节点创建独立 DOM。
3. 主线程不承担大规模布局计算。
4. 采用视口裁剪和 LOD。
5. 采用增量数据更新。
6. 采用空间索引进行节点拾取。
7. 对边采用聚合和必要的 Edge Bundling。
8. 支持服务端视口数据加载。
9. 布局坐标支持持久化。
10. 不因为新增少量节点而重新计算整个图谱布局。

## 10.5 大规模展示策略

建议分阶段建立性能基线：

| 基准 | 节点 | 边 |
|---|---:|---:|
| 基础 | 10 万 | 50 万 |
| 进阶 | 100 万 | 500 万 |
| 压力 | 500 万 | 2500 万 |

这些是系统需要验证的规模档位，不意味着每个档位都必须在浏览器中一次性绘制全部数据。

全局概览依靠聚合数据，局部探索依靠视口数据和增量加载。

---

# 十一、系统数据架构与数据所有权

这是 InsGraph 与可选内容来源（尤其 CoreKG）协同设计中最重要的部分。

必须明确谁负责产生数据、谁负责管理数据、谁负责计算数据，以及谁负责保存展示状态。

## 11.1 数据所有权

| 数据对象 | 权威管理方 | 说明 |
|---|---|---|
| 原始文件 | CoreKG | 文件生命周期和访问权限 |
| Document | CoreKG | 文档元数据与版本 |
| Document IR | CoreKG | 文档解析与结构化内容 |
| Passage | CoreKG | 内容切分与定位 |
| 内容索引 | CoreKG | 全文、向量、混合检索 |
| 原始来源证据 | CoreKG | 来源、内容位置和原文引用 |
| Entity | InsGraph | 实体身份与语义 |
| Relation | InsGraph | 关系定义与生命周期 |
| Fact | InsGraph | 事实陈述与有效性 |
| Event | InsGraph | 事件语义与参与对象 |
| Entity Resolution | InsGraph | 实体匹配与消歧结果 |
| Graph Governance | InsGraph | 审核、发布、冲突和归档 |
| Discovery Result | InsGraph | 关系发现及分析候选结果 |
| Graph Analysis Result | InsGraph | 图计算结果和计算记录 |
| Graph Layout | InsGraph | 全局与局部布局数据 |
| Exploration State | InsGraph | 用户探索视图与状态 |
| Rendering Buffer | Graph Engine | 浏览器运行时数据，不作为权威知识 |

特别说明：

CoreKG 中不得存在另一套权威 Entity/Relation 实现；如需图谱增强，只能通过公开接口消费 InsGraph 提供的查询结果、图谱上下文或面向检索的派生投影，正式语义对象的生命周期和治理责任属于 InsGraph。

CoreKG 中如果存在图谱投影或检索索引，应明确其属于消费侧派生数据，可删除重建，而不是另一套独立的权威实体关系库。

独立部署或接入其他来源时，内容与来源证据由对应来源系统负责，InsGraph 仍只保存 `EvidenceReference` 与自身语义数据。

## 11.2 Evidence 数据契约

Evidence 是两个产品之间最重要的数据契约。

建议采用引用模式：

```typescript
interface EvidenceReference {
  id: string;

  sourceType: string;
  sourceId: string;

  documentId?: string;
  documentVersion?: string;

  irId?: string;
  passageId?: string;

  location?: {
    page?: number;
    startOffset?: number;
    endOffset?: number;
    blockId?: string;
  };

  sourceTimestamp?: string;
}
```

接入 CoreKG 时，实际结构以 CoreKG IR 和 Passage 的最终数据契约及集成契约为准。

InsGraph 不保存另一份原始文档，而是保存 EvidenceReference，并通过来源系统公开 API（如 CoreKG API）获取授权范围内的内容。

## 11.3 核心数据流

### 数据进入

下图以 CoreKG 作为可选内容来源为例；其他来源通过对应 Source Adapter 进入同一 Graph Ingestion 流程。

```text
External Source
      ↓
CoreKG
      ↓
File / Document
      ↓
Parsing
      ↓
Document IR
      ↓
Passage
      ↓
CoreKG Event / API
      ↓
InsGraph Extraction
      ↓
Candidate Graph Objects
      ↓
Entity Resolution
      ↓
Governance
      ↓
Published Graph
```

### 知识检索

```text
User / Agent
      ↓
CoreKG Retrieval
      ↓
Document / Passage
      ↓
Evidence
      ↓
InsGraph Graph Query
      ↓
Entity / Relation / Fact / Event
      ↓
Combined Knowledge Context
```

### 图谱分析

```text
Published Graph
      ↓
Graph Computing
      ↓
Analysis Result
      ↓
Visualization Projection
      ↓
Graph Engine
      ↓
Graph Explorer
```

### 发现新知识

```text
Published Graph
      ↓
Graph Discovery
      ↓
Candidate Relations
      ↓
Evidence Verification
      ↓
Governance
      ↓
Published Graph
```

---

# 十二、系统接口与协作机制

## 12.1 CoreKG → InsGraph（可选集成）

CoreKG 提供：

- Document 查询
- Document IR 获取
- Passage 查询
- 来源信息查询
- Evidence 内容定位
- 文档版本信息
- 文档变更事件
- 删除和归档事件
- 权限上下文校验

CoreKG 是 InsGraph 的可选内容来源；InsGraph 通过 CoreKG Source Adapter 消费这些公开能力，不硬依赖 CoreKG 内容模型，也不访问 CoreKG 内部实现或数据库。

## 12.2 InsGraph → CoreKG（可选集成）

InsGraph 可以向 CoreKG 提供：

- 已治理实体的语义引用
- 关系和事实查询结果
- 图谱关联上下文
- 实体与文档之间的关联
- 可供检索系统使用的图谱投影

CoreKG 侧可以通过 InsGraph Integration Adapter 消费这些结果，丰富知识检索与上下文构建，但不接管 InsGraph 的语义治理，也不直接读取 InsGraph 数据库或内部领域模块。

## 12.3 Agent → CoreKG / InsGraph

Agent 可以分别调用：

CoreKG：

- 文件读取
- 文档查询
- 内容检索
- Passage 获取
- 知识上下文构建
- 文件与知识管理

InsGraph：

- 实体搜索
- 关系查询
- 路径探索
- 图谱分析
- 关系发现
- 图谱解释
- 证据追溯

Agent 可以在客户端或其他执行环境运行，通过 Capability API 与服务端协作。

服务端不需要承担 Agent 的全部推理和编排逻辑。

但权限校验、数据访问、事务、幂等、审计和知识生命周期仍必须由服务端负责。

## 12.4 事件与任务机制

采用 Outbox + Jobs 的可靠异步处理模式。

跨产品协作：

- 不允许跨数据库事务。
- 不允许直接修改对方数据库。
- 不依赖内存事件实现跨服务可靠通知。
- 通过稳定事件契约传递状态变化。
- 通过幂等消费者避免重复处理。
- 通过任务记录支持重试和恢复。
- 对删除、归档和版本变化建立明确处理规则。

共享 TypeScript Worker 基础设施可以复用，但 CoreKG 与 InsGraph 的任务定义、领域逻辑、任务队列和任务生命周期必须隔离。

---

# 十三、关键非功能能力

## 13.1 多租户与权限

InsGraph 权限边界为自有的 Organization → Workspace → GraphScope；认证通过适配器接入现有基础认证能力。接入 CoreKG 时，KnowledgeSpace 仅作为外部内容范围通过 GraphSourceBinding 关联 GraphScope，不自动成为权限父级或继承权限；证据原文读取由来源系统逐条校验。

需要覆盖：

- 图谱读取权限
- 实体读取权限
- 关系读取权限
- 证据读取权限
- 图计算权限
- 分析结果权限
- 候选知识审核权限
- 知识发布权限
- 探索视图分享权限

不能只在图查询入口校验一次权限，然后将未经授权的数据放进全局聚合缓存。

缓存、预计算、视口加载和分析结果都必须保留授权边界。

## 13.2 版本与一致性

需要明确：

- 实体版本
- 关系版本
- 事实版本
- 本体版本
- 图谱快照版本
- 分析任务版本
- 布局版本

分析结果应记录其对应的图谱数据版本，避免图谱更新后继续把旧结果当成当前结果。

## 13.3 审计与可追溯

所有重要知识操作都应具备：

- 操作者
- 操作时间
- 操作对象
- 原始值
- 新值
- 操作原因
- 关联任务
- 审核记录

## 13.4 可观测性

至少监控：

- 抽取任务成功率
- 实体消歧准确率
- 关系抽取准确率
- 待审核知识数量
- 图查询延迟
- 图计算任务耗时
- 发现结果验证率
- 图谱数据增长情况
- 视口查询延迟
- 前端帧率
- 前端内存占用
- 图布局计算耗时

---

# 十四、产品建设优先级

InsGraph 不应在初期同时建设全部能力。

建议采用以真实知识闭环为中心的分阶段建设。

## Phase 0：架构与数据契约

目标：确定 InsGraph 与 CoreKG 的边界和协作机制。

工作内容：

- 确定 Entity / Relation / Fact / Event 模型
- 确定 Evidence Reference
- 确定 Ontology 基础模型
- 确定实体和关系生命周期
- 确定 CoreKG API 契约
- 确定事件契约
- 确定权限上下文
- 确定任务与审计机制
- 确定图查询基础接口

验收标准：

CoreKG 和 InsGraph 可以在不共享数据库的情况下完成一次完整的数据协作。

## Phase 1：Graph Ingestion + Semantics + Governance

目标：形成可靠的图知识生产和治理闭环。

工作内容：

- IR / Passage 消费
- Entity Extraction
- Relation Extraction
- Fact Extraction
- Event Extraction
- Evidence 关联
- 实体消歧
- 候选知识管理
- 审核与发布
- 实体关系查询
- 版本与审计

验收标准：

从真实文档中能够产生带证据的候选图知识，经过消歧和治理后，形成可查询、可追溯的正式知识网络。

这是 InsGraph 最优先的业务闭环。

## Phase 2：Graph Computing + Graph Explorer

目标：让图谱从可管理的数据变成可探索、可分析的知识网络。

工作内容：

- 图遍历
- 多跳查询
- 路径分析
- 基础社区发现
- 中心性计算
- Graph Engine
- GPU 渲染
- LOD
- 全局与局部布局
- 邻居展开
- 搜索定位
- 证据查看

验收标准：

用户能够从一个实体出发，在大规模知识网络中进行流畅探索，并理解实体之间的结构关系和证据来源。

## Phase 3：Graph Discovery + Graph Intelligence

目标：从被动查询走向主动分析和知识发现。

工作内容：

- 关系候选发现
- 跨社区关联
- 结构模式发现
- 自然语言图查询
- AI 分析规划
- 结果解释
- 智能探索
- 发现结果治理闭环

验收标准：

用户能够提出复杂分析问题，系统通过真实图查询和计算给出可解释、有证据的结果，并能将经过验证的新知识纳入图谱。

## Phase 4：Graph Evolution

目标：实现知识网络的持续演化管理和分析。

工作内容：

- 图谱快照
- 图谱版本对比
- 社区演化
- 结构变化分析
- 实体关系生命周期分析
- 时间维度图谱
- 历史状态查询
- 知识演化报告

验收标准：

用户不仅能够理解当前知识网络，还能分析它如何形成、变化和演进。

---

# 十五、首期范围与明确非目标

首期不追求建设完整的图智能平台。

必须优先完成：

1. CoreKG 与 InsGraph 的数据契约。
2. Entity / Relation / Fact / Event 基础模型。
3. Evidence 关联机制。
4. 图知识抽取流程。
5. 实体消歧。
6. 候选知识治理。
7. 正式知识发布。
8. 基础图查询与路径查询。
9. Graph Explorer 基础能力。
10. Graph Engine 技术验证。

首期暂不要求：

- 完整的自动知识推理系统。
- 全自动关系发现。
- 全量时间图谱。
- 所有高级图算法。
- 完整的三维图谱展示。
- 所有节点同时绘制。
- 独立的通用图数据库产品。
- 独立的 Agent 运行时。
- 全行业完整本体库。

非目标不是永久不做，而是避免首期范围失控。

---

# 十六、产品成功指标

InsGraph 应以知识质量、分析价值和探索效率衡量，而不是单纯统计节点和关系数量。

## 16.1 知识生产指标

- 实体抽取准确率
- 关系抽取准确率
- 事实抽取准确率
- 实体消歧准确率
- 重复实体比例
- 证据覆盖率
- 知识审核通过率
- 知识冲突处理效率

## 16.2 图计算指标

- 图查询延迟
- 多跳查询完成率
- 路径搜索成功率
- 社区发现质量
- 分析任务成功率
- 计算结果可复现率

## 16.3 发现能力指标

- 候选关系验证率
- 有效新关系发现数量
- 跨社区有效关联发现率
- 发现结果证据完整率

## 16.4 可视化指标

- 目标规模下的交互帧率
- 首屏可交互时间
- 视口数据加载时间
- 节点定位响应时间
- 邻居展开响应时间
- 浏览器内存占用
- 布局稳定性

## 16.5 产品价值指标

- 用户完成复杂关系探索的时间
- 通过 InsGraph 发现的有效关联数量
- 分析结果被业务采用的比例
- 用户保存和复用的探索视图数量

---

# 十七、最终架构决策

InsGraph 的最终产品形态由以下几个部分组成：

**一、Graph Domain**

拥有实体、关系、事实、事件、本体、证据关联和知识治理的完整语义模型。

**二、Graph Processing**

拥有抽取、消歧、冲突处理、审核、发布和图知识加工流程。

**三、Graph Computing**

拥有图查询、图遍历、路径分析、社区分析和网络结构计算能力。

**四、Graph Discovery**

拥有潜在关系发现、结构模式识别、异常检测和发现结果管理能力。

**五、Graph Intelligence**

拥有自然语言图查询、分析规划、结果解释和 AI 辅助探索能力。

**六、Graph Explorer**

拥有大规模图谱展示、全局与局部探索、节点交互和分析可视化能力。

**七、Graph Engine**

作为 Graph Explorer 的独立技术内核，负责布局、GPU 渲染、空间索引、LOD 和交互。

---

# 十八、最终总结

CoreKG 与 InsGraph 是两个独立产品，可组合构成 Singer 的知识基础设施；产品组合层可集成，领域、工程、运行和数据层保持独立。

CoreKG 负责理解内容、加工知识、管理文档、建立索引和提供知识检索。

InsGraph 负责从内容中提取实体、关系、事实和事件，建立可信的语义网络，并对知识网络进行计算、分析、发现和探索。

Graph Engine 作为 InsGraph 的技术内核，负责让复杂知识网络能够被高性能、优雅地展示和交互。

三者形成明确分工：

- CoreKG：让知识能够被组织、管理、检索和使用。
- InsGraph：让知识之间的联系能够被建立、治理、理解、分析和发现。
- Graph Engine：让大规模知识网络能够被直观、流畅地探索。

**CoreKG 解决内容如何转化为可使用的知识，InsGraph 解决知识如何形成可信的关系网络，以及如何从这个网络中发现新的价值。**

这应当成为 InsGraph 后续产品设计、架构设计和研发规划的长期基线。
