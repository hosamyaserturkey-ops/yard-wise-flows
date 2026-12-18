import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Container as ContainerType } from "@/types/container";
import { calculateDemurrage, hasDemurrageRules } from "@/lib/demurrage";
import { fetchDashboardVisits, fetchDemurrageInputs } from "@/lib/dashboardData";
import type { DemurrageInfo } from "@/components/dashboard/KanbanColumn";

/**
 * Dashboard data: container visits (kept live via realtime subscription)
 * plus a batch-loaded demurrage paid/owed map keyed by container number.
 */
export function useDashboardData(currentYardId: () => string | null) {
  const [containers, setContainers] = useState<ContainerType[]>([]);
  const [demurrageMap, setDemurrageMap] = useState<Record<string, DemurrageInfo>>({});
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  const fetchContainers = useCallback(async () => {
    try {
      setContainers(await fetchDashboardVisits());
      setLastUpdated(new Date());
    } catch (err) {
      console.error("Error fetching containers:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchContainers();
  }, [fetchContainers]);

  // Batch-load demurrage info
  useEffect(() => {
    if (containers.length === 0) {
      setDemurrageMap({});
      return;
    }

    const numbers = containers.map((c) => c.containerNumber);

    let cancelled = false;

    (async () => {
      let inputs: Awaited<ReturnType<typeof fetchDemurrageInputs>>;
      try {
        inputs = await fetchDemurrageInputs(numbers, currentYardId());
      } catch (err) {
        console.error("Error loading demurrage info:", err);
        return;
      }
      if (cancelled) return;

      const portByNum = new Map(inputs.port.map((r) => [r.container_number, r]));
      const paidByNum = new Map<string, number>();
      inputs.payments.forEach((p) =>
        paidByNum.set(
          p.container_number,
          (paidByNum.get(p.container_number) ?? 0) + Number(p.total_collected ?? 0),
        ),
      );

      const map: Record<string, DemurrageInfo> = {};
      for (const c of containers) {
        const paid = paidByNum.get(c.containerNumber);
        const port = portByNum.get(c.containerNumber);

        let owed: number | undefined;
        if (port?.port_arrival_date && hasDemurrageRules(c.shippingLine)) {
          const r = calculateDemurrage(
            c.shippingLine,
            c.containerType,
            port.port_arrival_date,
            c.gateInTime,
            port.free_days,
          );
          owed = r.totalJOD;
        }

        if (paid != null || owed != null) {
          map[c.containerNumber] = { paidJOD: paid, owedJOD: owed };
        }
      }
      setDemurrageMap(map);
    })();

    // A realtime refetch can start a newer lookup before this one finishes;
    // don't let the older result overwrite it.
    return () => {
      cancelled = true;
    };
  }, [containers, currentYardId]);

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel("dashboard_containers")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "container_visits" },
        () => fetchContainers(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchContainers]);

  return { containers, demurrageMap, loading, lastUpdated, fetchContainers };
}
