import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { portDataSchema } from "@/lib/portDataSchema";

const valid = { containerNumber: " MSKU1234567 ", shippingLine: "SLG", containerType: "20GP", portArrivalDate: "2026-12-01", freeDays: "7" };
const message = (freeDays: unknown) => {
  const r = portDataSchema.safeParse({ ...valid, freeDays });
  return r.success ? null : r.error.issues.map((i) => i.message);
};

describe("portDataSchema", () => {
  it("accepts a typed entry, trimming the number and reading free days as a number", () => {
    const r = portDataSchema.safeParse(valid);
    expect(r.success && r.data).toEqual({ ...valid, containerNumber: "MSKU1234567", freeDays: 7 });
  });

  it("asks for free days when the box is empty, rather than reading it as 0", () => {
    expect(message("")).toEqual(["Free days are required"]);
    expect(message("   ")).toEqual(["Free days are required"]);
  });

  it("explains what is wrong with the free days typed", () => {
    expect(message("abc")).toEqual(["Free days must be a number"]);
    expect(message("1.5")).toEqual(["Free days must be a whole number"]);
    expect(message("-1")).toEqual(["Free days can't be negative"]);
    expect(message("400")).toEqual(["Free days can't be more than 365"]);
  });

  it("rejects a container number that is not 4 letters and 7 digits", () => {
    expect(portDataSchema.safeParse({ ...valid, containerNumber: "MSKU123" }).success).toBe(false);
  });
});
