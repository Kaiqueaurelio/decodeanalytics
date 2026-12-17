import { describe, expect, it } from "vitest";
import { NVIDIA_DEFAULT_MODEL, NVIDIA_FALLBACK_MODEL } from "./ai-gateway.server";

describe("modelo NVIDIA", () => {
  it("não usa modelo em fim de vida e reserva é diferente do principal", () => {
    expect(NVIDIA_DEFAULT_MODEL).not.toBe("mistralai/mistral-large-4-1t-a52b");
    expect(NVIDIA_DEFAULT_MODEL).not.toBe("meta/llama-3.1-8b-instruct");
    expect(NVIDIA_FALLBACK_MODEL).not.toBe(NVIDIA_DEFAULT_MODEL);
  });
});
