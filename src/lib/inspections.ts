import { supabase } from "@/integrations/supabase/client";

export interface CancelInspectionInput {
  checkId: string;
  /** Why it was voided — required, shown in the activity log. */
  reason: string;
}

/**
 * Void a mistaken inspection.
 *
 * The row is kept (photos and audit trail survive) and only its status moves to
 * 'cancelled'. Everything that gates on an inspection — the Awaiting Gate-In
 * queue, the gate-in badge, and the has_approved_inspection_for_trip DB rule —
 * keys off status = 'approved', so this removes it from all three at once.
 *
 * The cancel_inspection RPC does the work: it allows a yard admin, or an
 * account granted cancel_inspection in its own yard, refuses a check that is no
 * longer approved, and writes the change and its activity log row together.
 * The inspector_checks_guard_fields trigger stamps cancelled_by/cancelled_at.
 */
export async function cancelInspection({
  checkId,
  reason,
}: CancelInspectionInput): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.rpc("cancel_inspection", {
    _check_id: checkId,
    _reason: reason.trim(),
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
