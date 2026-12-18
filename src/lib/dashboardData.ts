import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { mapVisit, VISIT_WITH_CONTAINER, type VisitJoinRow } from "@/lib/containerMap";
import type { Container } from "@/types/container";

/**
 * Container numbers go in the request URL, so a whole yard's worth in one
 * `.in()` would make the URL too long. Look them up a batch at a time.
 */
const NUMBERS_PER_REQUEST = 100;

export interface DashboardPortRow {
  container_number: string;
  port_arrival_date: string | null;
  free_days: number;
  shipping_line: string;
  yard_id: string;
}

export interface DashboardPaymentRow {
  container_number: string;
  total_collected: number | string | null;
}

/**
 * Every container visit, newest gate-in first.
 *
 * Pages through all rows: a single select stops at 1,000, and once the yard's
 * history passed that the oldest visits were dropped, so the in-yard, out and
 * total counts, the oldest-in-yard age and the by-line donut were all short.
 */
export async function fetchDashboardVisits(): Promise<Container[]> {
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
): Promise<{ port: DashboardPortRow[]; payments: DashboardPaymentRow[] }> {
  const batches = batchesOf(numbers);

  const [port, payments] = await Promise.all([
    Promise.all(
      batches.map((batch) =>
        fetchAllRows<DashboardPortRow>((from, to) => {
          let q = supabase
            .from("container_port_data")
            .select("container_number, port_arrival_date, free_days, shipping_line, yard_id")
            .in("container_number", batch);
          if (yardId) q = q.eq("yard_id", yardId);
          return q.order("id").range(from, to);
        }),
      ),
    ),
    Promise.all(
      batches.map((batch) =>
        fetchAllRows<DashboardPaymentRow>((from, to) =>
          supabase
            .from("demurrage_payments")
            .select("container_number, total_collected")
            .in("container_number", batch)
            .is("voided_at", null)
            .order("id")
            .range(from, to),
        ),
      ),
    ),
  ]);

  return { port: port.flat(), payments: payments.flat() };
}
