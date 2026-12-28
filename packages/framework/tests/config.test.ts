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

describe("config", () => {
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
});
