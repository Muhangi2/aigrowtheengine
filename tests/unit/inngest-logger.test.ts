import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "@/lib/logger";
import { inngestLogger } from "@/inngest/logger";

afterEach(() => vi.restoreAllMocks());

describe("inngestLogger", () => {
  it("keeps error details that would otherwise log as {}", () => {
    const spy = vi.spyOn(logger, "error").mockImplementation(() => {});
    inngestLogger.error("Inngest step error", { error: new Error("Unknown argument `errorDetails`") });
    expect(spy).toHaveBeenCalledWith("Inngest step error", {
      error: expect.objectContaining({ name: "Error", message: "Unknown argument `errorDetails`" }),
    });
  });

  it("supports pino-style (context, message) calls", () => {
    const spy = vi.spyOn(logger, "info").mockImplementation(() => {});
    inngestLogger.info({ workflowRunId: "r1" }, "Workflow started");
    expect(spy).toHaveBeenCalledWith("Workflow started", { workflowRunId: "r1" });
  });

  it("logs a bare Error with its message", () => {
    const spy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    inngestLogger.warn(new Error("boom"));
    expect(spy).toHaveBeenCalledWith("boom", { error: expect.objectContaining({ message: "boom" }) });
  });
});
