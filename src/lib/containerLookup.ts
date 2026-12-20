import { supabase } from "@/integrations/supabase/client";
import type { InspectionStatus, PortLookupData } from "@/types/gateIn";

export interface ContainerLookupResult {
  /** This yard's port-list row for the number, or null when it isn't listed. */
  portData: PortLookupData | null;
  /** True when the container has an open visit (still in a yard). */
  alreadyInYard: boolean;
  /** Every gate-in of the container, oldest first. */
  gateInTimes: Date[];
  /** The latest non-voided demurrage payment, or null when there is none. */
  lastDemurragePaymentAt: Date | null;
  /** The latest non-cancelled inspection since the last gate-out, if any. */
  inspection: InspectionStatus | null;
}

/**
 * Everything gate-in needs to know about a container number: port data,
 * open-visit status, gate-in history, the latest demurrage payment and the
 * latest inspection for this trip.
 *
 * Throws when any request fails. A failure must never read as "nothing
 * found": a failed payment check would tell the operator to collect
 * demurrage that may already be paid.
 */
export async function lookupContainer(
  containerNumber: string,
  yardId: string | null,
): Promise<ContainerLookupResult> {
  const num = containerNumber.trim().toUpperCase();

  // Port data — scoped to the current yard so each yard sees its own row.
  let portQuery = supabase
    .from("container_port_data")
    .select("port_arrival_date, free_days, daily_demurrage, shipping_line, container_type")
    .eq("container_number", num);
  if (yardId) portQuery = portQuery.eq("yard_id", yardId);
  const { data: portData, error: portError } = await portQuery
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (portError) throw portError;

  // Already-in-yard check: is there an open visit for this container?
  const { data: masterRow, error: masterError } = await supabase
    .from("containers")
    .select("id")
    .eq("container_number", num)
    .maybeSingle();
  if (masterError) throw masterError;

  let alreadyInYard = false;
  let visitTimes: { gate_in_time: string; gate_out_time: string | null }[] = [];
  if (masterRow?.id) {
    const { data: openRow, error: openError } = await supabase
      .from("container_visits")
      .select("id")
      .eq("container_id", masterRow.id)
      .is("gate_out_time", null)
      .maybeSingle();
    if (openError) throw openError;
    alreadyInYard = !!openRow;

    const { data: visitRows, error: visitsError } = await supabase
      .from("container_visits")
      .select("gate_in_time, gate_out_time")
      .eq("container_id", masterRow.id)
      .order("gate_in_time", { ascending: true });
    if (visitsError) throw visitsError;
    visitTimes = visitRows ?? [];
  }

  // Most recent gate-out (previous trip's end), if any — an inspection
  // from before this must not count toward the CURRENT trip's approval.
  const closedOutTimes = visitTimes
    .map((v) => v.gate_out_time)
    .filter((t): t is string => !!t)
    .sort();
  const lastGateOutIso = closedOutTimes[closedOutTimes.length - 1] ?? null;

  // Latest demurrage payment. Whether it settles the current trip is decided
  // by the page against the port arrival date — a payment from a previous
  // trip must not settle a new one.
  const { data: paymentRow, error: paymentError } = await supabase
    .from("demurrage_payments")
    .select("created_at")
    .eq("container_number", num)
    // A voided payment was refunded — it settles nothing.
    .is("voided_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (paymentError) throw paymentError;

  // Latest inspection check for this container — scoped to the current trip,
  // so an approval from a previous visit can't satisfy this one. A cancelled
  // check is one an admin voided as a mistake — it must not become "the
  // latest" and shadow an older, still-valid approval.
  let inspectionQuery = supabase
    .from("inspector_checks")
    .select("status, grade, container_type")
    .eq("container_number", num)
    .neq("status", "cancelled");
  if (lastGateOutIso) inspectionQuery = inspectionQuery.gt("created_at", lastGateOutIso);
  const { data: inspectionRow, error: inspectionError } = await inspectionQuery
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (inspectionError) throw inspectionError;

  return {
    portData: (portData as PortLookupData | null) ?? null,
    alreadyInYard,
    gateInTimes: visitTimes.filter((v) => v.gate_in_time).map((v) => new Date(v.gate_in_time)),
    lastDemurragePaymentAt: paymentRow?.created_at ? new Date(paymentRow.created_at) : null,
    inspection: inspectionRow
      ? {
          status: inspectionRow.status as InspectionStatus["status"],
          grade: inspectionRow.grade,
          container_type: inspectionRow.container_type,
        }
      : null,
  };
}
