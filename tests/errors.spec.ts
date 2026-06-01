import { describe, it, expect } from "vitest";
import {
  classifyError,
  RateLimitError,
  AuthError,
  TransientError,
  FatalError
} from "../src/lib/errors.js";

describe("classifyError", () => {
  it("maps 429 to RateLimitError", () => {
    const err = classifyError({ status: 429, message: "too many" }, "openai");
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retriable).toBe(true);
  });

  it("reads Retry-After header in milliseconds", () => {
    const err = classifyError(
      { status: 429, message: "x", headers: { "retry-after": "2" } },
      "openai"
    );
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfterMs).toBe(2_000);
  });

  it("maps 401 to AuthError (not retriable)", () => {
    const err = classifyError({ status: 401, message: "unauth" }, "calcom");
    expect(err).toBeInstanceOf(AuthError);
    expect(err.retriable).toBe(false);
  });

  it("maps 403 to AuthError", () => {
    const err = classifyError({ status: 403 }, "calcom");
    expect(err).toBeInstanceOf(AuthError);
  });

  it("maps 5xx to TransientError (retriable)", () => {
    expect(classifyError({ status: 500 }, "x")).toBeInstanceOf(TransientError);
    expect(classifyError({ status: 503 }, "x")).toBeInstanceOf(TransientError);
  });

  it("maps connection errors to TransientError", () => {
    expect(classifyError({ code: "ECONNRESET" }, "x")).toBeInstanceOf(TransientError);
    expect(classifyError({ code: "ETIMEDOUT" }, "x")).toBeInstanceOf(TransientError);
  });

  it("maps 4xx (non-429) to FatalError", () => {
    const err = classifyError({ status: 400, message: "bad req" }, "supabase");
    expect(err).toBeInstanceOf(FatalError);
    expect(err.retriable).toBe(false);
  });

  it("passes through ClassifiedError unchanged", () => {
    const original = new FatalError("already classified");
    const reclassified = classifyError(original, "ignored");
    expect(reclassified).toBe(original);
  });
});
