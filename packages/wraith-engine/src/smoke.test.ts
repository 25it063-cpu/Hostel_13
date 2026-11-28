import { describe, expect, it } from "vitest";
import { WRAITH_ENGINE_VERSION } from "./index";

describe("Wraith Engine", () => {
  it("exposes a version", () => {
    expect(WRAITH_ENGINE_VERSION).toBe("0.0.1");
  });
});
