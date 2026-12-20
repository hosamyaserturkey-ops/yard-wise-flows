import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Container as ContainerType } from "@/types/container";
import { fetchAllVisits, fetchDemurrageInputs, owedForVisit } from "@/lib/visitData";
import type { DemurrageInfo } from "@/components/dashboard/KanbanColumn";

/**
 * Dashboard data: container visits (kept live via realtime subscription)
 * plus a batch-loaded demurrage paid/owed map keyed by visit id.
 */
export function useDashboardData(currentYardId: () => string | null) {
  const [containers, setContainers] = useState<ContainerType[]>([]);
  const [demurrageMap, setDemurrageMap] = useState<Record<string, DemurrageInfo>>({});
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  const fetchContainers = useCallback(async () => {
    try {
      setContainers(await fetchAllVisits());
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
      // Keyed by visit: a container that came back has one card per trip,
      // and each trip owes its own demurrage.
      for (const c of containers) {
        const paid = paidByNum.get(c.containerNumber);
        const owed = owedForVisit(c, portByNum.get(c.containerNumber));
        if (paid != null || owed != null) {
          map[c.id] = { paidJOD: paid, owedJOD: owed };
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
