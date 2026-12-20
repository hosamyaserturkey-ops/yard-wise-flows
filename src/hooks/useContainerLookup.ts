import { useEffect, useRef, useState } from "react";
import { lookupContainer } from "@/lib/containerLookup";
import type { InspectionStatus, PortLookupData } from "@/types/gateIn";

/**
 * Debounced lookup of everything gate-in needs to know about a container
 * number: port data (auto-fill), open-visit status, earliest gate-in date,
 * prior demurrage payment, and latest inspection.
 *
 * `onPortData` is called with the port row when found, or null when not, so
 * the form can auto-fill / clear its port fields.
 */
export function useContainerLookup(
  containerNumber: string,
  currentYardId: () => string | null,
  onPortData: (data: PortLookupData | null) => void,
) {
  const [portDataFound, setPortDataFound] = useState(false);
  const [lookupDone, setLookupDone] = useState(false);
  // Most recent demurrage payment for this container, if any. The page decides
  // whether it settles the CURRENT trip by comparing it to the port arrival date.
  const [lastDemurragePaymentAt, setLastDemurragePaymentAt] = useState<Date | null>(null);
  const [alreadyInYard, setAlreadyInYard] = useState(false);
  // All gate-in times for this container, ascending. The page picks the first
  // one belonging to the current trip — demurrage stops accruing at that date.
  const [gateInTimes, setGateInTimes] = useState<Date[]>([]);
  const [inspectionStatus, setInspectionStatus] = useState<InspectionStatus | null>(null);
  // Set when any lookup request failed; cleared on the next attempt.
  const [lookupError, setLookupError] = useState<string | null>(null);
  // Bumped by retry() to run the lookup again for the same number.
  const [attempt, setAttempt] = useState(0);

  // Keep callbacks in refs so the effect only re-runs on a new number or a retry.
  const onPortDataRef = useRef(onPortData);
  onPortDataRef.current = onPortData;
  const currentYardIdRef = useRef(currentYardId);
  currentYardIdRef.current = currentYardId;

  const reset = () => {
    setPortDataFound(false);
    setLookupDone(false);
    setLookupError(null);
    setLastDemurragePaymentAt(null);
    setAlreadyInYard(false);
    setInspectionStatus(null);
    setGateInTimes([]);
  };

  useEffect(() => {
    const containerNum = containerNumber.trim().toUpperCase();
    if (containerNum.length < 4) {
      reset();
      return;
    }

    // Start from nothing: until this number's lookup finishes, the previous
    // number's payment, inspection and yard status must not show — or count.
    reset();
    // A lookup still running when the number changes must not write its
    // answers onto the new number.
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        const result = await lookupContainer(containerNum, currentYardIdRef.current());
        if (cancelled) return;
        onPortDataRef.current(result.portData);
        setPortDataFound(!!result.portData);
        setAlreadyInYard(result.alreadyInYard);
        setGateInTimes(result.gateInTimes);
        setLastDemurragePaymentAt(result.lastDemurragePaymentAt);
        setInspectionStatus(result.inspection);
        setLookupDone(true);
      } catch (err) {
        if (cancelled) return;
        console.error("Container lookup failed:", err);
        // Leave lookupDone false: nothing found can be trusted, and the page
        // keeps gate-in and payment blocked until a retry succeeds.
        setLookupError(
          "Couldn't check this container (payments, inspection, yard status). Check the connection and retry.",
        );
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [containerNumber, attempt]);

  return {
    portDataFound,
    lookupDone,
    lastDemurragePaymentAt,
    setLastDemurragePaymentAt,
    alreadyInYard,
    setAlreadyInYard,
    gateInTimes,
    inspectionStatus,
    lookupError,
    retry: () => setAttempt((n) => n + 1),
    reset,
  };
}
