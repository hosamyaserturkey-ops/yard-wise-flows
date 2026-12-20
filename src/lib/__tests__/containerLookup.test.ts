import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
/** Tables whose requests fail, as a dropped connection would. */
const failing = new Set<string>();

/** Minimal PostgREST stand-in for the single-row lookups gate-in makes. */
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const orders: { col: string; asc: boolean }[] = [];
  let limit = Infinity;
  const run = () => {
    if (failing.has(table)) return { data: null, error: { message: `network error on ${table}` } };
    const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
    rows.sort((a, b) => {
      for (const { col, asc } of orders) {
        const x = String(a[col]), y = String(b[col]);
        if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
      }
      return 0;
    });
    return { data: rows.slice(0, limit), error: null };
  };
  const q = {
    select: () => q,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
    is: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    gt: (c: string, v: string) => (filters.push((r) => String(r[c]) > v), q),
    order: (col: string, o?: { ascending?: boolean }) => (orders.push({ col, asc: o?.ascending ?? true }), q),
    limit: (n: number) => ((limit = n), q),
    maybeSingle: async () => {
      const { data, error } = run();
      return { data: data?.[0] ?? null, error };
    },
    then: (resolve: (v: unknown) => void) => resolve(run()),
  };
  return q;
}

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

const { lookupContainer } = await import("../containerLookup");

const YARD = "yard-a";
const NUM = "ABCU1234567";

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  failing.clear();
  tables.container_port_data = [
    { container_number: NUM, yard_id: YARD, port_arrival_date: "2026-11-01", free_days: 21,
      daily_demurrage: 0, shipping_line: "OSC", container_type: "40HC", updated_at: "2026-11-02" },
  ];
  tables.containers = [{ id: "c1", container_number: NUM }];
  tables.container_visits = [
    { id: "v1", container_id: "c1", gate_in_time: "2026-08-01T10:00:00Z", gate_out_time: "2026-09-01T10:00:00Z" },
  ];
  tables.demurrage_payments = [
    { container_number: NUM, created_at: "2026-11-20T09:00:00Z", voided_at: null },
    { container_number: NUM, created_at: "2026-11-25T09:00:00Z", voided_at: "2026-11-26T09:00:00Z" },
  ];
  tables.inspector_checks = [
    { container_number: NUM, status: "approved", grade: "A", container_type: "40HC", created_at: "2026-11-19T08:00:00Z" },
    { container_number: NUM, status: "approved", grade: "B", container_type: "40HC", created_at: "2026-08-15T08:00:00Z" },
  ];
});

describe("lookupContainer", () => {
  it("returns port data, yard status, the latest valid payment and this trip's inspection", async () => {
    const r = await lookupContainer(` ${NUM.toLowerCase()} `, YARD);

    expect(r.portData?.shipping_line).toBe("OSC");
    expect(r.alreadyInYard).toBe(false);
    expect(r.gateInTimes).toEqual([new Date("2026-08-01T10:00:00Z")]);
    // The voided payment is ignored.
    expect(r.lastDemurragePaymentAt).toEqual(new Date("2026-11-20T09:00:00Z"));
    // Only the check made after the last gate-out counts.
    expect(r.inspection).toEqual({ status: "approved", grade: "A", container_type: "40HC" });
  });

  it.each(["container_port_data", "containers", "container_visits", "demurrage_payments", "inspector_checks"])(
    "throws when the %s request fails, instead of reporting nothing found",
    async (table) => {
      failing.add(table);
      await expect(lookupContainer(NUM, YARD)).rejects.toMatchObject({ message: `network error on ${table}` });
    },
  );

  it("reports an open visit as already in yard", async () => {
    tables.container_visits.push({ id: "v2", container_id: "c1", gate_in_time: "2026-11-21T10:00:00Z", gate_out_time: null });
    const r = await lookupContainer(NUM, YARD);
    expect(r.alreadyInYard).toBe(true);
  });
});
