# InsGraph M1 实施设计（M1-A / M1-B / M1-C）与验收标准

- 日期：2026-12-28
- 状态：现行设计（M1 启动前置设计交付物）；本文件是 M1 范围、批次边界、技术设计与验收标准的唯一出处
- 前置输入：`docs/decisions/2026-12-27-v1.0-baseline.md`、`docs/design/V1.0_领域模型规范.md`、`docs/design/V1.0_图存储架构.md`、`docs/design/V1.0_CoreKG集成契约.md`、`docs/design/V1.0_集成数据契约.md`、`docs/decisions/2026-12-28-m1-prerequisites-decisions.md`、`docs/plans/2026-12-28-corekg-graph-migration-manifest.md`、`docs/plans/2026-12-28-m1-legacy-graph-data-migration-mapping.md`
- 基线：CoreKG `292a18e44`（旧图谱阶段 0–3 冻结，阶段 4 改道）；InsGraph M0 `332016c`（独立 workspace 与 `@insgraph/framework`）

## 0. M1 总边界与拆分依赖

```text
M1-A 独立语义存储（数据库迁移 + 领域模型/端口/Repository + 领域不变量测试）
  └── M1-B 语义核心迁移（旧 semantic 领域能力迁入 + InsGraph 自管权限 + 查询/索引）
        └── M1-C 存量数据迁移验证（映射程序 + 预检/对账/重跑/回滚 + 真实 PG 验证）
```

- **只做语义核心**：Entity/Relation/Fact/Event/本体绑定/修订/消歧/合并拆分撤销/冲突与历史查询/搜索索引/证据引用与同 Scope 关联/迁移验证。
- **M1 不做**：`extraction`、`curation`、抽取/审核 Worker、评审流程（M2）；CoreKG 内容 API/事件集成（M3）；前端、Explore/Graph Engine、CLI、SDK、MCP、HTTP 服务完整装配（M4）；旧模块/表退役（M5）。M1 以模块 application ports + 真实 PostgreSQL 集成测试验收，不创建 `backend/*`/`frontend/*` 空骨架。
- **硬约束**：无 `@corekg/*` 依赖；不读写 `corekg_v3`；不建跨库外键/视图/事务；所有新表/迁移在 InsGraph 独立 repository/数据库；迁移 forward-only（`database/migrations/v1.0_*`，复用 `@insgraph/framework` 的 `runMigrations` 与 `insgraph_schema_migrations`）；领域分层与包公开边界沿用 `domain / application / infrastructure / interfaces`。

## 1. 目标包与目录结构（M1 新增）

```text
packages/modules/tenancy/        # @insgraph/tenancy
  src/domain/                    # Organization, Workspace, Principal, PrincipalIdentity, Role/ScopeRole
  src/application/               # 端口：AuthenticationAdapter, PrincipalDirectory, ScopeAuthorizationPort
  src/infrastructure/            # PG repositories, 最小本地认证/主体解析实现（可测试）
packages/modules/evidence/       # @insgraph/evidence（仅引用与关联；不取/不存原文）
  src/domain/                    # EvidenceReference, 四类 EvidenceLink
  src/application/               # 创建/查询引用与关联端口；同 Scope 校验
  src/infrastructure/            # PG repositories
packages/modules/semantic/       # @insgraph/semantic
  src/domain/                    # GraphScope, GraphDataVersion, Ontology/EOV/Binding,
                                 # Entity/Alias/Relation/Fact/FactParticipant/Event/EventParticipant,
                                 # Revision, ResolutionCandidate, EntityOperation/Change, Idempotency,
                                 # KnowledgeConflict, PublishRecord, 领域校验/状态机/双时态
  src/application/               # 用例服务与端口（见 §3）
  src/infrastructure/            # PG repositories/查询/索引、Outbox
  src/interfaces/                # 模块内接口契约/适配（M1 不装配 HTTP 服务）
database/migrations/             # InsGraph 独立迁移（本设计给出基线拆分）
tests/fixtures/legacy-corekg/    # M1-C 旧 schema 最小真实结构夹具（从 corekg 迁移 DDL 抽取，不依赖 corekg 包）
tools/legacy-migration/          # M1-C 显式迁移/预检/对账/续跑 CLI
```

- 包依赖方向：`semantic → evidence/tenancy 公开入口`、`evidence → tenancy`、`tenancy` 不依赖业务模块；禁止反向/深层导入。边界由 ESLint boundaries 拦截。
- `packages/contracts`（领域 DTO）在 M1-B 按需建立最小契约导出；不发布跨产品包（M3 前完成）。不手改生成文件；SQL 迁移是 schema 真源。

## 2. M1-A：独立语义存储

### 2.1 交付物

1. InsGraph 独立数据库迁移（forward-only）：
   - `database/migrations/v1.0_0001__create_tenancy.sql`
   - `v1.0_0002__create_scope_and_ontology.sql`
   - `v1.0_0003__create_semantic_objects.sql`
   - `v1.0_0004__create_revisions_and_operations.sql`
   - `v1.0_0005__create_evidence_references.sql`
   - `v1.0_0006__create_outbox.sql`
   （可按模块拆分文件名，但表/约束集合必须覆盖本节；已合并进仓的迁移不得修改。）
2. 三个业务包的领域类型、端口与 PostgreSQL Repository；`@insgraph/framework` 复用 `createDb/withTransaction/runMigrations/createId/withPublicIdRetry`。
3. 真实 PostgreSQL 迁移测试与约束负向测试（无 PG 环境时按环境变量守卫 skip；验收运行必须提供 `TEST_DATABASE_URL`）。

### 2.2 表与约束基线

**Tenancy / ACL（`v1.0_0001`）**

- `organizations(id, public_id unique, name, status, created_at, updated_at)`
- `workspaces(id, public_id unique, org_id FK, name, status, created_by, created_at, updated_at)`；`(org_id, lower(name))` 唯一；Scope 创建后 workspace_id 不可变。
- `principals(id, public_id unique, org_id FK, kind CHECK user|service|system, display_name, status, created_at, updated_at)`
- `principal_identities(id, principal_id FK, provider, external_subject, created_at)`；`UNIQUE(provider, external_subject)`；仅映射身份，不存凭证材料。
- `graph_scope_members(graph_scope_id FK, principal_id FK, role CHECK owner|manager|editor|viewer, created_by, created_at)`；主键/唯一 `(graph_scope_id, principal_id)`。
- `object_acl_grants(id, graph_scope_id FK, resource_kind CHECK entity|relation|fact|event, resource_id, subject_kind CHECK principal|organization, subject_id, action CHECK read, effect CHECK allow|deny, expires_at, created_by, created_at)`；索引 `(graph_scope_id, resource_kind, resource_id, action)`；与目标对象同 Scope 由查询/写入服务校验并配数据库校验兜底（对象表存在后可用触发器/约束补强）。

**Scope / Ontology（`v1.0_0002`）**

- `graph_scopes(id, public_id unique, org_id FK, workspace_id FK, name, description, status CHECK draft|active|archived, ontology_binding_id 投影 FK, prevent_self_review boolean default false, require_reviewer_role CHECK manager|owner, created_by, created_at, updated_at)`；`UNIQUE(org_id, name)`、`UNIQUE(workspace_id, id)`（供同 Scope 组合外键）；`org_id/workspace_id/public_id` 不可变触发器。
- `graph_scope_versions(graph_scope_id PK FK graph_scopes, current_version bigint CHECK >=1, updated_at)`；Scope 创建时同事务初始化 `1`；写入正式语义事务通过行锁/递增更新。
- `ontology_families(id, public_id unique, layer CHECK platform|industry|customer, org_id NULL, name, description, parent_family_id FK ontology_families, created_by, created_at)`；`UNIQUE(layer, org_id, name) NULLS NOT DISTINCT`；CHECK platform/industry 的 `org_id IS NULL`、customer 非空。
- `ontology_versions(id, public_id unique, family_id FK, version, status CHECK draft|published|archived, description, published_at, created_by, created_at, updated_at)`；`UNIQUE(family_id, version)`；published/archived 内容不可变触发器（状态只允许 draft→published→archived）。
- `ontology_members(id, ontology_version_id FK, member_kind CHECK class|property|relation|rule, key, schema jsonb, created_at)`；`UNIQUE(ontology_version_id, member_kind, key)`；key 规则：class=`class_key`；property=`<class_key>.<property_key>`（schema 内保留原 `property_key` 与 `class_key`）；relation=`relation_key`；rule=`<rule_key 或 legacy_rule_id>`；published/archived 版本内成员不可变触发器。
- `ontology_effective_versions(id, public_id unique, org_id, workspace_id, graph_scope_id FK, content_hash, resolved_view jsonb, created_by, created_at)`；append-only 触发器；同 Scope 查询索引 `(graph_scope_id, created_at)`；M1 仍需保留 EOV 表以承载对象 `effective_ontology_version_id` 与旧 EOV 映射。
- `ontology_effective_version_members(effective_version_id FK, ontology_version_id FK, PRIMARY KEY(effective_version_id, ontology_version_id))`；append-only + 插入守卫（仅允许 published 本体版本，历史 archived 引用保留）。
- `scope_ontology_bindings(id, public_id unique, graph_scope_id FK, effective_ontology_version_id FK, effective_from, effective_to, status CHECK active|closed, change_kind CHECK initial|local_change|upgrade|rollback, actor_id FK principals, impact jsonb, created_at)`；append-only/只允许关闭 `effective_to/status` 触发器；同 Scope 区间不重叠（GiST/排他或唯一+服务校验）；`graph_scopes.ontology_binding_id` 是当前绑定投影，同事务与权威历史一致（触发器/约束校验同 Scope 且 active）。
- `outbox_events`（`v1.0_0006`）：`id, public_id, org_id, graph_scope_id, aggregate_kind, aggregate_id, event_type, schema_version, idempotency_key, payload jsonb, trace_id, status pending|published|failed, attempts, available_at, created_at, published_at`；`UNIQUE(idempotency_key)`（或业务定义幂等唯一）；正式语义写入与 outbox 同事务。

**语义对象（`v1.0_0003`）**

- `entities(id, public_id unique, org_id, workspace_id, graph_scope_id, class_key, effective_ontology_version_id FK ontology_effective_versions, canonical_name, normalized_name, properties jsonb, visibility CHECK default|restricted, lifecycle_status CHECK candidate|pending_review|published|rejected|archived, canonical_state CHECK active|merged|deprecated NULL, merged_into, version int >=1, created_by, created_at, updated_at, updated_by)`：
  - `UNIQUE(graph_scope_id, id)`、同 Scope FK `(graph_scope_id, merged_into) → entities(graph_scope_id, id)`；CHECK `(canonical_state='merged') = (merged_into IS NOT NULL)`；CHECK `canonical_state IS NULL OR lifecycle_status='published'`；
  - **不建** `(scope,class,normalized_name)` 唯一约束；建 `(graph_scope_id, lifecycle_status)`、`(graph_scope_id, normalized_name)` 等普通/查询索引。
- `entity_aliases(id, public_id unique, org_id, workspace_id, graph_scope_id, entity_id, alias, normalized_alias, source, status CHECK active|archived, created_at)`；同 Scope FK `(graph_scope_id, entity_id)`；**非唯一** `(graph_scope_id, normalized_alias)` 索引。
- `relations(id, public_id unique, org_id, workspace_id, graph_scope_id, subject_id, predicate_key, object_id, logical_key, properties jsonb, valid_from, valid_to, recorded_at, superseded_at, confidence, visibility, lifecycle_status, version int, created_by, created_at, updated_at, updated_by)`：
  - 同 Scope 组合 FK `(graph_scope_id, subject_id/object_id) → entities(graph_scope_id,id)`；`CHECK(valid_to IS NULL OR valid_to > valid_from)`；`CHECK(subject_id<>object_id)`；
  - `logical_key` 确定性摘要（新模型算法，`UNIQUE` 非必须）；GiST 排他约束 `EXCLUDE USING gist (logical_key WITH =, tstzrange(valid_from, COALESCE(valid_to,'infinity'),'[)') WITH &&)`（`btree_gist`）；为当前/正式查询建 `(graph_scope_id, subject_id, lifecycle_status)`、`(graph_scope_id, object_id, lifecycle_status)` 等索引。
- `facts(id, public_id unique, 作用域列, subject_id, predicate_key, qualifiers jsonb, valid_from, valid_to, recorded_at, superseded_at, confidence, visibility, lifecycle_status, version int, 审计列)`：
  - 同 Scope 组合 FK `(graph_scope_id, subject_id)`；`CHECK(valid_to > valid_from)`；**不建** `valid_from/valid_to` 机械排他约束（冲突保留）；索引 `(graph_scope_id, subject_id, predicate_key, valid_from, valid_to)`。
  - `fact_participants(id, fact_id FK, role text, participant_kind CHECK entity|literal, entity_id NULL, literal_type CHECK string|number|time|bool|json NULL, value_text/value_number/value_time/value_bool/value_json, ordinal int, ...)`：
    - 类型/值 CHECK：`participant_kind='entity'` ⇒ `entity_id NOT NULL` 且所有 literal 列为 NULL；`participant_kind='literal'` ⇒ `entity_id NULL` 且仅 `literal_type` 对应一个值列非空（其余 NULL）；
    - 参与实体与 Fact 同 Scope 由数据库触发器/等效约束强制（子表不重复存作用域列，经 `fact_id` 继承 Scope）；`UNIQUE(fact_id, role, ordinal)`。
- `events(id, public_id unique, 作用域列, event_type, occurred_at, occurred_from, occurred_to, properties jsonb, confidence, visibility, lifecycle_status, version int, recorded_at, superseded_at, 审计列)`：
  - 时间 CHECK：点事件 `occurred_at IS NOT NULL AND occurred_from IS NULL AND occurred_to IS NULL`，区间事件 `occurred_at IS NULL AND occurred_from IS NOT NULL AND occurred_to IS NOT NULL AND occurred_to > occurred_from`；
  - `event_participants(id, event_id FK, role text, entity_id, ordinal)` 同 Scope 校验触发器；`UNIQUE(event_id, role, ordinal)`；
  - `event_fact_links(event_id FK, fact_id FK, link_kind, PRIMARY KEY(event_id, fact_id, link_kind))` 同 Scope 校验。
- `resolution_candidates(id, public_id unique, 作用域列, entity_a_id, entity_b_id, score numeric CHECK 0..1, method, status CHECK proposed|accepted|rejected, explanation jsonb, match_input_hash, matcher_version, model_profile_ref text, prompt_version, decided_by, decided_at, reason, created_at, updated_at)`；同 Scope 组合 FK（两实体）且 `CHECK(entity_a_id < entity_b_id)`；`UNIQUE(graph_scope_id, entity_a_id, entity_b_id)`。

**修订与治理（`v1.0_0004`）**

- `entity_revisions` / `relation_revisions` / `fact_revisions` / `event_revisions`：
  - 只追加（UPDATE 仅允许写 `superseded_at`，DELETE 禁止；触发器强制）；公共列：`id, target_id FK, version, org_id, workspace_id, graph_scope_id, snapshot/可变字段, recorded_at, superseded_at, change_kind CHECK create|update|publish|deprecate|merge|split|conflict_resolve, reason, created_by, created_at`；Relation/Fact/Event 含 `valid_from/valid_to`（Fact 含参与者快照、Event 含 event_type/occurred_at/participants/properties 快照）；
  - `UNIQUE(target_id, version)`；当前修订 `UNIQUE(target_id) WHERE superseded_at IS NULL`；记录时间 GiST 排他 `EXCLUDE USING gist (target_id WITH =, tstzrange(recorded_at, COALESCE(superseded_at,'infinity'),'[)') WITH &&)`；
  - 修订表当前唯一 + 主表投影/Graph Data Version/Outbox 同事务（应用层保证 + 测试）。
- `entity_operations(id, public_id unique, 作用域列, operation_type CHECK merge|split|revert_merge|revert_split, source_entity_id, target_entity_id, status CHECK completed|partially_reverted|reverted, idempotency_key, reverses_operation_id, retry_of_operation_id, reverted_by_operation_id, reason, before_snapshot jsonb, after_snapshot jsonb, revert_status CHECK pending|restored|conflict, revert_summary jsonb, actor_id, actor_type CHECK user|api_key|system, created_at)`；
  - 不可变业务内容 + 状态单调触发器（对齐旧 `v3.6_0004` 语义），`UNIQUE(graph_scope_id, idempotency_key)`（或经 `idempotency_keys` 权威唯一，见下）；`reverts/retry` 自引用 FK 与旧数据兼容，`reverted_by` 只能按生命周期投影更新。
- `entity_operation_changes(id, operation_id FK, target_kind CHECK entity|relation|fact|event|alias|evidence_link, target_id, target_public_id, action, before_state jsonb, after_state jsonb, before_version, after_version, revert_status CHECK pending|restored|conflict, revert_result jsonb, created_at)`；`UNIQUE(operation_id, target_kind, target_id)`；业务内容不可变触发器。
- `idempotency_keys(id, org_id, graph_scope_id, operation_kind, key, request_hash, status, result_ref, created_by, created_at, completed_at)`；`UNIQUE(org_id, graph_scope_id, operation_kind, key)`；服务层同键同 hash 重放返回原结果、同键不同 hash 抛 409 `idempotency_conflict`；`request_hash` 必填。
- `knowledge_conflicts(id, public_id, 作用域列, conflict_type, target_a, target_b, status, resolution, resolved_by, resolved_at, created_at)`；`target_b` 可空（承接旧 `conflicted` 状态迁移）；索引 `(graph_scope_id, status)`。
- `publish_records(id, public_id, 作用域列, target_kind CHECK entity|relation|fact|event, target_id, action CHECK publish|update|deprecate|delete|restore, version, actor_id, actor_type, reason, evidence_reference_ids bigint[] default '{}', snapshot_before jsonb, snapshot_after jsonb, snapshot_legacy boolean default false, effective_ontology_version_id FK, auto boolean default false, policy_hash, restored_from bigint FK publish_records, created_at)`；只追加账本；M1 为 M2 保留历史/快照承接字段。

**证据（`v1.0_0005`）**

- `evidence_references(id, public_id unique, org_id, workspace_id, graph_scope_id, source_provider, source_type, source_id, source_version, document_id, document_version, ir_id, ir_version, passage_id, passage_version, location jsonb, source_timestamp, evidence_type, extraction_task_id, verification_status CHECK unverified|verified|disputed|invalidated, created_at, updated_at)`；**无 content 列**；索引按 `(graph_scope_id, document_id, document_version, passage_id, passage_version)`、`(graph_scope_id, source_provider, source_id, source_version)`；版本身份/定位不可变（更新仅允许 `verification_status/updated_at` 等治理字段，触发器保护身份列）；同 Scope 引用检查。
- `entity_evidence_links` / `relation_evidence_links` / `fact_evidence_links` / `event_evidence_links`：各 `(id, org_id, workspace_id, graph_scope_id, <target>_id, evidence_id, role CHECK supports|refutes|context, confidence, created_by_kind, created_at)`；同 Scope 复合外键（目标表 `(graph_scope_id,id)` 与 `evidence_references(graph_scope_id,id)`）；`UNIQUE(graph_scope_id, <target>_id, evidence_id, role)`；索引 `(graph_scope_id, <target>_id)`、`(evidence_id)`。证据/对象归档不删除行。

### 2.3 M1-A 验收标准

- 真实 PostgreSQL 从空库执行 `runMigrations` 成功；重复启动校验 checksum 不重复执行；中断事务/失败迁移不留下半套 DDL/记录（框架行为回归）。
- 负向约束测试（全部断言失败，无静默通过）：
  1. 跨 Scope 的 Relation subject/object、Fact 参与实体、Event 参与实体/fact、证据关联目标/证据引用被拒；
  2. `canonical_state='merged'` 无 `merged_into` 或有 `merged_into` 非 merged 被拒；跨 Scope merged_into 被拒；
  3. Fact participant entity/literal 互斥、literal 多想值列同时非空、literal_type 与值列不匹配被拒；修订当前行重复/记录区间重叠被拒；
  4. Relation 同逻辑键有效期重叠被 GiST 拒绝；`valid_to<=valid_from` 被拒；subject=object 被拒；
  5. 修订业务内容 UPDATE/DELETE 被拒，只允许写 `superseded_at`；操作日志业务内容不可改、状态只能单调；证据引用 content 不存在且身份列不可改；本体 published/archived 版本与成员不可改；EOV/绑定历史 append-only；
  6. Scope/Workspace/org 隔离列创建后不可变；`graph_scopes.ontology_binding_id` 与 active 绑定一致性校验拒绝不一致更新；Scope 无当前 EOV 时正式写入 fail-closed；
  7. `public_id` 唯一冲突不覆盖；`idempotency_keys` 同键唯一。
- 领域单测：状态机映射/校验、双时态区间、规范化算法、logical_key 确定性、幂等 request_hash 冲突检测、ACL 过滤表达式。
- 架构门禁：`@insgraph/semantic|evidence|tenancy` 源码无 `@corekg/*`/`corekg_v3` 引用；ESLint boundaries 通过；`make check` 全绿（真实 PG 测试无 skip）。
- 退出条件：本批全部表/约束/索引/触发器 + 负向测试 + 真实 PG 迁移测试通过；无后续批次对 M1-A schema 的破坏性变更（新增通过 forward-only 迁移）。

## 3. M1-B：语义核心迁移

### 3.1 迁移能力清单（来自旧 `semantic` 真实实现）

| 能力 | 迁移落点（InsGraph） | 必须保留的语义 |
| --- | --- | --- |
| Entity 生命周期/读写 | `semantic/application/entity-service` + repository | 创建/更新/发布/撤销/归档；类型/EOV 校验；同名不唯一；`merged` 解析 canonical；`public_id` 稳定 |
| Relation/Fact/Event 写入与修订 | `relation-service`、`fact-service`、`event-service`、`graph-temporal-service` | 发布/更新/废弃/恢复；双时态（`as_of`/`recorded_as_of` 交集）；修订只追加、主表投影/Graph Data Version/Outbox 同事务；Relation 逻辑键有效期约束；Fact 参与方/值权威在 `fact_participants`；事件参与者/事实链接 |
| 修订/历史查询 | 修订 repository + 查询服务 | 版本序列、当前/历史快照、时间线、按 EOV/时间过滤；旧修订 `change_kind` 归一化后的历史可读 |
| 合并/拆分/撤销与幂等 | `entity-operation-service` + `idempotency_keys` | 单事务原子；固定锁序 + 乐观版本；变更集 before/after 完整；`merged_into` 压平；迁移历史引用/当前引用区分；部分回滚 `partially_reverted`；冲突显式持久化；同键同 hash 重放、不同 hash 409 |
| 别名与消歧 | alias/`resolution-service`（旧 1–6 层可解释候选、阻断/匹配逻辑保留） | 别名非唯一索引；候选 pair 唯一/排序；explanation/match_input_hash/matcher_version/prompt_version 等可解释字段保留；接受候选触发合并（同 Scope）；手工合并/拆分路由语义保留 |
| 冲突治理 | `graph-conflict-service` + `knowledge_conflicts` | 已发布对象有效区间重叠/值差异生成冲突记录；保留双方不最后写入覆盖；裁决产生修订/发布记录；旧 `conflicted` 迁移对象可被治理 |
| 发布记录/历史 | `publish_records` 查询 + 写入（与修订同事务） | 只追加审计；动作/操作者/原因/证据引用/快照；M1 不实现旧阶段 2 完整的发布快照恢复 UI/API（恢复能力校验归 M2） |
| 搜索索引与查询 | 新 `search_index_entries` / 条件 `graph_search_vectors` + `graph-search-service`、`graph-index-service` | 关键词（trgm/权威列）与向量（pgvector 可选，经 InsGraph `EmbeddingProviderPort`）；索引记录 target_version/content_hash/status；读取复核权威版本，stale 不参与召回/计数；重建服务从权威数据重建；不迁旧向量 |
| 图结构/历史/冲突读取 | 语义查询 repository + 应用服务 | 实体/关系/事实/事件详情与列表、路径/子图核心查询语义按旧服务能力保留（渐进式探索视图/Browser Agent/可视化渲染不在 M1）；ACL 下推先于计数/limit |
| 证据引用与关联 | `evidence` 模块 + `semantic` 合并/拆分引用迁移 | `EvidenceReference` 同 Scope；四张关联表真实 FK；合并/拆分迁移当前证据关联并记入变更集；历史修订保留原关联快照；不读取/不存原文 |
| 本体与 EOV | 本体查询/绑定/升级/回滚服务迁移（old `ontology-management`/`ontology-resolver`/`postgres-eov-binding` 对应能力） | 逻辑 key 解析 EOV；绑定历史与当前投影同事务；升级/回滚不重写历史对象 EOV；未绑定/校验失败 fail-closed；规则 DSL 校验；不迁移/不解析 legacy `expr` 文本为生效规则 |
| 自管权限 | `tenancy` ACL + `semantic` `GraphReadContextAuthority`/ReadFilter 等价端口 | 授权上下文仅本地 ACL 铸造/验证；Scope 成员角色 + 对象 ACL + visibility default/restricted；过滤下推到 SQL（含计数/聚合/搜索/截断信号）；不可见对象不影响结果；权限变化后旧上下文失效 |

### 3.2 明确从旧实现剥离的依赖

- 删除 `@corekg/contracts`、`@corekg/framework`、`@corekg/permission`、`@corekg/shared` 引用；InsGraph 内用 `@insgraph/framework`、自有 contracts/domain/shared。
- 删除 `namespace_id`/`knowledge_graphs` 容器耦合：统一改由 `graph_scope_id/org_id/workspace_id` 与 Scope 解析；移除 CoreKG `users`/`namespaces`/`model_profiles`/`api_keys`/`resource_acl` 等表读写。
- 旧 `AuthorizedGraphReadContext` 语义以 InsGraph 自有 `GraphScopeReadContext` 重建：opaque capability/不可伪造（WeakMap 或等价）、绑定 org/scope/principal、`authzVersion` 失效、查询层 fail-closed 验证；不复制 CoreKG 部门/API Key 逻辑。
- 模型调用/嵌入：不依赖 CoreKG model gateway；定义 `EmbeddingProviderPort`（可配置实现或测试 fake）；不可用时检索显式降级（不返回旧向量/不静默空命中）；模型调用审计仅保留 InsGraph 所需最小字段（不把 CoreKG model_profiles 表带过来）。
- 旧 HTTP 路由/装配逻辑不迁移（M4 之前无 backend 服务）；M1 以 application service 公开入口和 contracts 类型供后续装配。

### 3.3 M1-B 验收标准

1. **能力对照测试**：将旧 `semantic` 关键测试语义迁入 InsGraph（不得 import corekg），覆盖：
   - Entity/Relation/Fact/Event 生命周期与写入校验（含 EOV 校验、同名不合并、合并后 canonical 解析）；
   - Fact/Event 修订：发布→更新→废弃→恢复、当前唯一、双时态 `as_of`/`recorded_as_of`、时间线、冲突标记/裁决；
   - Relation 逻辑键有效期、Fact 与值互斥、Event 参与方；
   - 合并/拆分/撤销：锁序/版本冲突、部分撤销、幂等重放/409、变更集不可变、历史引用不重写、当前引用迁移/证据关联迁移、拆分重建；
   - 别名唯一性解除与查询；消歧候选生成/接受/拒绝可解释字段；同一 pair 唯一；
   - 冲突保留与裁决、发布记录/历史查询；
   - 本体家族/版本/EOV 解析、绑定升级/回滚、legacy 版本不可变、规则 DSL 校验；
   - 证据引用不可变身份/版本、四表关联同 Scope、合并/拆分关联迁移、审计字段。
2. **搜索/索引测试**：关键词搜索结果与旧行为对照（同 Scope/同权限下）；索引重建从权威数据生成正确内容；篡改索引版本/stale 条目不参与召回和计数；向量通过 fake/真实嵌入适配器（如启用）验证，缺失适配器时明确降级；无 pgvector 环境条件测试 skip 且核心关键词用例不 skip。
3. **权限测试**：未授权 Scope/对象不可见且不泄露计数/存在性/路径；`restricted` 默认不可见，allow/deny 优先级与过期时间生效；Scope role（viewer/editor/manager/owner）权限边界；权限变化后旧上下文拒绝；所有列表/计数/搜索/聚合均下推过滤（查询计划或 repository SQL 断言无先取后滤）。
4. **架构与兼容**：`grep`/ESLint 架构门禁证明业务包无 `@corekg`/`corekg_v3`/旧表名依赖；所有领域变更事务写修订+Graph Data Version+Outbox（同事务测试可回滚验证）；公开入口导出完整；`make check` 真实 PG 全绿。
5. **退出条件**：上表能力全部有自动化测试且通过；无已知语义能力缺口（与旧 stage 0–3 语义核心对照清单逐项签字）；剩余差异有书面结论（如不再实现的旧管理页路由/旧模型网关/旧 HTTP 装配）。

## 4. M1-C：存量数据迁移验证

### 4.1 交付物

1. `tools/legacy-migration/`（TypeScript，独立于业务模块入口；依赖 `@insgraph/framework` 与 InsGraph DB/迁移；只读连接旧库）：
   - 子命令：`preflight`（只读生成 blocking/warning 报告）、`migrate`（可 `--dry-run`，真实写入分批/断点续跑）、`verify`（对账与行为对比）、`rebuild-search-index` 调用 M1-B 重建；输出机器可读报告 JSON + 人类可读摘要。
   - 配置：`LEGACY_DATABASE_URL`、`DATABASE_URL`、迁移映射配置（显式 namespace→scope 等）、run id；凭据只经环境变量/密钥，不入库。
2. 迁移账本 schema `insgraph_migration`（见映射文档 §5；run 级密钥/批次 checkpoint/legacy_id_map/preflight_issues/reconciliation_results），不属于领域 schema，领域表不引用；切换验收+宽限期后可 drop。
3. 真实 PG 夹具 `tests/fixtures/legacy-corekg/`：从 corekg 真实迁移 DDL 抽取的旧表最小结构（覆盖 `organizations/namespaces/knowledge_graphs/ontologies*/ontology_effective*/ontology_classes/properties/relations/rules/entities/aliases/relations/facts/fact_values/events/fact_revisions/event_revisions/resolution_candidates/entity_operations*/entity_merges/entity_splits/evidences/evidence_links/publish_records/resource_acl/users`），测试时在独立 schema 建旧库并灌入真实形态数据（含 stage 0–3 特性与历史 legacy 数据）。
4. 运行手册：冻结窗口、预检审批、迁移、对账、索引重建、切换、回滚/恢复步骤与责任检查点（写入 `docs/contributing/` 或迁移工具 README）。

### 4.2 迁移程序要求

- 严格按映射文档逐表转换；所有映射/丢字段/归一化写入报告；Blocking 未解决时拒绝写入（preflight gate）。
- 旧库只读 `REPEATABLE READ` 快照并计算源快照摘要；写入按 Scope/表分批事务 + checkpoint；失败批次回滚且 checkpoint 不前进；重跑/续跑幂等（映射文档 §5）。
- `legacy_id_map` 覆盖所有迁移对象；支持被 `entity_operation_changes`/`publish_records`/证据关联等引用的多跳映射。
- 迁移完成后自动执行迁移文档 §6 的对账；未解释差异 >0 返回非零退出码；提供可审核报告。
- 不修改旧库、不删除旧库数据、不双写、不建跨库查询。

### 4.3 M1-C 验收标准

1. **端到端夹具测试（真实 PG）**：
   - 完整旧形态数据集（多 org/namespace/Scope、三层层级本体+EOV+绑定升级回滚、Entity published/active/merged/deprecated/conflicted/rejected/verified、Alias 指向 merged、Relation 多有效期、Fact 四类型值及 fact_values 缺失回退、Event 点事件、含 publish/update/deprecate/restore/conflict_mark 的修订、resolution candidates、现代+legacy 混合 merge/split 与 revert 操作/idempotency、publish_records 含 snapshot/evidence_ids/restored_from、evidences 含 passage/document/来源、四类 evidence_links + passage link、resource_acl allow/deny/过期、legacy expr 规则等）迁移成功；
   - 逐表行数/ID 映射/FK/同 Scope/状态映射/值类型/修订序列/证据/操作/发布记录/ACL 对账全部通过；`verify` 输出零未解释差异；
   - 查询结果对比（默认列表/详情/历史/冲突/操作日志/搜索关键词）与旧适配器预期一致，差异仅限已列明归一化；
   - 迁移后证据引用无任何原文文本；旧库数据未被修改（前后 schema/data checksum 不变）。
2. **预检阻断用例**：逐类构造 Blocking（无 graph 的 namespace、重叠 Relation 逻辑键、Fact 值不一致、跨 Scope evidence link、legacy expr 无 DSL、merged 环、EOV 语义差异、ACL 无法映射 deny 等）断言 preflight 非零且目标库无写入。
3. **幂等/断点/回滚用例**：
   - 已完成迁移再次运行：仅校验、无重复行、退出 0；
   - 在多个阶段注入失败后：该批事务回滚、checkpoint 未推进、目标无半成品；修复后同 run 续跑完成且结果与一次性迁移一致；
   - 变更源快照/目标混入数据：拒绝执行（不覆盖、不删除）；
   - 切换前回滚：丢弃/重建目标库或恢复备份后可重新迁移；旧库完整可用。
4. **真实旧库快照手动验证**：在受控环境用 corekg 真实测试/快照数据库执行 preflight→migrate→verify，产出报告（不含敏感数据原文）；此步骤不依赖本机数据进入 CI。
5. **仓库检查**：迁移工具与夹具不含 `@corekg/*` 源码依赖；`make check` 全绿（真实 PG 测试运行，无环境时才 skip）；工具用法与运行手册可复现。

## 5. M1 整体退出（Go/No-Go）

- M1-A/B/C 三批验收全部通过；`make check` 在 InsGraph 仓库（真实 `TEST_DATABASE_URL`）全绿并附实际输出。
- 依赖与边界审计：业务包零 `@corekg`/零 `corekg_v3` 访问；无跨库外键/查询；旧库在验证期间只读且未被删除；新领域 schema 无旧表兼容层/`namespace_id`/CoreKG 用户 FK。
- 文档同步：迁移映射、M1 设计、决策记录与实现一致（实现与设计不一致时先改设计文档）；M1-C 真实验证报告归档。
- 完成条件满足后才进入 M2（extraction/curation 与审核）与后续 M3 集成；旧阶段 4 能力按决策记录归属继续拆分，不在 M1 夹带。
