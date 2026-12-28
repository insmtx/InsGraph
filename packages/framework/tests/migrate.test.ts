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
