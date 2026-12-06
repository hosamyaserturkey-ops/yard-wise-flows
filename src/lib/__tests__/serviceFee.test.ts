import { describe, expect, it, vi } from "vitest";

// The dialog's module pulls in the Supabase client, which needs a browser.
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { getServiceFeeConfig, SERVICE_FEE } from "@/components/DemurrageCollectionDialog";
import { SHIPPING_LINES } from "@/lib/shippingLines";

describe("service fee", () => {
  it("is 7 JOD by default", () => {
    expect(SERVICE_FEE).toBe(7);
  });

  it("is 5 JOD for WEL", () => {
    expect(getServiceFeeConfig("WEL").total).toBe(5);
  });

  it("is 7 JOD for every other shipping line, WOM included", () => {
    for (const line of SHIPPING_LINES.filter((l) => l !== "WEL")) {
      expect(getServiceFeeConfig(line).total).toBe(7);
    }
    expect(getServiceFeeConfig("WOM").total).toBe(7);
    expect(getServiceFeeConfig(null).total).toBe(7);
    expect(getServiceFeeConfig("SOMETHING NEW").total).toBe(7);
  });
});
