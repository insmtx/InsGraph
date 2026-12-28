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
