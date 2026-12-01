import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

const { cancelInspection } = await import("../inspections");

describe("cancelInspection", () => {
  beforeEach(() => rpc.mockReset());

  it("cancels through the cancel_inspection RPC with a trimmed reason", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(cancelInspection({ checkId: "c1", reason: "  wrong number  " })).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("cancel_inspection", { _check_id: "c1", _reason: "wrong number" });
  });

  it("passes the database's refusal through", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: "This inspection is no longer approved — it may already have been cancelled." },
    });
    await expect(cancelInspection({ checkId: "c1", reason: "wrong number" })).resolves.toEqual({
      ok: false,
      error: "This inspection is no longer approved — it may already have been cancelled.",
    });
  });
});
