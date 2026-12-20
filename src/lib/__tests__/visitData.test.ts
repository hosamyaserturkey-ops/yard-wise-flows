import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const API_MAX_ROWS = 1000;
/** Longest `.in()` list any request sent — the numbers travel in the URL. */
let longestInList = 0;

const valueAt = (row: Row, path: string): unknown =>
  path.split(".").reduce<unknown>((v, k) => (v as Row | null | undefined)?.[k], row);

/** Minimal PostgREST stand-in: applies the filters, and like the real API never
 *  returns more than 1,000 rows from one request. */
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const orders: { col: string; asc: boolean }[] = [];
  const matching = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
  const q = {
    select: () => q,
    eq: (c: string, v: unknown) => (filters.push((r) => valueAt(r, c) === v), q),
    is: (c: string, v: unknown) => (filters.push((r) => valueAt(r, c) === v), q),
    in: (c: string, vs: unknown[]) => {
      longestInList = Math.max(longestInList, vs.length);
      filters.push((r) => vs.includes(valueAt(r, c)));
      return q;
    },
    order: (col: string, o?: { ascending?: boolean }) => (orders.push({ col, asc: o?.ascending ?? true }), q),
    range: async (lo: number, hi: number) => {
      const rows = matching();
      rows.sort((a, b) => {
        for (const { col, asc } of orders) {
          const x = String(valueAt(a, col)), y = String(valueAt(b, col));
          if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
      return { data: rows.slice(lo, Math.min(hi + 1, lo + API_MAX_ROWS)), error: null };
    },
    // A select awaited without .range() still stops at 1,000 rows.
    then: (resolve: (v: unknown) => void) =>
      resolve({ data: matching().slice(0, API_MAX_ROWS), error: null }),
  };
  return q;
}

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

const { fetchAllVisits, fetchDemurrageInputs, fetchPaymentsFor, owedForVisit, sumPaidByContainer } = await import("../visitData");
const { calculateDemurrage } = await import("../demurrage");

const YARD = "yard-a";
const num = (i: number) => `TEST${String(i).padStart(7, "0")}`;
const id = (i: number) => String(i).padStart(6, "0");

/** Visit i gated in i hours after the first, so a higher i is newer. */
const visit = (i: number, status: "in-yard" | "out") => ({
  id: id(i),
  container_id: `c-${i}`,
  yard_id: YARD,
  ticket_number: i,
  gate_in_time: new Date(Date.UTC(2026, 6, 1) + i * 3_600_000).toISOString(),
  gate_out_time: status === "out" ? "2026-12-01T00:00:00.000Z" : null,
  status,
  free_days: 0,
  containers: { container_number: num(i), container_type: "40HC", shipping_line: "OSC" },
});

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  longestInList = 0;
});

describe("fetchAllVisits", () => {
  it("loads every visit past the API's 1,000-row cap, newest first", async () => {
    // Same shape as the live yard: 1,157 in the yard, 371 gated out.
    tables.container_visits = [
      ...Array.from({ length: 1157 }, (_, i) => visit(i, "in-yard")),
      ...Array.from({ length: 371 }, (_, i) => visit(1157 + i, "out")),
    ];

    const visits = await fetchAllVisits();

    expect(visits).toHaveLength(1528);
    expect(visits.filter((c) => c.status === "in-yard")).toHaveLength(1157);
    expect(visits.filter((c) => c.status === "out")).toHaveLength(371);
    // The oldest visit is the one a single capped select would have dropped.
    expect(visits[0].containerNumber).toBe(num(1527));
    expect(visits[visits.length - 1].containerNumber).toBe(num(0));
  });
});

describe("fetchDemurrageInputs", () => {
  it("finds port data and payments for every container, a batch of numbers at a time", async () => {
    const numbers = Array.from({ length: 1528 }, (_, i) => num(i));
    tables.container_port_data = [
      ...numbers.map((n, i) => ({
        id: id(i), container_number: n, port_arrival_date: "2026-11-01", free_days: 7,
        shipping_line: "OSC", yard_id: YARD,
      })),
      // Another yard's copy of the first box must not leak in.
      { id: "999999", container_number: num(0), port_arrival_date: "2026-01-01", free_days: 0,
        shipping_line: "OSC", yard_id: "yard-b" },
    ];
    tables.demurrage_payments = [
      { id: "p1", container_number: num(0), total_collected: 10, voided_at: null },
      { id: "p2", container_number: num(1527), total_collected: 25, voided_at: null },
      { id: "p3", container_number: num(1527), total_collected: 99, voided_at: "2026-12-02" },
    ];

    // Repeat visits of a box share a number; it's only looked up once.
    const { port, payments } = await fetchDemurrageInputs([...numbers, num(5)], YARD);

    expect(port).toHaveLength(1528);
    expect(port.every((r) => r.yard_id === YARD)).toBe(true);
    expect(payments.map((p) => p.total_collected).sort()).toEqual([10, 25]);
    expect(longestInList).toBeLessThanOrEqual(100);
  });

  it("looks across every yard when none is selected", async () => {
    tables.container_port_data = [
      { id: "1", container_number: num(0), port_arrival_date: "2026-11-01", free_days: 7, shipping_line: "OSC", yard_id: YARD },
      { id: "2", container_number: num(1), port_arrival_date: "2026-11-01", free_days: 7, shipping_line: "OSC", yard_id: "yard-b" },
    ];
    tables.demurrage_payments = [];

    const { port } = await fetchDemurrageInputs([num(0), num(1)], null);
    expect(port.map((r) => r.container_number)).toEqual([num(0), num(1)]);
  });
});

describe("fetchPaymentsFor / sumPaidByContainer", () => {
  it("totals non-voided payments for every container, past the 1,000-row cap", async () => {
    // 1,200 containers, each paid twice — 2,400 payment rows in all.
    const numbers = Array.from({ length: 1200 }, (_, i) => num(i));
    tables.demurrage_payments = numbers.flatMap((n, i) => [
      { id: `a${id(i)}`, container_number: n, total_collected: 10, voided_at: null },
      { id: `b${id(i)}`, container_number: n, total_collected: "5.5", voided_at: null },
      { id: `v${id(i)}`, container_number: n, total_collected: 999, voided_at: "2026-12-01" },
    ]);

    const paid = sumPaidByContainer(await fetchPaymentsFor(numbers));

    expect(Object.keys(paid)).toHaveLength(1200);
    expect(paid[num(0)]).toBe(15.5);
    expect(paid[num(1199)]).toBe(15.5);
    expect(longestInList).toBeLessThanOrEqual(100);
  });
});

describe("owedForVisit", () => {
  const visit = {
    shippingLine: "HKY" as const,
    containerType: "40HC",
    gateInTime: new Date("2026-11-30T10:00:00"),
    portArrivalDate: "2026-11-01",
    freeDays: 21,
  };

  it("falls back to the visit's own arrival date when the box isn't on the port list", () => {
    const owed = owedForVisit(visit, undefined);
    expect(owed).toBeGreaterThan(0);
    expect(owed).toBe(calculateDemurrage("HKY", "40HC", "2026-11-01", visit.gateInTime, 21).totalJOD);
  });

  it("uses the port list's row when there is one", () => {
    const owed = owedForVisit(visit, { port_arrival_date: "2026-11-20", free_days: 21 });
    // 11 days from the list's arrival date: inside free time.
    expect(owed).toBe(0);
  });

  it("is unknown with no arrival date anywhere, or for a line without a tariff", () => {
    expect(owedForVisit({ ...visit, portArrivalDate: undefined }, undefined)).toBeUndefined();
    expect(owedForVisit({ ...visit, shippingLine: "7Seas" as never }, undefined)).toBeUndefined();
  });
});
