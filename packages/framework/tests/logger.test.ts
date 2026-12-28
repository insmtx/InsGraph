import { expect, it } from "vitest";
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
      deep: {
        a: {
          b: {
            "set-cookie": "sid=1",
            apiKey: "k",
            key_hash: "h",
            password_hash: "ph",
          },
        },
      },
      ok: "yes",
    },
    "hello",
  );
  const line = JSON.parse(lines.join(""));
  expect(line.service).toBe("insgraph");
  expect(line.password).toBe("[redacted]");
  expect(line.headers.authorization).toBe("[redacted]");
  expect(line.nested.token).toBe("[redacted]");
  expect(line.deep.a.b["set-cookie"]).toBe("[redacted]");
  expect(line.deep.a.b.apiKey).toBe("[redacted]");
  expect(line.deep.a.b.key_hash).toBe("[redacted]");
  expect(line.deep.a.b.password_hash).toBe("[redacted]");
  expect(line.ok).toBe("yes");
});
