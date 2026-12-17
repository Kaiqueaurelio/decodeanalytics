import { describe, expect, it } from "vitest";
import { NVIDIA_DEFAULT_MODEL } from "./ai-gateway.server";

describe("modelo NVIDIA", () => {
  it("não usa modelo em fim de vida", () => {
    expect(NVIDIA_DEFAULT_MODEL).not.toBe("mistralai/mistral-large-4-1t-a52b");
    expect(NVIDIA_DEFAULT_MODEL).toContain("/");
  });
});
