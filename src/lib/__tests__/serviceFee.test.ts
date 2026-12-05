import { describe, expect, it, vi } from "vitest";

// The dialog's module pulls in the Supabase client, which needs a browser.
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { getServiceFeeConfig, SERVICE_FEE } from "@/components/DemurrageCollectionDialog";
import { SHIPPING_LINES } from "@/lib/shippingLines";

describe("service fee", () => {
  it("is 7 JOD", () => {
    expect(SERVICE_FEE).toBe(7);
  });

  it("is the same 7 JOD for every shipping line, WOM included", () => {
    for (const line of SHIPPING_LINES) {
      expect(getServiceFeeConfig(line).total).toBe(7);
    }
    expect(getServiceFeeConfig("WOM").total).toBe(7);
    expect(getServiceFeeConfig(null).total).toBe(7);
    expect(getServiceFeeConfig("SOMETHING NEW").total).toBe(7);
  });
});
