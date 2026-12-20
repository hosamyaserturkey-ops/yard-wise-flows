import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { mapVisit, VISIT_WITH_CONTAINER, type VisitJoinRow } from "@/lib/containerMap";
import type { Container } from "@/types/container";
import { calculateDemurrage, hasDemurrageRules } from "@/lib/demurrage";

/**
 * Container numbers go in the request URL, so a whole yard's worth in one
 * `.in()` would make the URL too long. Look them up a batch at a time.
 */
const NUMBERS_PER_REQUEST = 100;

export interface VisitPortRow {
  container_number: string;
  port_arrival_date: string | null;
  free_days: number;
  shipping_line: string;
  yard_id: string;
}

export interface PaymentRow {
  container_number: string;
  total_collected: number | string | null;
}

/**
 * Every container visit, newest gate-in first — for the dashboard and the
 * Reports page.
 *
 * Pages through all rows: a single select stops at 1,000, and once the yard's
 * history passed that the oldest visits were dropped, so every count, total
 * and age built on them came out short.
 */
export async function fetchAllVisits(): Promise<Container[]> {
  const rows = await fetchAllRows<VisitJoinRow>((from, to) =>
    supabase
      .from("container_visits")
      .select(VISIT_WITH_CONTAINER)
      .order("gate_in_time", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
  );
  return rows.map(mapVisit);
}

function batchesOf(numbers: string[]): string[][] {
  const unique = Array.from(new Set(numbers.filter(Boolean)));
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += NUMBERS_PER_REQUEST) {
    batches.push(unique.slice(i, i + NUMBERS_PER_REQUEST));
  }
  return batches;
}

/**
 * Port arrival data (scoped to the yard when one is selected) and non-voided
 * demurrage payments for the given container numbers — the inputs to each
 * card's paid/owed figure.
 */
export async function fetchDemurrageInputs(
  numbers: string[],
  yardId: string | null,
): Promise<{ port: VisitPortRow[]; payments: PaymentRow[] }> {
  const batches = batchesOf(numbers);

  const [port, payments] = await Promise.all([
    Promise.all(
      batches.map((batch) =>
        fetchAllRows<VisitPortRow>((from, to) => {
          let q = supabase
            .from("container_port_data")
            .select("container_number, port_arrival_date, free_days, shipping_line, yard_id")
            .in("container_number", batch);
          if (yardId) q = q.eq("yard_id", yardId);
          return q.order("id").range(from, to);
        }),
      ),
    ),
    fetchPaymentsFor(numbers),
  ]);

  return { port: port.flat(), payments };
}

/** Non-voided demurrage payments for the given container numbers. */
export async function fetchPaymentsFor(numbers: string[]): Promise<PaymentRow[]> {
  const pages = await Promise.all(
    batchesOf(numbers).map((batch) =>
      fetchAllRows<PaymentRow>((from, to) =>
        supabase
          .from("demurrage_payments")
          .select("container_number, total_collected")
          .in("container_number", batch)
          .is("voided_at", null)
          .order("id")
          .range(from, to),
      ),
    ),
  );
  return pages.flat();
}

/** Total collected per container number, from `fetchPaymentsFor` rows. */
export function sumPaidByContainer(payments: PaymentRow[]): Record<string, number> {
  const paid: Record<string, number> = {};
  for (const p of payments) {
    paid[p.container_number] = (paid[p.container_number] ?? 0) + Number(p.total_collected ?? 0);
  }
  return paid;
}

/**
 * Demurrage owed for one visit, in JOD, or undefined when it can't be worked
 * out (no tariff for the line, or no arrival date anywhere).
 *
 * The port list's row wins, as before. A visit whose container isn't on the
 * list falls back to the arrival date and free days recorded on the visit at
 * gate-in — without that, hundreds of cards showed no figure at all.
 */
export function owedForVisit(
  visit: Pick<Container, "shippingLine" | "containerType" | "gateInTime" | "portArrivalDate" | "freeDays">,
  port: Pick<VisitPortRow, "port_arrival_date" | "free_days"> | undefined,
): number | undefined {
  if (!hasDemurrageRules(visit.shippingLine)) return undefined;
  const arrival = port?.port_arrival_date ?? visit.portArrivalDate;
  if (!arrival) return undefined;
  const freeDays = port?.port_arrival_date ? port.free_days : visit.freeDays;
  return calculateDemurrage(visit.shippingLine, visit.containerType, arrival, visit.gateInTime, freeDays).totalJOD;
}
