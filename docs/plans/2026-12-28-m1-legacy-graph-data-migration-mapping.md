# 旧 CoreKG 图谱数据 → InsGraph 新模型迁移映射（M1-C 依据）

- 日期：2026-12-28
- 状态：现行设计（M1 启动前置设计交付物；M1-C 实现与验收的唯一映射依据）
- 依据：`docs/decisions/2026-12-28-m1-prerequisites-decisions.md` §2、`docs/plans/2026-12-28-corekg-graph-migration-manifest.md`、`docs/design/V1.0_领域模型规范.md`、`docs/design/V1.0_图存储架构.md`、`docs/design/V1.0_CoreKG集成契约.md`、`docs/design/V1.0_集成数据契约.md`
- 核查基线：corekg `292a18e44`（旧图谱阶段 0–3 完成并冻结）
- 核查来源（真实文件/真实库，不按文档推测）：
  - corekg 迁移文件：`v3.0_0001`、`v3.0_0006`、`v3.0_0009`、`v3.1_0001`、`v3.1_0002`、`v3.1_0003__create_graphs`、`v3.1_0004`、`v3.1_0005`、`v3.2_0003`、`v3.2_0004`、`v3.5_0004`、`v3.5_0006`、`v3.5_0009`、`v3.5_0010`、`v3.6_0002`–`v3.6_0012`；
  - corekg 旧 `packages/modules/semantic` 真实实现与 `packages/modules/evidence`、`packages/modules/permission` 相关实现；
  - 真实 PostgreSQL 库实测表列/约束/索引（`corekg_v3_semtest` 等，schema 为 `uploadsvc_*`）；最新阶段列同时以 `v3.6_0004`–`v3.6_0012` 迁移 SQL 为准（实测库只应用到 `v3.6_0003`）。
- 原则：业务能力继承、领域模型重新落地、数据结构按新架构重建；旧库只作为只读迁移来源；不做直接复制/旧表兼容层/跨库外键；核对前不删除旧数据。

## 1. 范围与批次边界

| 数据域 | 旧表（真实结构） | 归属批次 | M1 处置 |
| --- | --- | --- | --- |
| 组织/空间/图容器 | `organizations`、`namespaces`、`knowledge_graphs` | M1-A/迁移前置 | 映射到 `organizations`、`workspaces`、`graph_scopes`、`graph_scope_versions`；`knowledge_graphs` 1:1 映射到 `graph_scopes` |
| 本体 | `ontology_families`、`ontologies`、`ontology_classes`、`ontology_properties`、`ontology_relations`、`ontology_rules`、`ontology_effective_versions`、`ontology_effective_version_members`、`graph_ontology_binding_events` | M1 | 迁移版本化本体成员、重建/核对 EOV、迁移绑定历史 |
| 语义对象 | `entities`、`entity_aliases`、`relations`、`facts`、`fact_values`、`events` | M1 | 全量迁移到新模型；typed value 改为 `fact_participants`；事件主体改为 `event_participants` |
| 修订 | `fact_revisions`、`event_revisions` | M1 | 迁移修订并归一化 `change_kind`；为 Entity/Relation 合成基线修订 |
| 消歧 | `resolution_candidates`（含 `v3.6_0005` 治理列） | M1 | 迁移为新模型 `resolution_candidates` |
| 合并/拆分/撤销 | `entity_operations`、`entity_operation_changes`、`entity_merges`、`entity_splits` | M1 | 统一进新 `entity_operations` / `entity_operation_changes` / `idempotency_keys`；旧审计配对去重 |
| 证据 | `evidences`（仅被图谱对象引用的行）、`evidence_links`（仅 entity/relation/fact/event 目标） | M1（引用）/ M3（内容 API） | 迁移为 `evidence_references` + 四张同 Scope 关联表；不迁 `content`；passage 链接留在 CoreKG |
| 发布审计 | `publish_records`（含 `v3.6_0011` 列） | M1（审计迁移） | 迁移账本；旧快照原样保留并标记，恢复能力归 M2 校验/改造 |
| 搜索派生 | `graph_search_vectors`（条件 pgvector）、trgm/向量索引 | M1-B/索引重建 | 不迁移向量；按新权威数据重建派生索引 |
| 权限 | `resource_acl`（图谱对象行） | M1 迁移前置/ACL 配置 | 映射可表示的 allow/deny；不可表示主体/API Key/部门列问题清单；默认不放权 |
| 抽取与治理 | `extraction_runs`、`extraction_run_blocks`、`candidates`、`candidate_edits`、`candidate_publications`、`review_tasks` | M2 | M1 不迁移，旧库保留供 M2 迁移 |
| CoreKG 内容 | `documents`、`document_versions`、`passages`、`sources`、`evidences.content`、passage 的 `evidence_links` | CoreKG 永久保留 | 只读取公开 ID/版本 ID 作为 `EvidenceReference` 外部定位；不复制正文 |

## 2. 全局映射规则

### 2.1 范围映射（namespace → GraphScope）

- 旧 `knowledge_graphs` 经 `v3.2_0004` 后唯一归属 `namespace_id`（`uk_knowledge_graphs_namespace`），且 `ontology_id` 唯一（`uk_knowledge_graphs_ontology`）。
- 旧语义表（`entities`/`entity_aliases`/`relations`/`facts`/`events`/`resolution_candidates`/`entity_operations`/`publish_records`/`extraction_*`/`candidates`/`review_tasks`）在 `v3.2_0004` 后统一带 `namespace_id`，不带 `graph_id`。因此迁移以 `namespace_id` 为关联键：
  - 每条语义行的 `graph_scope_id` = `knowledge_graphs.namespace_id = row.namespace_id` 所对应的新 GraphScope；
  - 每个旧 `knowledge_graphs` 1:1 创建一个新 `graph_scopes`；`org_id` = 旧 `org_id` 映射；`workspace_id` = 该旧 org 的 InsGraph 默认 workspace；
  - **禁止一个 namespace 对应多个 Scope，也禁止把两个 namespace 静默合并为一个 Scope**。若旧 data 存在语义行但其 namespace 没有 `knowledge_graphs`，预检默认 **阻断（blocking）**；只有运维在迁移配置中显式声明 `namespace_id → 新建 GraphScope` 时才可继续（仍为一 namespace 一 Scope），并写入迁移账本。
- 旧 `organizations` → InsGraph `organizations`（保留 `public_id` 与名称/状态/时间）；每个被迁移组织自动创建一个 InsGraph 默认 workspace（固定名 `legacy-default`，`created_by` 为迁移系统主体），旧 GraphScope 全部挂在该 workspace 下（`workspace_id` 创建后不可变）。
- 旧 `knowledge_graphs` 字段映射到 `graph_scopes`：

| 旧 `knowledge_graphs` 列 | 新 `graph_scopes` | 规则 |
| --- | --- | --- |
| `id` / `public_id` | 新内部 id / `public_id` | 保留 `public_id`；记录旧→新 id 映射 |
| `org_id` | `org_id` | 经组织映射 |
| `namespace_id` | 无直接列（关系进入迁移账本与 `graph_source_bindings`） | Scope 与外部 namespace 的关系只作为外部来源绑定/迁移来源记录，不把 namespace 当权限父级 |
| `name` / `description` | `name` / `description` | 原样保留；默认 workspace 下名称去重由迁移校验处理 |
| `status` (`draft/active/archived`) | `status` (`draft/active/archived`) | 原样保留（保持旧可见性/写入语义） |
| `created_by` / `created_at` / `updated_at` | 同名审计列 | 操作者映射为 InsGraph principal |
| `prevent_self_review` / `require_reviewer_role` | `prevent_self_review` / `require_reviewer_role`（`manager/owner`） | 原样保留到 Scope 治理配置列（M1-A 建列，M2 审核流程使用） |
| `ontology_id` | 初始绑定中的本地本体版本 | 映射到 `ontology_versions`；预检要求对应旧本体存在 |
| `ontology_binding_id` | 当前 EOV / 绑定投影 | 经旧 EOV→新 EOV 映射；与 `graph_ontology_binding_events` 最新事件一致；否则预检阻断 |

- 新 `graph_scope_versions` 初始 `current_version`：迁移完成后首个版本定为 `1`（迁移导入是一个 Scope 的正式语义初始化；历史版本号不迁移）；后续正式写入单调递增。

### 2.2 标识与映射账本

- 所有新表内部主键为新 `bigint`；旧 bigint 不直接作为新主键（避免序列冲突与跨库耦合）。
- 迁移对象保留旧 `public_id`（12 位 base62，旧表均满足），以便外部定位与迁移前后对比；若目标库已有相同 `public_id` 或旧值非法，预检阻断。新合成行（如新冲突记录、新关系/事实参与方、新 ACL 等）使用新 `public_id` 或内部 id。
- 所有旧→新映射写入独立 schema `insgraph_migration` 的 `legacy_id_map`（不在领域 schema 建兼容表、不让领域表外键引用它；切换验证+宽限期后删除）：
  `source_table, source_id, source_public_id, target_table, target_id, target_public_id`。同一旧 `evidence_links.id` 映射到四张关联表之一时同时记录 `target_table`。

### 2.3 操作者（CoreKG 用户 → InsGraph Principal）

- 旧数据所有 `created_by`/`updated_by`/`merged_by`/`operator`/`actor_id`/`published_by`/`changed_by`/`decided_by` 均引用 CoreKG `users(id)`（或 API Key/系统标识）。
- 预检收集所有被引用旧用户，在目标 InsGraph 为对应组织创建 `principals`（`kind='user'`）与 `principal_identities`（`provider='corekg'`、`external_subject='user:<旧 users.public_id>'`），只保留显示名/外键映射，不复制邮箱密码或认证材料；旧 `actor_type='api_key'` 映射为 `kind='service'` 主体（外部主题 `corekg:api_key:<旧 id>`），`system` 映射为组织系统主体（`kind='system'`）。空操作者保留 NULL（若新列可空）或使用迁移系统主体并在账本记录；不得伪造为真实用户。
- 这些 principal 仅用于审计引用；未通过认证适配器绑定前不能登录。

### 2.4 可见性与 ACL

- `visibility`：旧 `space` → 新 `default`；旧 `restricted` → 新 `restricted`。
- 新 ACL 为 InsGraph 自管模型：`graph_scope_members(scope_id, principal_id, role owner|manager|editor|viewer)` + `object_acl_grants(resource_kind, resource_id, subject_kind principal|organization, subject_id, action='read', effect allow|deny, expires_at)`。
- 旧 `resource_acl` 仅迁移 `resource_type ∈ entity|relation|fact|event` 且 `resource_id` 映射存在的行：
  - `subject_type='user'` → 新 principal；`'company'` → 对应组织主体；`'department'`/`'api_key'` 在 M1 无对等主体，**不静默扩权**，进入预检问题清单，由运维在迁移配置中改成具体 principal 或显式放弃（放弃需审批并记录）；
  - `effect='allow'` → allow 授权；`effect='deny'` → deny 授权；`action='read'` 才迁移，其他动作记录为不迁移问题；
  - `expires_at` 保留；`resource_type` 不在四类图谱对象中的行不归 M1（留在 CoreKG/审计清单）。
- 旧 `role_bindings`/`role_permissions`/`api_key_scopes` 不是 InsGraph 权限真源：迁移不自动授予 Scope 角色。运维必须为每个迁移 Scope 显式提供初始 `graph_scope_members`（至少一个 owner）并经审批；未提供时该 Scope 对非系统主体默认不可读（fail-closed）。旧 `deny` 与 `restricted` 语义保留。
- API Key 认证与细粒度主体扩展留给认证适配器/后续版本，M1 不复制 CoreKG API Key 表。

### 2.5 生命周期与领域状态映射

新模型 `lifecycle_status` 只有 `candidate | pending_review | published | rejected | archived`；Entity 另有 `canonical_state ∈ active | merged | deprecated`（仅 published 实体使用）。

| 旧状态（entities/relations/facts/events） | 新 `lifecycle_status` | Entity `canonical_state` | 说明 |
| --- | --- | --- | --- |
| `proposed` | `candidate` | NULL | 候选，默认查询不可见（候选模式可查） |
| `reviewing` | `pending_review` | NULL | 进入审核 |
| `verified` | `pending_review` | NULL | 新模型无独立 verified；仍属未发布前审核态，旧值写入迁移账本/报告 |
| `published`、`active`（Entity 的 `v3.6_0002` 归一化值） | `published` | `active` | 两者均为旧“正式存活”语义；统一为 published + active |
| `rejected` | `rejected` | NULL | 保留原因/审计 |
| `conflicted` | `pending_review` | NULL | 在 `knowledge_conflicts` 新建 `status='open'`、`conflict_type='legacy_conflicted_status'` 记录（`target_a`=该对象，`target_b` NULL，`resolution` NULL）；旧状态记入账本；不把冲突对象当正式知识静默放行 |
| `deprecated`（Entity） | `published` | `deprecated` | 实体以 published + canonical_state deprecated 表达废弃；默认查询按领域规则过滤 |
| `deprecated`（Relation/Fact/Event） | `archived` | 不适用 | 历史保留、默认查询不可见；当前修订/字段按 deprecate 语义保留 |
| `merged`（Entity） | `published` | `merged` | 必须 `merged_into` 非空，且指向同 Scope 的 canonical Entity；旧链压平为直接 canonical（预检检测环/悬空/跨 Scope 并阻断） |

- Relation/Fact/Event 不允许 `canonical_state`；`merged` 只可能出现在 Entity（旧约束亦仅 Entity 有 `merged_into`）。
- 旧 `entities.status='published'` 在已应用 `v3.6_0002` 的库中已变为 `active`；迁移同时兼容尚未归一化的旧库（两者都按上表处理）。
- `properties`/`qualifiers` 等 JSONB：若旧值无 `schema_version`，包装/补入 `schema_version: 1`（保留全部旧键；已有 `schema_version` 则校验为支持版本）。**不把核心查询字段只放进 JSONB**；旧 `properties` 原样作为扩展属性。

### 2.6 版本与双时态

- 旧 `version` 是乐观锁计数，不等于历史修订数量；**仍保留为新对象 `version`**（与旧操作变更集的 before/after version 对齐，便于撤销/重放）；新修订版本号与旧修订/主表对齐（见 §4.6）。
- 时间区间统一左闭右开 `[start, end)`；旧 `valid_from/valid_to` 已是该语义（CHECK `valid_to IS NULL OR valid_to > valid_from`），直接保留。
- 记录时间 `recorded_at/superseded_at`：
  - 旧 Fact/Event 有 `recorded_at`，直接迁移到主表当前投影与修订；
  - 旧 Relation 无 `recorded_at`，以 `updated_at` 作为当前基线 `recorded_at`（最后一次已知状态变更时间），`superseded_at = NULL`；
  - 旧 Entity 无 `recorded_at`，Entity 基线修订 `recorded_at = updated_at`；
  - 旧 `superseded_at` 历史值原样保留；当前修订 `superseded_at IS NULL` 且每对象唯一。
- 旧 Entity/Relation 无修订历史：为每个对象合成**一条当前基线修订**（`superseded_at IS NULL`），`version = 旧 version`，`created_by = 旧 created_by`（或更新者规则见 §4.6），`change_kind` 由旧状态映射（正式/published/active→`publish`；候选/审核/拒绝→`create`；deprecated→`deprecate`；merged→`merge`；conflicted→`update` 并由 `knowledge_conflicts` 表达冲突）。不伪造旧版本之间的历史差异。

### 2.7 本体/EOV

- 旧 `ontologies` 是家族成员版本；旧 `ontology_families`（layer/org_id/name）映射为新 `ontology_families`（保留 platform/industry 的 `org_id NULL` 与 customer 的 `org_id`，唯一约束 `(layer, org_id, name) NULLS NOT DISTINCT`）。
- 旧本体状态映射：`draft→draft`；`active→draft`（旧默认可编辑未发布版本；旧 EOV 成员触发器本就只允许 published，映射后不进入生效绑定；转换记录入账本）；`published→published`；`archived→archived`。新 schema 对 `published/archived` 版本与子成员保持不可变触发器语义。
- 旧 `ontology_families.parent_family_id`（旧版本行上）→ 新 `ontology_families.parent_family_id`（家族级父链）；旧 `ontologies.ontology_family_id` → 新 `ontology_versions.family_id`。
- 旧 `ontology_classes`/`ontology_properties`/`ontology_relations`/`ontology_rules` → 新 `ontology_members`（`member_kind=class|property|relation|rule`，`key`，`schema JSONB`）：
  - `key` 取旧 `class_key`/`property_key`/`relation_key`；旧 `v3.6_0002` 已按 `lower(name)` 回填，若仍为 NULL → **预检阻断**，不静默造键；
  - `schema` 保留 `name`、`description`、父类逻辑键（由 `parent_id` 映射）、`type/required/enum_values`、`is_identifier`、方向/主体客体类键、`match_weight/excludes_matching`、`severity`、`expr_json` 等；
  - 旧 `ontology_rules.expr`（legacy 文本）不迁移为有效规则：有 `expr_json` 才迁移为 rule member；`expr_json IS NULL` 且 `expr` 非空的规则进入**阻断**问题清单（必须人工改写为 DSL 后才能激活 EOV），不得静默删除或当作生效规则；
  - 旧 `ontology_classes.deprecated`（`v3.6_0008`）保留到 member schema/状态，供升级校验使用。
- 旧 `ontology_effective_versions`（`org_id/namespace_id/graph_id/content_hash/resolved_view`）→ 新不可变 EOV 快照：
  - 迁移在新模型中以已迁移的 ontology versions/members 按新解析规则重新生成 `resolved_view` 与 `content_hash`；旧 `resolved_view/content_hash` 仅存账本用于对比；
  - 语义对比必须覆盖 class/relation/property/rule 集合与关键约束；差异进入预检（阻断或经审批的显式差异说明）；不得直接复制旧 JSON 形状作为新权威；
  - `ontology_effective_version_members` 映射到新 EOV 成员锁定表（目标旧 ontology_version_id 经映射）；新 EOV 成员只允许引用 `published` 版本（历史已绑定后被 archived 的版本允许保留，按旧触发器语义）。
- 旧 `graph_ontology_binding_events`（`from_effective_version_id/to_effective_version_id/change_kind/actor_id/impact/created_at`）→ 新 `scope_ontology_bindings` 历史行：`change_kind` 保留 `initial|local_change|upgrade|rollback`；`effective_from = created_at`，`effective_to` = 下一条绑定 `created_at`（当前绑定为 NULL）；`status` 当前 active/历史 closed；`graph_scopes.ontology_binding_id` 指向当前绑定投影；同一事务保证投影与权威历史一致。旧 `knowledge_graphs.ontology_id` 映射的本地版本应出现在初始绑定成员中。

### 2.8 搜索派生数据

- 旧 `graph_search_vectors`（`org_id/namespace_id/target_type/target_id/target_public_id/target_version/content_hash/model_profile_id/embedding/status/indexed_at/updated_at`）与派生向量/trgm/索引**不迁移**。
- M1-C 完成权威数据迁移与对账后，由 M1-B 的索引重建服务从新库权威数据重建 `search_index_entries` 与条件启用 `graph_search_vectors`；旧向量表行数/覆盖仅保存在迁移报告，不作为新库数据。
- 旧 `model_profile_id` 引用 CoreKG `model_profiles`，新库不建跨产品 FK；重建时使用 InsGraph 配置的嵌入模型适配器（或标记待重建）。

## 3. 逐表映射

### 3.1 组织、Workspace 与范围

| 新表 | 来源 | 映射要点 |
| --- | --- | --- |
| `organizations` | 旧 `organizations` | 保留 `public_id`、`name`、`status`、时间；只迁移存在图谱数据（`knowledge_graphs` 或有语义行）的组织，或按运维配置迁移全部图谱相关组织 |
| `workspaces` | 无直接旧表 | 每个迁移组织创建一个 `legacy-default` workspace（唯一名称由迁移程序保证；记录旧 org→workspace 映射）；不复制旧 `knowledge_spaces`/`departments` 为 workspace |
| `principals` / `principal_identities` | 旧 `users`（被引用子集） | 见 §2.3；保留 `public_id` 作为 principal `public_id`（若不冲突），外部身份 `provider='corekg'` |
| `graph_scopes` | 旧 `knowledge_graphs` | 见 §2.1；Scope 对外 `public_id` 保留旧 `knowledge_graphs.public_id`；`status` 保留；治理配置列保留 |
| `graph_scope_versions` | 无直接旧表 | 每个迁移 Scope 初始化 `current_version = 1` |
| `graph_scope_members` / `object_acl_grants` | 运维配置 + 旧 `resource_acl`（映射子集） | 见 §2.4；默认 fail-closed，不复制旧角色体系 |

### 3.2 Entity 与 Alias

**旧 `entities` 真实列**：`id, public_id, org_id, namespace_id, class_id, canonical_name, normalized_name, properties, visibility(space|restricted), merged_into, version, status, confidence, created_by, created_at, updated_at, effective_ontology_version_id, class_key`。
**旧约束**：`uk_entities_public_id`；`uk_entities_namespace_class_name(namespace_id,class_id,normalized_name) WHERE merged_into IS NULL`；`ck_entities_status`（含 `active/merged`）；`ck_entities_merged ((status='merged')=(merged_into IS NOT NULL))`；`fk_entities_effective_ontology_version`。

| 新 `entities` 列 | 旧来源/规则 |
| --- | --- |
| `id` / `public_id` | 新 bigint / 保留旧 `public_id` |
| `org_id` / `workspace_id` / `graph_scope_id` | 由旧 `org_id` 与 `namespace_id` 经 §2.1 推导；三者创建后不可变 |
| `class_key` | 旧 `class_key`；若 NULL 从 `ontology_classes.class_key` 解析（预检要求非空） |
| `effective_ontology_version_id` | 旧 EOV 经映射到新 EOV；旧值为 NULL：非正式状态保留 NULL；正式状态（published/active/merged/deprecated）**预检阻断或运维显式重校验后绑定**，不得静默填当前 EOV |
| `canonical_name` / `normalized_name` | 原样保留（归一化规则单点定义；同名不建唯一约束） |
| `properties` | 旧 JSONB 保留，补 `schema_version: 1`（如缺） |
| `visibility` | `space→default`，`restricted→restricted` |
| `version` | 保留旧 `version` |
| `status`（旧） | 按 §2.5 映射到 `lifecycle_status` + `canonical_state` |
| `merged_into` | 旧 bigint → 新 Entity id；链压平为直接 canonical（同 Scope），环/悬空/跨 Scope 阻断 |
| `confidence` | 原样保留 |
| `created_by/created_at/updated_at` | 操作者映射；时间原样 |
| 唯一性/索引 | 旧 `(namespace_id,class_id,normalized_name) WHERE merged_into IS NULL` 唯一约束**不再保留**；新库建普通复合索引 `(graph_scope_id, canonical_name)/(graph_scope_id, normalized_name)` 及 trgm 派生索引（如重建）；`(graph_scope_id, lifecycle_status)` 权限索引 |

**旧 `entity_aliases` 真实列**：`id, public_id, org_id, namespace_id, entity_id, alias, normalized_alias, source, created_at`；旧唯一 `(namespace_id, normalized_alias)`。

| 新 `entity_aliases` 列 | 映射 |
| --- | --- |
| `id/public_id` | 新 id / 保留旧 `public_id` |
| 作用域列 | 由 `namespace_id`/`org_id` 推导 |
| `entity_id` | 旧 entity 映射到新 id；若旧别名指向 `merged` 实体，按当前引用语义迁移到压平后 canonical（记录变更），预检报告 |
| `alias` / `normalized_alias` / `source` | 原样保留 |
| `status` | 旧无此列，初始为 `active` |
| `created_at` | 原样保留 |
| 索引 | 新 `(graph_scope_id, normalized_alias)` 为**非唯一**复合索引；旧唯一约束不迁移 |

### 3.3 Relation

**旧 `relations` 真实列**：`id, public_id, org_id, namespace_id, subject_id, relation_type_id, object_id, properties, valid_from, valid_to, confidence, visibility, version, status, created_by, created_at, updated_at, effective_ontology_version_id, relation_key`。
**旧约束**：`ck_relations_valid`、`ck_relations_distinct(subject_id<>object_id)`、`ck_relations_visibility`、`ck_relations_status`；无逻辑键/时间排他约束。

| 新 `relations` 列 | 映射 |
| --- | --- |
| `id/public_id` | 新 id / 保留旧 `public_id` |
| 作用域列 | 由 `namespace_id`/`org_id` 推导 |
| `subject_id` / `object_id` | 旧 id → 新 Entity id；预检要求同 Scope 且存在；保留 subject<>object（新约束还应阻止与自身合并后的自环，冲突进入治理/阻断清单） |
| `predicate_key` | 旧 `relation_key`；若 NULL 从 `ontology_relations.relation_key` 解析（`v3.6_0002` 已回填）；仍 NULL → 预检阻断 |
| `logical_key` | 按新模型确定性算法：`sha256(canonical JSON of [graph_scope_id, subject_id, predicate_key, object_id, normalized_qualifier_key])`；旧关系无独立 qualifier 列，用规范空对象 `{}` 作为 qualifier 指纹，旧 `properties` 作为扩展属性保留 |
| `properties` | 旧 JSONB 保留，补 `schema_version: 1` |
| `valid_from/valid_to` | 原样保留（左闭右开，CHECK `valid_to > valid_from`） |
| `recorded_at/superseded_at` | 当前基线 `recorded_at = 旧 updated_at`；`superseded_at = NULL`（见 §2.6） |
| `confidence` / `visibility` / `version` | 原样 / `space→default` / 保留旧 `version` |
| `status` | 按 §2.5 映射到 `lifecycle_status`；无 `canonical_state` |
| 修订 | 合成一条当前基线 `relation_revisions`（§4.6） |
| 约束/索引 | 同 `logical_key` 的有效期区间 GiST 排他约束（新模型）；旧数据在迁移前必须做重叠检查：同 Scope+subject+predicate_key+object_id 且 `[valid_from,valid_to)` 重叠的行 → **阻断**（不静默去重/改期，输出冲突清单交人工治理）；建 `(graph_scope_id, subject_id, lifecycle_status)`、`(graph_scope_id, object_id, lifecycle_status)`、`(graph_scope_id, predicate_key, lifecycle_status)` 等索引 |

### 3.4 Fact、FactValue 与 FactParticipant

**旧 `facts` 真实列**：`id, public_id, org_id, namespace_id, subject_id, predicate, object_type(string|number|time|bool), object_value, valid_from, valid_to, recorded_at, confidence, visibility, status, created_by, created_at, updated_at, effective_ontology_version_id, property_key, property_id, version, updated_by`。
**旧 `fact_values` 真实列**：`fact_id PK, value_type, text_value, number_value, time_value, bool_value`，CHECK `ck_fact_values_exactly_one`。

| 新 `facts` 列 | 映射 |
| --- | --- |
| `id/public_id` | 新 id / 保留旧 `public_id` |
| 作用域列 | 由 `namespace_id`/`org_id` 推导 |
| `subject_id` | 旧 subject_id → 新 Entity id（同 Scope） |
| `predicate_key` | 旧 `property_key` 优先；为 NULL 时用旧 `predicate`（旧 `v3.6_0002` 已按 subject class property 回填 `property_key/property_id`）；预检要求非空并保留 `property_id` 映射到账本 |
| `qualifiers` | 旧无；新建 `{ "schema_version": 1 }` |
| `valid_from/valid_to` | 原样保留 |
| `recorded_at/superseded_at` | 旧 `recorded_at` 原样保留；当前 `superseded_at = NULL` |
| `confidence` / `visibility` / `version` | 原样 / `space→default` / 保留旧 `version` |
| `status` | 按 §2.5 映射到 `lifecycle_status` |
| `created_by/updated_by/created_at/updated_at` | 操作者映射；时间原样 |

**新 `fact_participants`（值和参与方的唯一权威）**：

- 每行旧 Fact 生成一条 literal participant：`role='object'`, `ordinal=0`, `participant_kind='literal'`, `entity_id=NULL`；
- `literal_type` = 旧 `fact_values.value_type`（若存在）或旧 `facts.object_type`（必须一致，否则阻断）；
- 值列按类型写入且**只写一个**：
  - `string` → `value_text`（`fact_values.text_value` 优先；否则旧 `facts.object_value`）；
  - `number` → `value_number`（`fact_values.number_value`；若缺失则由 `facts.object_value` 严格数值解析；解析失败阻断）；
  - `time` → `value_time`（`fact_values.time_value`；若缺失则由 `facts.object_value` 严格 ISO 时间解析；失败阻断）；
  - `bool` → `value_bool`（`fact_values.bool_value`；若缺失则由 `facts.object_value` 严格 `true/false` 解析；失败阻断）；
  - 旧模型没有 `json`；不发明 json 值；
- 检查旧 `facts.object_type` 与 `fact_values.value_type` 不一致、`fact_values` 值列违反 exactly-one、或旧行已无 `fact_values` 但 `object_value` 无法解析 → **预检阻断**；
- 新 `facts` 主表**不再重复存值列**；旧 `facts.object_value`/`object_type` 只保留在迁移账本/报告（不迁入主表）。
- 修订迁移见 §4.6（旧修订的 `object_value/value` 转为修订快照内的 literal participant/typed value）。

### 3.5 Event、EventParticipant 与 EventFactLink

**旧 `events` 真实列**：`id, public_id, org_id, namespace_id, event_type, subject_id, occurred_at, recorded_at, properties, confidence, visibility, status, created_by, created_at, updated_at, effective_ontology_version_id, version, updated_by`。

| 新 `events` 列 | 映射 |
| --- | --- |
| `id/public_id` | 新 id / 保留旧 `public_id` |
| 作用域列 | 由 `namespace_id`/`org_id` 推导 |
| `event_type` | 原样保留 |
| `occurred_at` | 旧点时间 `occurred_at`；旧模型只有点事件：映射为 `occurred_at = 旧值, occurred_from = NULL, occurred_to = NULL`（点事件语义） |
| `properties` | 旧 JSONB 保留，补 `schema_version: 1` |
| `confidence` / `visibility` / `version` | 原样 / `space→default` / 保留旧 `version` |
| `recorded_at/superseded_at` | 旧 `recorded_at` 保留；当前 `superseded_at=NULL` |
| `status` | 按 §2.5 映射 |
| `created_by/updated_by/created_at/updated_at` | 操作者映射；时间原样 |
| `event_participants` | 每行旧 Event 生成一条 `role='subject'`, `ordinal=0`, `entity_id=映射后的旧 subject_id`；要求同 Scope、实体存在 |
| `event_fact_links` | 旧模型无事件-事实关联；迁移后为空（后续能力产生） |
| `event_revisions` | 旧 `event_revisions` 迁移，并包含 participants 快照（见 §4.6） |

### 3.6 Entity/Relation/Fact/Event 修订

**旧 `fact_revisions` 真实列**：`id, fact_id, version, org_id, namespace_id, subject_id, predicate, effective_ontology_version_id, property_key, property_id, object_type, object_value, value jsonb, valid_from, valid_to, recorded_at, superseded_at, change_kind(publish|update|deprecate|restore|conflict_mark), changed_by, reason, idempotency_key, created_at`；约束含 `(fact_id,version)` 唯一、当前 `superseded_at IS NULL` 唯一、记录区间 GiST 排他、`(fact_id,idempotency_key)` 唯一。
**旧 `event_revisions` 真实列**：`id, event_id, version, org_id, namespace_id, event_type, subject_id, effective_ontology_version_id, occurred_at, properties, recorded_at, superseded_at, change_kind(同上), changed_by, reason, idempotency_key, created_at`。

映射到新 `fact_revisions` / `event_revisions`（只追加、双时态、当前唯一）：

| 新修订字段 | 规则 |
| --- | --- |
| `fact_id` / `event_id` | 旧 id → 新对象 id |
| `version` | 原样保留；要求每对象版本唯一、与主表当前 `version` 一致（若不齐：以修订最大版本为准并预检报告，旧主表版本差异阻断，不静默改） |
| 作用域列 | 由旧 `namespace_id`/`org_id` 推导 |
| `subject_id` | 父对象 subject 映射（修订保留原始记录；注意合并后的历史修订保留原始实体身份，但旧 id 仍映射到被合并实体行，不重定向到 canonical，符合“历史记录引用保留原始身份”） |
| `predicate_key` / `property_key` / `property_id` / `effective_ontology_version_id` | 同主表映射规则；EOV 经映射 |
| 值/快照 | 新修订保存对象快照与可变字段：Fact 修订保存 `participants` 快照（literal_type + typed value），由旧 `object_type/object_value/value` 转换，规则同 §3.4（旧 `value` jsonb 形状 `{type,value}` 作为交叉校验；不一致阻断）；Event 修订保存 participants 快照（subject 实体）与 `event_type/occurred_at/properties`；不再使用旧的平铺 `object_value` 作为新值权威 |
| `valid_from/valid_to` | Fact 原样保留；Event 无 valid 区间（occurred_at） |
| `recorded_at/superseded_at` | 原样保留；当前 `superseded_at IS NULL` |
| `change_kind` | 归一化映射：`publish→publish`；`update→update`；`deprecate→deprecate`；`restore→publish`（重新发布恢复状态；原动作在迁移账本与 `publish_records.action='restore'` 保留）；`conflict_mark→update`（状态变更/冲突标记由已建 `knowledge_conflicts` 记录表达；原 kind 记入账本）；新模型独有 `create/merge/split/conflict_resolve` 在迁移中不虚构 |
| `reason` / `changed_by` / `created_at` | 原样；操作者映射 |
| 旧 `idempotency_key` | 新修订不保留旧键语义；原值记录到迁移账本，避免与新幂等键空间冲突 |
| 约束 | 新表保留当前修订唯一、记录时间 GiST 排他、只追加触发器；验证旧修订无记录区间重叠（旧约束已保证） |

**新 Entity/Relation 基线修订**（旧无修订表）：

- `entity_revisions` / `relation_revisions` 每个旧对象生成一条当前行：`version = 旧 version`，`recorded_at = 旧 updated_at`，`superseded_at=NULL`，`valid_from/valid_to`（Relation 取旧值，Entity 无现实有效期），快照包含对象映射后的可变字段、状态/canonical_state、merged_into 等；`change_kind` 规则见 §2.6；`created_by` 取旧 `created_by`（若为空用迁移系统主体）；`reason='legacy migration baseline'`；不制造更早历史修订。

### 3.7 消歧候选（Resolution Candidate）

**旧 `resolution_candidates` 真实列**：`id, public_id, org_id, namespace_id, entity_a, entity_b, score, method, status(proposed|accepted|rejected), created_at` + `v3.6_0005`：`explanation, match_input_hash, matcher_version, model_profile_id, prompt_version, decided_by, decided_at, reason`。约束：`entity_a < entity_b`、`(namespace_id, entity_a, entity_b)` 唯一、分数 0..1。

| 新 `resolution_candidates` 列 | 映射 |
| --- | --- |
| `id/public_id` | 新 id / 保留旧 `public_id` |
| 作用域列 | 由 `namespace_id`/`org_id` 推导 |
| `entity_a_id` / `entity_b_id` | 旧 id → 新 Entity id；保留 `entity_a < entity_b` 顺序约束（按新 id 重校验；若新 id 顺序反转，按新 id 排序对调并记录，不丢失对） |
| `score` / `method` | 原样保留 |
| `status` | 原样 `proposed|accepted|rejected` |
| `explanation` / `match_input_hash` / `matcher_version` / `prompt_version` | 原样保留（旧列可空） |
| `model_profile_id` | 不保留跨产品 FK；记为 `model_profile_ref = 'corekg:model_profile:<旧 id>'`（或映射到 InsGraph 配置 ID，若运维提供等价配置） |
| `decided_by` / `decided_at` / `reason` | 操作者映射；值原样 |
| `created_at` / `updated_at` | `created_at` 原样；旧无 `updated_at`，取 `COALESCE(decided_at, created_at)` |
| 唯一/索引 | 新 `(graph_scope_id, entity_a_id, entity_b_id)` 唯一 + `(graph_scope_id, status)` 索引；预检旧 pair 映射后不碰撞 |

### 3.8 合并/拆分/撤销操作日志

**旧 `entity_operations` 真实列**：`id, public_id, org_id, namespace_id, operation_type(merge|split|revert_merge|revert_split), status(completed|reverted|partially_reverted), idempotency_key, actor_id, actor_type(user|api_key|system), reason, before_snapshot, after_snapshot, reverses_operation_id, retry_of_operation_id, reverted_by_operation_id, revert_status(pending|restored|conflict), revert_summary, created_at`。
**旧 `entity_operation_changes` 真实列**：`id, operation_id, target_type(entity|relation|fact|event|alias|evidence_link), target_id, target_public_id, change_action, before_state, after_state, before_version, after_version, revert_status, revert_result, created_at`。
**旧 `entity_merges` 真实列**：`id, public_id, org_id, namespace_id, canonical_id, merged_id, merged_by, reason, created_at`（`uk_entity_merges_merged`）。
**旧 `entity_splits` 真实列**：`id, public_id, org_id, namespace_id, source_entity_id, split_ids bigint[], operator, reason, created_at`。

映射到新 `entity_operations` / `entity_operation_changes` / `idempotency_keys`：

| 新字段/表 | 映射 |
| --- | --- |
| `entity_operations.id/public_id` | 新 id / 保留旧 `public_id`；旧审计新合成操作时优先保留旧 `entity_merges.public_id`/`entity_splits.public_id`（若冲突则新生成并记录） |
| 作用域列、`operation_type`、`status`、`reason`、`created_at` | 原样；作用域由旧 namespace/org 推导 |
| `actor_id/actor_type` / `operator`/`merged_by` | 操作者映射到 InsGraph principal；`actor_type` 保留 `user/api_key/system`（对应新枚举限制） |
| `source_entity_id` / `target_entity_id` | 旧 merge：`source_entity_id = merged_id`、`target_entity_id = canonical_id`；旧 split：`source_entity_id = source_entity_id`、`target_entity_id = NULL`（拆分产生多个实体记录在 changes）；revert 根据 `reverses_operation_id` 及原操作恢复 |
| `before_snapshot` / `after_snapshot` | 旧 JSON 状态转换到新对象状态结构并重写旧 id→新 id（键包含对象 id/public_id/status/visibility/merged_into/字段值等）；若引用对象缺失/无法转换，不丢弃行，将相关 change 标为 `revert_status='conflict'` 并写 `revert_result` 说明；原 JSON 另存迁移账本备查 |
| `entity_operation_changes.target_type` / `change_action` | 新 `target_kind = 旧 target_type`（允许 entity/relation/fact/event/alias/evidence_link）；新 `action = 旧 change_action`（保留原动作字符串/枚举允许值，M1-B 需兼容旧动作标签；未知动作入清单） |
| `target_id` / `target_public_id` | 旧 target_id → 新对应表 id（evidence_link 用旧 link id 映射到新四表之一）；public_id 保留；若旧 target 对象缺失则阻断或 change conflict（见上） |
| `before_state/after_state` / `before_version/after_version` | 状态转换同 operation snapshot；版本保留旧值（因新对象 version 保留旧 version，见 §2.6） |
| `revert_status` / `revert_result` | 原样保留；`revert_result` 旧 JSON 保留并按需重写 id；`restored` 终态保护 |
| `reverses_operation_id` / `retry_of_operation_id` / `reverted_by_operation_id` | 旧操作 id → 新操作 id；按旧 id 升序插入，`reverses/retry` 必须指向已插入/更早操作，`reverted_by` 可能指向后插操作，第二阶段通过允许的生命周期投影更新（不修改不可变业务内容）；预检循环/悬空引用阻断 |
| `idempotency_key` | 旧键迁入新 `idempotency_keys`：`(org_id, graph_scope_id, operation_kind=旧 operation_type, key=旧 key)`，`request_hash` 由迁移程序对旧操作规范化内容（类型/对象/原因等）做确定性 SHA-256 生成，`status='completed'`，`result_ref=new operation id`，`created_at/completed_at` 保留旧时间；旧键在旧 schema 中 `(namespace_id,idempotency_key)` 唯一，预检映射后唯一性冲突阻断 |
| `entity_merges`（legacy 审计）去重 | 现代旧代码在 merge 事务里同时写 `entity_operations` 与 `entity_merges`。按 `(namespace, canonical_id, merged_id, merged_by, reason, created_at)` 配对现有 `entity_operations`（且 changes 含 merged entity 的 merge 变更）；配对成功视为同一操作，不重复创建，旧审计 public_id 记录到迁移账本并保留在映射表；未配对的旧行（stage 0 之前遗留）转换为新 `entity_operations`（`operation_type='merge'`, `status='completed'`, `idempotency_key='legacy:entity_merges:<public_id>'`）并生成对应 change 行（`target_kind='entity'`, `action='merged_redirect'`，能从当前对象快照重建的 after_state 重写 ID，before_state 不可重建时置空并标注 `revert_status='conflict'`/报告，不伪造历史） |
| `entity_splits`（legacy 审计）去重 | 同理与现代 split 操作配对；未配对行转换为新 `entity_operations`（`operation_type='split'`，`idempotency_key='legacy:entity_splits:<public_id>'`）并为 `source_entity_id` 与每个 `split_ids`（确认映射存在且同 Scope；缺失则阻断/报告）生成 change 行；拆分产生实体的历史 before_state 不可得时不伪造，after_state 用当前快照重写，revert 需按冲突处理/人工确认 |
| 约束 | 新表：`entity_operations` 业务内容不可变触发器、状态单调；`entity_operation_changes` 不可变触发器 + `(operation_id,target_type,target_id)` 唯一；旧数据预检重复 target 行（旧无此唯一约束，理论上可能）→ 阻断/报告，不静默丢弃 |

### 3.9 发布记录（Publish Records）

**旧 `publish_records` 真实列**：`id, public_id, org_id, namespace_id, target_type(entity|relation|fact|event), target_id, target_public_id, version, action(publish|update|deprecate|delete|restore), published_by, evidence_ids bigint[], reason, created_at` + `v3.6_0011`：`snapshot_before, snapshot_after, effective_ontology_version_id, auto, actor_type(user|api_key|system), policy_hash, restored_from`。

| 新 `publish_records` 列 | 映射 |
| --- | --- |
| `id/public_id` | 新 id / 保留旧 `public_id` |
| 作用域列 | 由旧 namespace/org 推导 |
| `target_kind` / `target_id` | 同旧 `target_type`；旧 `target_id` → 新对象 id（允许 `target_public_id` 与映射后一致；不一致预检报告/阻断） |
| `version` / `action` | 原样保留（动作枚举兼容旧五个值） |
| `actor` / `actor_type` / `published_by` | `published_by` 映射 principal；`actor_type` 保留；`auto`、`policy_hash` 原样 |
| `evidence_ids` | 旧证据 id 数组 → 新 `evidence_references` id 数组（映射后，新表存 `evidence_reference_ids bigint[]` 以保留账本语义）；缺失证据映射 → 阻断/报告 |
| `effective_ontology_version_id` | 旧 EOV id → 新 EOV id；NULL 保留 NULL |
| `snapshot_before` / `snapshot_after` | M1 原样保留旧 JSON 并标记 `legacy_snapshot=true`（或存 legacy 快照列/账本）；不把旧形状伪装成新形状；M2 恢复能力实现时做显式转换/兼容处理；旧 `restored_from` 旧 publish_record id → 新 id（自引用按旧 id 升序插入后投影/延迟处理，或按拓扑/两阶段更新） |
| `reason` / `created_at` | 原样保留 |

### 3.10 EvidenceReference 与四张证据关联表

**旧 `evidences` 真实列**：`id, public_id, org_id, namespace_id, source_id, document_id, document_version_id, passage_id, block_id, page, bbox, evidence_type(document_passage|table_cell|figure|extractor_output|human_input), content, content_hash, provenance, confidence, status(active|invalid|suspect), created_at`。
**旧 `evidence_links` 真实列**：`id, evidence_id, target_type(entity|relation|fact|event|passage), target_id, relation, created_at`；唯一 `(evidence_id,target_type,target_id,relation)`；`evidence_id` FK `evidences(id) ON DELETE CASCADE`。

**迁移范围**：M1 迁移被图谱证据关联（`evidence_links.target_type IN ('entity','relation','fact','event')`）或 `publish_records.evidence_ids` 引用到的旧 `evidences` 行；其他仅关联 passage 的证据行留在 CoreKG。为保证引用完整性，若某旧 `evidences` 行被上述任一引用，则整行迁移为 `evidence_references`（不迁 `content`）。

| 新 `evidence_references` 列 | 映射 |
| --- | --- |
| `id/public_id` | 新 id / 保留旧 `public_id` |
| 作用域列 | 由旧 `evidences.namespace_id`/`org_id` 推导（所有关联对象必须同 Scope，否则阻断） |
| `source_provider` | `'corekg'`（旧图谱证据均来自 CoreKG 内容域） |
| `source_type` | 优先级：`passage_id IS NOT NULL → 'corekg.passage'`；否则 `document_version_id/document_id IS NOT NULL → 'corekg.document'`；否则 `source_id IS NOT NULL → 'corekg.source'`；否则 `'corekg.evidence'` |
| `source_id` / `source_version` | 从旧库只读解析不可变公开标识：`passage` 场景 `source_id=passages.public_id`、`source_version=document_versions.public_id`；`document` 场景 `source_id=documents.public_id`、`source_version=document_versions.public_id`；`source` 场景 `source_id=sources.public_id`、`source_version=COALESCE(document_versions.public_id, 旧 content_hash)`；`evidence` 场景 `source_id=旧 evidences.public_id`、`source_version=COALESCE(旧 content_hash,'legacy')`。若无法解析出公开 ID → 预检阻断/报告（不拿自增数字或时间冒充版本） |
| `document_id` / `document_version` | 旧 `documents.public_id` / `document_versions.public_id`（若旧行有） |
| `ir_id` / `ir_version` | 旧 `document_versions` 无 IR 公开 ID 列（只有 `ir_uri`/`parser_version`/`pipeline_generation`）；M1 置 NULL 并在账本保留 `ir_uri`/`pipeline_generation`；M3 接入 CoreKG API 时若需要再通过来源 API 解析补齐，不伪造版本 |
| `passage_id` / `passage_version` | 旧 `passages.public_id` / 旧 `passages.public_id`（passage 行属于固定 document_version，作为不可变 passage 版本引用） |
| `location` | `{ page: 旧 page, blockId: 旧 block_id（空串视为不设）, startOffset/endOffset: 旧表未存 → NULL }`；旧 `bbox` 无法进入冻结 locator 契约，保留在迁移账本并在报告列出（不丢弃静默忽略） |
| `source_timestamp` | 旧 `created_at`（ISO-8601） |
| `evidence_type` | 旧 `evidence_type` 原样字符串（作为 subtype 保留） |
| `extraction_task_id` | 旧 `provenance` 中如有抽取任务标识且可解析则迁移，否则 NULL；旧 `provenance` JSON 完整存账本/报告 |
| `verification_status` | 旧 `status`：`active→unverified`、`suspect→disputed`、`invalid→invalidated`（旧 active 只表示可用记录，不等于已人工核验；不升级为 verified） |
| `content` / `content_hash` | **不迁移 content**（留在 CoreKG）；`content_hash` 存迁移账本用于校验，不进入新 EvidenceReference |
| `confidence` / `provenance` | 新契约无对应域字段：完整保留在迁移账本，并在报告列出；不擅改契约字段 |

**旧 `evidence_links` 拆表映射**：

| 旧 `target_type` | 新表 | 规则 |
| --- | --- | --- |
| `entity` | `entity_evidence_links` | 目标旧 entity id → 新 id；`role = 旧 relation`（旧服务默认 `supports`，原样保留，空串默认 `supports`）；`confidence` 新无旧源值 → NULL；`created_by_kind='legacy_migration'`；`created_at` 保留；要求目标与 `evidence_reference` 同 Scope，否则阻断 |
| `relation` | `relation_evidence_links` | 同上 |
| `fact` | `fact_evidence_links` | 同上 |
| `event` | `event_evidence_links` | 同上 |
| `passage` | 不迁移 | 属 CoreKG 内容域证据链接，保留在旧库；不出现在 InsGraph |

- 唯一性：新四表按 `(target_id, evidence_id, role)` 判重；旧唯一约束 `(evidence_id,target_type,target_id,relation)` 已保证唯一；预检映射后跨 Scope/缺失目标阻断。
- 旧 ID `evidence_links.id` 按所属新表分别写入 `legacy_id_map`，供 `entity_operation_changes` 中 `target_type='evidence_link'` 的 `target_id` 重写。
- 迁移完成后证据失效/来源版本变化由 M3 事件/治理流程处理；M1 只保存不可变引用身份与关联。

### 3.11 派生搜索索引

- 不迁移旧 `graph_search_vectors` 行；新 `search_index_entries`/条件 `graph_search_vectors` 在 M1-C 对账后从新权威数据全量重建。
- 旧关键词列（`entities.canonical_name/normalized_name`、`entity_aliases.alias/normalized_alias`、`relations.predicate_key`、`facts.predicate_key`、`events.event_type`、`ontology_relations.name`）由新表对应列 + trgm/GIN 索引重建。
- 旧向量 `model_profile_id` 不保留跨产品 FK；重建使用 InsGraph 嵌入模型端口；若模型配置暂缺，索引记录状态为 `stale`/待重建，查询显式降级，不返回旧向量。

### 3.12 M2 与 CoreKG 保留表（M1 不迁移）

| 表 | 处置 |
| --- | --- |
| `extraction_runs`（含 `v3.6_0009` 列）、`extraction_run_blocks` | M2 迁移；M1 不读取为领域数据 |
| `candidates`（含 `v3.6_0005`/`v3.6_0010` 列）、`candidate_edits`、`candidate_publications` | M2 迁移；其中 `candidate_publications.target_id` 将在 M2 依赖 M1 的 id 映射落到新对象 |
| `review_tasks`（旧 `open/decided`，`decision approved/rejected/conflicted`） | M2 迁移并重建为新 `review_tasks`/`review_decisions`；M1 只迁移 `knowledge_graphs.prevent_self_review/require_reviewer_role` 配置 |
| `documents`、`document_versions`、`passages`、`sources`、`evidences.content`、passage 的 `evidence_links` | 永久归 CoreKG；M1 只读源库公开 ID 用于 EvidenceReference |
| `graph_search_vectors`、旧索引 | 派生数据，不迁移 |
| 旧 `namespaces`/`knowledge_spaces`、`users`、角色权限表 | 不复制为 InsGraph 业务数据；仅必要时只读用于 ID/actor 映射（`users` 被引用子集映射为审计 principal） |

## 4. 预检（Blocking / Warning）

预检只读旧库；任一 Blocking 未解决不得进入目标写入。报告按表输出计数与样例主键。

**Blocking：**

1. 语义行所属 namespace 没有 `knowledge_graphs` 且运维未显式配置新建 Scope；同一 namespace 映射到多个 Scope；Scope 名称冲突无法按规则解析。
2. 目标库非空/已有同 `public_id` 冲突；旧库 schema 缺少迁移所依赖列（如 `v3.2_0004` namespace 列）或存在未知旧版本结构。
3. 任何旧状态值不在 §2.5 映射集合；Entity `merged_into` 悬空/跨 Scope/环；`status='merged'` 与 `merged_into` 不一致。
4. Entity 正式状态（published/active/merged/deprecated）但无 EOV 且无经审批的显式重校验绑定；EOV 引用的旧本体版本不存在/未映射；旧 EOV 重算语义差异未解释。
5. 本体逻辑键 `class_key/property_key/relation_key` 为 NULL；存在 legacy `expr` 规则且 `expr_json` 为空（含该规则的生效 EOV 未处理）；`ontology_classes` 父子链跨版本/悬空。
6. Relation `predicate_key` 无法解析为键；同逻辑键有效期重叠（GiST 排他冲突）；subject=object 或合并后形成非法自环未处理。
7. Fact `fact_values` 与 `object_type` 不一致、类型值列不唯一、`fact_values` 缺失且 `object_value` 无法严格解析；修订 `value` 与主表值不一致；主表 version 与修订最大版本不一致。
8. Event subject 实体缺失/跨 Scope；修订当前行不唯一或记录区间重叠；修订版本不齐。
9. Resolution candidate 实体缺失/跨 Scope、pair 映射后重复、分数越界。
10. `entity_operations` 引用的 reverses/retry/reverted_by 悬空或循环；旧 idempotency key 映射后重复；操作 changes 重复 `(operation_id,target_type,target_id)`；legacy `entity_merges/splits` 无法配对且关键实体映射缺失。
11. `evidence_links` 指向不存在/跨 Scope 对象；被引用 `evidences` 无法解析来源公开 ID；`publish_records` 非空 `evidence_ids` 中有未迁移/缺失证据；`publish_records` target_id 与 target_public_id 映射不一致。
12. ACL 含无法映射且运维未显式处理的 `restricted` 对象授权/拒绝（必须显式决定，不能静默丢 deny/allow）；Scope 未配置至少一个 owner（切换前置检查，可在 dry-run 后补齐）。
13. 旧 `publish_records.restored_from` 悬空；旧修订当前行重复；实体同 Scope 重复规范身份无法映射（新模型不强制唯一，但预检验证旧唯一数据无异常重复）。
14. 旧 `entity_operation_changes.target_type='evidence_link'` 指向 passage 目标或缺失映射（新操作日志只覆盖图谱四类对象证据关联）。

**Warning（记录报告，不阻断但需在 Go/No-Go 审阅）：**

- `verified`、`published`→`active`、`conflict_mark`/`restore`、旧 `version` 等状态/版本归一化计数；
- 旧 `evidences` 中未映射的 `bbox`、`provenance`、`confidence`、`content_hash`、`ir_uri` 等字段及数量；
- `visibility='restricted'` 但无显式授权行（新库保持 restricted 默认不可见）；旧 `resource_acl` 中 department/api_key/非 read 动作行；
- 旧 `graph_search_vectors` 行数与目标重建待办；
- 旧 legacy `entity_merges/splits` 配对去重计数与合成操作计数；
- 同一实体存在多个旧别名/history 迁移截断说明（旧无 Entity/Relation 历史）。

## 5. 迁移账本、执行、断点恢复与回滚

- 迁移程序运行在 InsGraph 仓库工具中（如 `tools/legacy-migration/`），使用两个独立连接：
  - 只读连接 `LEGACY_DATABASE_URL` 读取旧 CoreKG 库（`REPEATABLE READ READ ONLY` 快照）；
  - 读写连接 `DATABASE_URL` 写入 InsGraph 库（先执行 InsGraph forward-only 迁移）。
  - 不建立跨库 SQL、FDW、dblink、外键或触发器。
- 独立账本 schema `insgraph_migration`（与领域 schema 分离、领域表无任何 FK 指向它；切换验收并过宽限期后删除/drop）：
  - `runs`（run_id、source_snapshot_hash、started/finished、status、tool_version）；
  - `preflight_issues`（severity、table、source_id、code、detail、resolution）；
  - `legacy_id_map`（见 §2.2）；
  - `batch_checkpoints`（phase、scope/table、last_source_key、count、completed_at）；
  - `reconciliation_results`。
- 执行阶段顺序：预检 → 主体/组织/workspace → 本体版本/成员 → EOV 重算核对 → 图 Scope/初始版本/绑定历史 → Entities（含压平合并链）→ Aliases → Relations → Facts/Participants → Fact revisions → Events/Participants → Event revisions → Entity/Relation 基线修订 → Resolution candidates → Evidence references → 四类证据关联 → Entity operations/changes（两阶段处理操作自引用投影）→ 旧 merge/split 审计转换 → Publish records → ACL → 对账 → 搜索索引重建（M1-B 服务）。
- 事务与批量：按 Scope/表分批、每批一个事务；同一事务内完成该批对象、修订、关联、操作与账本 checkpoint；失败整批回滚且不推进 checkpoint。旧数据彼此有外键时按依赖序；`merged_into` 用拓扑/压平后一次写；操作自引用按旧 id 升序并只通过允许的生命周期投影更新 `reverted_by`。
- 重复执行/断点恢复：
  - 已完成 run 且源快照 hash 未变：再次执行只做校验（no-op），不重复插入；
  - 中断后同 run_id 续跑：从 `batch_checkpoints` 继续，已写批次通过账本校验跳过；不产生重复/半对象；
  - 目标库存在非该 run 写入的数据/源快照 hash 变化：中止并拒绝覆盖；
  - 全量重来需运维清空 InsGraph 目标库/重建空库后重新运行，绝不删除旧库。
- 回滚与切换：
  1. 旧 `corekg_v3` 图谱写入冻结（维护窗口），旧库保留只读；
  2. 迁移前预检全绿（或 blocking 均经显式审批处理）；
  3. 迁移 → 对账 → 索引重建 → 抽样/全量查询对比；
  4. 切换读流量到 InsGraph，观察期；切换前失败可立即回到旧服务，旧库未被修改；
  5. 切换后若发现严重数据问题：停止新写 → 从切换点备份恢复 InsGraph 或按冻结旧快照重建目标库并重新迁移；不回写旧库，不做双写；
  6. 旧库及映射账本保留至验收 + 宽限期结束（M5 退役清理时才删除/归档），核对前绝不删除旧数据。

## 6. 对账与验证

迁移前后对账（全部写入 `reconciliation_results`，未解释差异为 0 才可 Go）：

1. **计数与 ID 覆盖**：每类旧表迁移范围内行数 = 新表行数；`legacy_id_map` 1:1 覆盖且无重复/孤儿；所有新 `public_id` 唯一且与旧保留值一致。
2. **引用完整性**：所有新 FK/同 Scope 约束由数据库验证通过；统计每个 Scope 的对象数/别名数/关系数/事实数/事件数一致；`merged_into` 全部指向同 Scope 存活 canonical（或允许的 canonical_state）。
3. **状态/时态**：按 §2.5 逐旧状态计数与新状态计数对照；事实/事件修订逐对象版本序列、current 唯一、记录时间区间无重叠；Relation 逻辑键有效期无重叠；Entity/Relation 基线修订覆盖 100%。
4. **值/参与方**：旧 Fact 与 `fact_values` 逐行校验 → 新 Fact `fact_participants` 恰好一条 literal 且唯一值列/类型/值与旧值语义相等（数值精度、时间戳 UTC、布尔）；旧 Event subject → 新 participant 一致。
5. **本体**：旧/新 ontology families/versions/members/keys 计数与集合相等；EOV 重算 outcome 与旧 EOV 对比；旧 EOV→新 EOV 引用一致；绑定事件链起止/当前绑定一致；legacy expr 规则清单已处理。
6. **证据**：被引用旧 evidences 数 = 新 evidence_references 数；旧 `evidence_links` 四类目标计数 = 新四表计数（passage 排除并对照）；link target/evidence 同 Scope 且目标存在；不存任何 content 文本（扫描新 evidence_references 无 content 列/无原文副本）。
7. **操作与审计**：旧 entity_operations/changes 映射完整；legacy merges/splits 配对去重后总操作数守恒；idempotency_keys 每条唯一且 result_ref 有效；publish_records 行数/目标/动作/证据引用一致。
8. **查询结果对比**：用同一组语义查询（按 Scope）比较旧适配器与新 InsGraph 适配器结果：
   - 默认正式对象列表/详情/别名/关系/事实/事件计数；
   - `as_of` / `recorded_as_of` 历史与当前切片；
   - 冲突列表/历史/操作日志/发布记录历史；
   - 搜索关键词结果（重建索引后 top-k 对照，向量检索按模型可用性单独评估并标明降级）；
   - 合并/拆分后 canonical 解析与引用迁移结果。
   差异必须逐条归因（如旧双轨状态归一化、旧 conflicted 转冲突记录）并纳入验收报告；无解释差异阻断切换。

## 7. 禁止项

- 禁止直接把旧表 `CREATE TABLE AS`/`pg_dump | psql` 复制成新模型，或把旧表改名/加兼容层留在新领域 schema。
- 禁止在新模型表保留 `namespace_id`/`knowledge_space_id`/CoreKG `users(id)` 外键，或用旧用户/旧 namespace 作为新权限真源。
- 禁止为了迁移方便把旧 `object_value`、单 `subject_id`、多态 `evidence_links`、旧 `published/active` 双轨状态原样带进新模型。
- 禁止跨库 JOIN/FDW/dblink/跨库事务；禁止为迁移在旧库写触发器/改旧数据。
- 禁止静默去重、静默改状态/EOV/证据/ACL、静默丢弃 legacy `expr` 规则或未知旧值；未知与冲突必须阻断或进入显式审批清单。
- 禁止在核对前删除/清空旧数据或旧库；禁止双写。
