# InsGraph M0 独立仓库基线 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立 InsGraph 独立 pnpm/Turborepo workspace、最小中立框架与独立 CI，并让 corekg 根检查通过 Makefile 转发 InsGraph 检查。

**Architecture:** InsGraph 自包含 workspace/锁文件/CI，首个真实包 `@insgraph/framework` 提供配置、日志、Public ID、PostgreSQL 连接与 forward-only 迁移执行器；M0 不创建后端服务、前端或业务模块空骨架。corekg 通过已有 `products/insgraph` submodule 及 Makefile/CI 转发验证，不建立对 corekg 包的依赖。

**Tech Stack:** TypeScript strict、Node.js >= 22、pnpm@11.14.0、Turborepo、Vitest、Zod、YAML、Pino、Kysely、pg、ESLint boundaries。

**Spec:** `docs/plans/2026-12-28-corekg-graph-migration-manifest.md`（M0 批次）；`docs/design/V1.0_图存储架构.md` §1–§2、§6；`docs/decisions/2026-12-27-product-relationship.md`。本计划只覆盖 M0；M1 语义核心及后续批次分别另起计划。

## Global Constraints

- InsGraph 独立 workspace/锁文件/CI：不依赖 `@corekg/*`、不读写 `corekg_v3`、不引用 corekg 根 tsconfig/eslint/锁文件；可复制中立框架代码，但必须在 InsGraph 仓库内自持实现。
- M0 只建根 workspace 配置与 `packages/framework`，不创建 `backend/*`、`frontend/*` 或业务模块空包。
- TypeScript 必须启用 `strict`、`noImplicitAny`、`strictNullChecks`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`noImplicitOverride`、`forceConsistentCasingInFileNames`、`noFallthroughCasesInSwitch`、`noUnusedLocals`、`noUnusedParameters`、`esModuleInterop`、`resolveJsonModule`、`skipLibCheck`、`declaration`、`sourceMap`。
- 迁移 forward-only：文件名 `v1.<minor>_<seq>__<action>.sql`；迁移表 `insgraph_schema_migrations`；advisory lock key `insgraph_schema`；每个文件 DDL 与迁移记录同事务；checksum 漂移拒绝启动；不写 down migration。
- 公开包入口只有 `src/index.ts`；禁止深层导入；测试连真实 PostgreSQL 时用 `TEST_DATABASE_URL` 守卫，缺环境 skip。
- 起始基线：corekg `d6a51ea41`（阶段 3 已提交），实施前 corekg 与 `products/insgraph` 工作树均须干净。
- 提交顺序：InsGraph 仓库先提交并推送，corekg 再更新 submodule 指针并提交；不得只更新指针而未推送对应提交。Tasks 1–4 在 InsGraph 仓库根执行；在 corekg 工作区内即 `products/insgraph`。
- 完成检查：InsGraph `pnpm lint && pnpm typecheck && pnpm test && pnpm build` 全过；corekg 根 `make check` 包含 InsGraph 检查且通过。

## Review Focus

- **缺失/空白配置**：`CONFIG_FILE` 指向不存在的文件必须报错；`DATABASE_URL`/`MIGRATIONS_DIR` 为空字符串视为未配置；YAML 与 env 同时存在时 env 优先；非法 `DATABASE_URL` fail-closed。对应测试放 Task 2。
- **SQL 拆分边界**：注释、单/双引号、dollar-quoted 函数体中的分号不得拆错；迁移排序 `v1.0_10` 必须在 `v1.0_2` 之后。对应测试放 Task 4。
- **迁移失败与 checksum 漂移**：迁移中途失败不得留下已执行 DDL 或迁移记录；已应用迁移文件内容变化必须报 `migration checksum mismatch`。对应测试放 Task 4。
- **日志泄密**：`password`、`token`、`authorization`、`cookie`、`secret`、`api_key`、`apiKey` 在顶层与嵌套字段必须输出 `[redacted]`。对应测试放 Task 3。
- **Public ID 碰撞重试**：回调连续返回 `undefined` 时最多重试 3 次后抛错；生成 ID 恒为 12 位 base62。对应测试放 Task 1。

## File Structure

- 根配置：`package.json`、`pnpm-workspace.yaml`、`turbo.json`、`tsconfig.base.json`、`eslint.config.js`、`Makefile`、`.github/workflows/ci.yml`、生成的 `pnpm-lock.yaml`。
- 框架包 `packages/framework/`：`package.json`、`tsconfig.json`、`tsconfig.build.json`；`src/index.ts`、`src/config/{load-config,server-config}.ts`、`src/logging/logger.ts`、`src/id/public-id.ts`、`src/db/{client,transaction,migrate}.ts`；`tests/{public-id,config,logger,migrate}.test.ts`。
- 文档：`AGENTS.md` 更新仓库现状；`docs/README.md` 已登记本计划。
- corekg：根 `Makefile`、`.github/workflows/ci.yml`（仅转发与安装 InsGraph 依赖，不改图谱业务代码）。

---

### Task 1: 独立 workspace 与 Public ID

**Files:**
- Create: `package.json`、`pnpm-workspace.yaml`、`turbo.json`、`tsconfig.base.json`、`eslint.config.js`、`Makefile`
- Create: `packages/framework/{package.json,tsconfig.json,tsconfig.build.json}`
- Create: `packages/framework/src/{index.ts,id/public-id.ts}`
- Test: `packages/framework/tests/public-id.test.ts`

**Interfaces:**
- Produces（由 `@insgraph/framework` 即 `packages/framework/src/index.ts` 导出）：
  - `createId(): string`
  - `isPublicId(value: string): boolean`
  - `withPublicIdRetry<T>(insert: (publicId: string) => Promise<T | undefined>, attempts?: number): Promise<T>`
- Workspace 根脚本：`lint: eslint .`、`typecheck: turbo run typecheck`、`test: turbo run test`、`build: turbo run build`。

- [ ] **Step 1: Write the failing test** in `packages/framework/tests/public-id.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { createId, isPublicId, withPublicIdRetry } from "../src/index.js";

describe("public id", () => {
  it("creates 12-char base62 ids", () => {
    const id = createId();
    expect(id).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(isPublicId(id)).toBe(true);
    expect(isPublicId("short")).toBe(false);
  });

  it("retries collisions and fails after attempts", async () => {
    const seen: string[] = [];
    const value = await withPublicIdRetry(async (id) => {
      seen.push(id);
      return seen.length < 3 ? undefined : "ok";
    });
    expect(value).toBe("ok");
    expect(seen).toHaveLength(3);
    await expect(withPublicIdRetry(async () => undefined)).rejects.toThrow(/3 attempts/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

先将根配置与 `packages/framework` 包配置落盘并执行 `pnpm install`，再运行：
`pnpm --filter @insgraph/framework test`
Expected: FAIL，`../src/index.js` 或导出缺失。

根配置按以下值固定：
- `package.json`：`private: true`、`type: "module"`、`packageManager: "pnpm@11.14.0"`、`engines.node: ">=22"`；`devDependencies` 与 corekg 根一致：`@types/node ^24.10.0`、`eslint ^10.16.0`、`eslint-import-resolver-typescript ^4.4.5`、`eslint-plugin-boundaries ^7.4.5`、`turbo ^2.11.13`、`typescript ^5.9.3`、`typescript-eslint ^8.74.0`。
- `pnpm-workspace.yaml`：packages 为 `packages/*`、`packages/modules/*`、`backend/*`、`backend/cli/*`、`backend/workers/*`、`frontend/*`；`allowBuilds` 至少 `esbuild: true`。
- `turbo.json`：`globalEnv: ["TEST_DATABASE_URL"]`；`build` 依赖 `^build` 且 output `dist/**`；`typecheck` 依赖 `^typecheck`；`test` 依赖 `^build`。
- `tsconfig.base.json`：`target ES2023`、`module NodeNext`、`moduleResolution NodeNext`、`lib ["ES2023"]`，其余 strict 开关按 Global Constraints 全开。
- `eslint.config.js`：复制 corekg `eslint.config.js` 的 boundaries elements 与 policies（`packages/shared`、`packages/framework`、`packages/contracts`、`packages/integrations`、`packages/modules/*/src/{domain,application,infrastructure,interfaces}`、`backend/*/src`、`backend/cli/*/src`、`frontend/*/src`），ignores 调整为本仓库 `**/dist/**`、`**/node_modules/**`、`docs/**`。
- `Makefile`：`install` 执行 `$(PNPM) install`；`lint`/`typecheck`/`test`/`build` 分别转发 `$(PNPM)` 同名脚本；`check: lint typecheck test build`。
- `packages/framework/package.json`：name `@insgraph/framework`、`private: true`、`type: "module"`、`main: "./dist/index.js"`、`types: "./src/index.ts"`、exports 仅 `"."`；scripts `build`/`typecheck`/`test`；dependencies `kysely ^0.29.9`、`pg ^8.23.1`、`pino ^10.4.0`、`yaml ^2.9.1`、`zod ^4.6.7`；devDependencies `@types/node ^24.10.0`、`@types/pg ^8.23.1`、`typescript ^5.9.3`、`vitest ^5.1.2`。
- `packages/framework/tsconfig.json` extends `../../tsconfig.base.json`、`noEmit: true`、include `["src","tests"]`；`tsconfig.build.json` extends `../../tsconfig.base.json`、`rootDir: "src"`、`outDir: "dist"`、include `["src"]`。

- [ ] **Step 3: Implement Public ID** in `packages/framework/src/id/public-id.ts` and export from `src/index.ts`

按 `../corekg/packages/framework/src/id/public-id.ts` 实现 12 位 base62 `createId`、`isPublicId` 与最多 `attempts=3` 次的 `withPublicIdRetry`（全部碰撞后抛 `failed to allocate a unique public id after ${attempts} attempts`）。

- [ ] **Step 4: Run tests and workspace checks**

Run: `pnpm --filter @insgraph/framework test && pnpm lint && pnpm typecheck && pnpm build`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json eslint.config.js Makefile packages/framework
git commit -m "chore: bootstrap independent workspace and framework"
```

### Task 2: 配置加载与 Server 配置

**Files:**
- Create: `packages/framework/src/config/{load-config.ts,server-config.ts}`
- Modify: `packages/framework/src/index.ts`
- Test: `packages/framework/tests/config.test.ts`

**Interfaces:**
- Consumes: Task 1 的包与测试运行方式。
- Produces:
  - `LoadConfigOptions { file?: string; env?: NodeJS.ProcessEnv; prefix?: string }`
  - `loadConfig<T>(schema: ZodType<T>, options?: LoadConfigOptions): T`
  - `flatten(value: unknown, prefix?: string): Record<string, unknown>`
  - `ServerConfig { service: string; host: string; port: number; env: string; logLevel: string; databaseUrl?: string; migrationsDir?: string }`
  - `loadServerConfig(service: string, env?: NodeJS.ProcessEnv): ServerConfig`
- 默认值：`HOST=0.0.0.0`、`PORT=8080`、`NODE_ENV=development`、`LOG_LEVEL=info`；`DATABASE_URL` 必须是合法 URL（空字符串视为未配置）；`MIGRATIONS_DIR` 可为任意字符串（空字符串视为未配置）；`CONFIG_FILE` 只用于定位 YAML，不进入配置值。

- [ ] **Step 1: Write the failing test** in `packages/framework/tests/config.test.ts`

```ts
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { loadConfig, loadServerConfig } from "../src/index.js";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

it("reads yaml and lets env win with prefix support", async () => {
  const dir = await mkdtemp(join(tmpdir(), "insgraph-config-"));
  dirs.push(dir);
  const file = join(dir, "config.yaml");
  await writeFile(file, "server:\n  port: 7000\nlog:\n  level: debug\n");
  const schema = z.object({
    SERVER_PORT: z.coerce.number(),
    LOG_LEVEL: z.string(),
    EXTRA: z.string().optional(),
  });
  const config = loadConfig(schema, {
    file,
    env: { ING_SERVER_PORT: "9000", ING_EXTRA: "x", OTHER: "ignored" },
    prefix: "ING_",
  });
  expect(config).toEqual({ SERVER_PORT: 9000, LOG_LEVEL: "debug", EXTRA: "x" });
});

it("fails when CONFIG_FILE does not exist", () => {
  expect(() => loadConfig(z.object({}), { file: "/no/such/config.yaml", env: {} })).toThrow(
    /config file not found/,
  );
});

it("fills server defaults and treats blank optionals as unset", () => {
  expect(
    loadServerConfig("insgraph", { DATABASE_URL: "", MIGRATIONS_DIR: "" }),
  ).toEqual({
    service: "insgraph",
    host: "0.0.0.0",
    port: 8080,
    env: "development",
    logLevel: "info",
  });
  expect(
    loadServerConfig("insgraph", { DATABASE_URL: "postgres://u:p@localhost:5432/insgraph" }),
  ).toMatchObject({ databaseUrl: "postgres://u:p@localhost:5432/insgraph" });
  expect(() => loadServerConfig("insgraph", { DATABASE_URL: "not-a-url" })).toThrow();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @insgraph/framework test -- tests/config.test.ts`
Expected: FAIL，`loadConfig`/`loadServerConfig` 未导出。

- [ ] **Step 3: Implement config loader and server config**

`load-config.ts` 按 `../corekg/packages/framework/src/config/load-config.ts`：读取 `options.file ?? env.CONFIG_FILE` 的 YAML（不存在抛 `config file not found: ${file}`），递归 flatten 为 `UPPER_SNAKE`（`log.level -> LOG_LEVEL`）；`prefix` 存在时只读取带前缀环境变量并剥离前缀，跳过 `CONFIG_FILE`；`schema.parse({ ...fromFile, ...fromEnv })` 使 env 覆盖 YAML。`server-config.ts` 使用 `z.preprocess` 将空字符串转 `undefined` 处理可选字段，并从两文件导出类型/函数到 `src/index.ts`。

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @insgraph/framework test -- tests/config.test.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add packages/framework/src/config packages/framework/src/index.ts packages/framework/tests/config.test.ts
git commit -m "feat(framework): add config and server config loader"
```

### Task 3: 日志器与敏感字段脱敏

**Files:**
- Create: `packages/framework/src/logging/logger.ts`
- Modify: `packages/framework/src/index.ts`
- Test: `packages/framework/tests/logger.test.ts`

**Interfaces:**
- Consumes: Task 1 包与测试运行方式。
- Produces:
  - `LoggerOptions { service: string; level?: string; env?: string; destination?: DestinationStream }`
  - `createLogger(options: LoggerOptions): Logger`（`Logger` 重导出自 `pino`）
- 日志行含 `base.service` 与可选 `base.env`，ISO 时间；脱敏路径覆盖 `password`、`token`、`authorization`、`cookie`、`set-cookie`、`secret`、`api_key`、`apiKey`、`key_hash`、`password_hash` 的顶层及最多 3 层嵌套字段，censor 为 `[redacted]`。

- [ ] **Step 1: Write the failing test** in `packages/framework/tests/logger.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/index.js";

it("writes service metadata and redacts nested secrets", () => {
  const lines: string[] = [];
  const logger = createLogger({
    service: "insgraph",
    level: "info",
    destination: { write(line: string) { lines.push(line); } },
  });
  logger.info(
    {
      password: "s3cret",
      headers: { authorization: "Bearer x" },
      nested: { token: "t" },
      ok: "yes",
    },
    "hello",
  );
  const line = JSON.parse(lines.join(""));
  expect(line.service).toBe("insgraph");
  expect(line.password).toBe("[redacted]");
  expect(line.headers.authorization).toBe("[redacted]");
  expect(line.nested.token).toBe("[redacted]");
  expect(line.ok).toBe("yes");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @insgraph/framework test -- tests/logger.test.ts`
Expected: FAIL，`createLogger` 未导出。

- [ ] **Step 3: Implement logger**

按 `../corekg/packages/framework/src/logging/logger.ts` 的 pino 配置复制 `REDACT.paths` 与 `censor: "[redacted]"`，保留 `base: { service, ...(env) }`、`timestamp: pino.stdTimeFunctions.isoTime`；不引入 corekg 的 request-context/OpenTelemetry 依赖与 mixin。导出 `createLogger` 与 `LoggerOptions`，并从 `src/index.ts` 导出。

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @insgraph/framework test -- tests/logger.test.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add packages/framework/src/logging packages/framework/src/index.ts packages/framework/tests/logger.test.ts
git commit -m "feat(framework): add redacting logger"
```

### Task 4: PostgreSQL 连接、事务与迁移执行器

**Files:**
- Create: `packages/framework/src/db/{client.ts,transaction.ts,migrate.ts}`
- Modify: `packages/framework/src/index.ts`
- Test: `packages/framework/tests/migrate.test.ts`

**Interfaces:**
- Consumes: Task 1 包依赖 `kysely`、`pg`。
- Produces:
  - `Database = Record<string, unknown>`、`Db = Kysely<Database>`、`DbOptions { max?: number; connectionTimeoutMillis?: number; onPoolError?: (error: Error) => void }`
  - `createDb(url: string, options?: DbOptions): Db`（连接超时默认 5000ms、`keepAlive: true`，pool `error` 与 `connect` 客户端 `error` 均有监听）
  - `destroyDb(db: Db): Promise<void>`
  - `withTransaction<T>(db: Db, fn: (trx: Transaction<Database>) => Promise<T>): Promise<T>`
  - `Migration { version: string; file: string; checksum: string }`
  - `discoverMigrations(dir: string): Promise<Migration[]>`
  - `runMigrations(db: Db, dir: string): Promise<void>`
  - `splitStatements(script: string): string[]`
- 迁移文件名匹配 `/^v1\..*\.sql$/`，数字排序；版本为去掉 `.sql` 的文件名；checksum 为文件内容 SHA-256；表 `insgraph_schema_migrations(version varchar(64) pk, checksum varchar(64) not null, applied_at timestamptz not null default now())`；锁 `pg_advisory_lock(hashtext('insgraph_schema'))`；每个迁移文件在独立事务内逐语句执行并写记录，失败回滚；已存在版本 checksum 不一致抛 `migration checksum mismatch: ${version}`。

- [ ] **Step 1: Write the failing test** in `packages/framework/tests/migrate.test.ts`

```ts
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDb,
  destroyDb,
  discoverMigrations,
  runMigrations,
  splitStatements,
} from "../src/index.js";

const dirs: string[] = [];
async function migrationsDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "insgraph-migrations-"));
  dirs.push(dir);
  await Promise.all(Object.entries(files).map(([name, content]) => writeFile(join(dir, name), content)));
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("discoverMigrations", () => {
  it("sorts v1 files numerically, ignores other files and checksums contents", async () => {
    const dir = await migrationsDir({
      "v1.0_10__ten.sql": "select 10;",
      "v1.0_2__second.sql": "select 2;",
      "v1.0_1__first.sql": "select 1;",
      "legacy.sql": "select 0;",
    });
    const migrations = await discoverMigrations(dir);
    expect(migrations.map((m) => m.version)).toEqual([
      "v1.0_1__first",
      "v1.0_2__second",
      "v1.0_10__ten",
    ]);
    expect(migrations[0]?.checksum).toBe(createHash("sha256").update("select 1;").digest("hex"));
  });
});

describe("splitStatements", () => {
  it("keeps quoted, dollar-quoted and commented semicolons correct", () => {
    expect(splitStatements("select 1; select 'a;b';")).toEqual(["select 1", "select 'a;b'"]);
    expect(
      splitStatements("create function f() returns void as $$ begin perform 1; end; $$ language plpgsql;"),
    ).toEqual(["create function f() returns void as $$ begin perform 1; end; $$ language plpgsql"]);
    expect(splitStatements("select 1--c\nfrom t;\n/* x;y */ select 2;")).toEqual([
      "select 1 from t",
      "select 2",
    ]);
  });
});

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)("runMigrations", () => {
  it("applies once, rolls back failed migration and rejects checksum drift", async () => {
    const dir = await migrationsDir({
      "v1.0_1__probe.sql":
        "create table m0_probe (id int primary key); insert into missing_table values (1);",
    });
    const db = createDb(databaseUrl as string);
    try {
      await sql`drop table if exists m0_probe`.execute(db);
      await sql`drop table if exists insgraph_schema_migrations`.execute(db);
      await expect(runMigrations(db, dir)).rejects.toThrow();
      const table = await sql<{ name: string | null }>`select to_regclass('m0_probe') as name`.execute(db);
      expect(table.rows[0]?.name).toBeNull();
      const recorded = await sql<{ n: number }>`
        select count(*)::int as n from insgraph_schema_migrations
      `.execute(db);
      expect(recorded.rows[0]?.n).toBe(0);
      await writeFile(
        join(dir, "v1.0_1__probe.sql"),
        "create table m0_probe (id int primary key); insert into m0_probe values (1);",
      );
      await runMigrations(db, dir);
      await runMigrations(db, dir);
      await writeFile(
        join(dir, "v1.0_1__probe.sql"),
        "create table m0_probe (id bigint primary key); insert into m0_probe values (1);",
      );
      await expect(runMigrations(db, dir)).rejects.toThrow(/checksum mismatch/i);
    } finally {
      await sql`drop table if exists m0_probe`.execute(db);
      await sql`drop table if exists insgraph_schema_migrations`.execute(db);
      await destroyDb(db);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @insgraph/framework test -- tests/migrate.test.ts`
Expected: FAIL，DB 模块与导出缺失（无 `TEST_DATABASE_URL` 时 PG 用例 skip，但导入仍失败）。

- [ ] **Step 3: Implement DB and migration runner**

`client.ts`、`transaction.ts`、`migrate.ts` 按 `../corekg/packages/framework/src/db/` 实现，替换常量：`LOCK_KEY = "insgraph_schema"`、迁移表 `insgraph_schema_migrations`、文件名正则 `/^v1\..*\.sql$/`；`splitStatements` 原样保留对行/块注释、单双引号、dollar-quoted body 的处理。所有导出从 `src/index.ts` 暴露。

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @insgraph/framework test -- tests/migrate.test.ts`
Expected: 非 PG 用例 PASS；设置 `TEST_DATABASE_URL` 时迁移用例 PASS，否则 skip。随后运行 `pnpm lint && pnpm typecheck && pnpm test && pnpm build`，预期全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add packages/framework/src/db packages/framework/src/index.ts packages/framework/tests/migrate.test.ts
git commit -m "feat(framework): add postgres client and migration runner"
```

### Task 5: InsGraph CI、文档状态与 corekg 转发接入

**Files:**
- Create: `.github/workflows/ci.yml`（InsGraph）
- Modify: `AGENTS.md`（InsGraph 仓库现状）
- Modify: `/root/go/src/corekg/Makefile`、`/root/go/src/corekg/.github/workflows/ci.yml`（corekg 根，路径相对 corekg）
- Test: 无新增单测；以独立检查与 corekg 转发检查验收

**Interfaces:**
- Consumes: Tasks 1–4 的根脚本与 framework 测试。
- Produces:
  - InsGraph `.github/workflows/ci.yml`：`on: [push, pull_request]`，job `check` 使用 `pgvector/pgvector:pg16` 服务（`POSTGRES_DB=insgraph_test`、`POSTGRES_USER=insgraph`、`POSTGRES_PASSWORD=insgraph`、端口 `5432:5432`、健康检查 `pg_isready -U insgraph -d insgraph_test`），env `TEST_DATABASE_URL=postgres://insgraph:insgraph@127.0.0.1:5432/insgraph_test`；steps 为 `actions/checkout@v4`、`pnpm/action-setup@v4`、`actions/setup-node@v4`（node 22、cache pnpm）、`pnpm install --frozen-lockfile`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`。
  - corekg `Makefile`：`install` 追加 `$(PNPM) -C products/insgraph install --frozen-lockfile`；新增 `insgraph-check: $(MAKE) -C products/insgraph check`；`check: lint typecheck test build insgraph-check`。
  - corekg CI `check` job：在 `pnpm install --frozen-lockfile` 后添加 `pnpm -C products/insgraph install --frozen-lockfile`；在 `pnpm build` 后添加 `make -C products/insgraph check`。M0 复用该 job 的 `TEST_DATABASE_URL`（迁移测试使用独立表名并清理）；M1 引入真实 InsGraph 迁移时改为独立数据库服务。

- [ ] **Step 1: Write InsGraph CI workflow and update repository status**

创建 `.github/workflows/ci.yml`（内容按 Interfaces 固定）；把 InsGraph `AGENTS.md` 中“当前仓库只有 `.gitignore` 与 `docs/`，尚无 `package.json`、源码或 workspace 配置”及“仓库目前仍无源码”等状态改为：已建立独立 pnpm/Turborepo workspace 与 `@insgraph/framework`（config/logging/id/db migrate）；业务模块按 M1 起按需落地，不创建空服务或空模块骨架。保留产品关系、仓库形态与工程约束段落。

- [ ] **Step 2: Run InsGraph full checks**

Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`
Expected: 全部 PASS；若本机设置 `TEST_DATABASE_URL`，迁移用例也必须 PASS。

- [ ] **Step 3: Modify corekg Makefile and CI**

按 Interfaces 修改 corekg `Makefile` 与 `.github/workflows/ci.yml`；只改这两处，不触碰图谱业务代码。

- [ ] **Step 4: Verify forwarding and corekg baseline**

Run（corekg 根）: `make -C products/insgraph check`
Expected: 全部 PASS。
Run（corekg 根）: `make check`
Expected: corekg 四项检查与 InsGraph 检查全部 PASS。

- [ ] **Step 5: Commit, push InsGraph first, then update corekg submodule**

在 InsGraph 仓库：

```bash
git add .github/workflows/ci.yml AGENTS.md
git commit -m "chore: add independent CI baseline"
git push origin main
```

在 corekg 根（若在独立 clone 完成 InsGraph 改动，先 `git -C products/insgraph pull --ff-only`；在 `products/insgraph` 内完成则工作树已在新提交）：

```bash
git add Makefile .github/workflows/ci.yml products/insgraph
git commit -m "chore: check InsGraph submodule in corekg"
```

Expected: `git -C products/insgraph status --short` 为空；corekg 提交只含上述路径，submodule 指针指向刚推送的 InsGraph 提交。
