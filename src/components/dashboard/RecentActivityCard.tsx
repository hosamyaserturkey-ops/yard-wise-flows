import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ActivityItem } from "@/components/dashboard/ActivityItem";
import { Container as ContainerType } from "@/types/container";
import {
  activityDayLabel,
  computeRecentActivity,
  type ActivityEvent,
  type ActivityKind,
} from "@/lib/dashboardStats";
import { cn } from "@/lib/utils";

/** Entries shown at first, and added by each "Show more". */
const PAGE = 20;

type Shown = ActivityKind | "all";

const EMPTY_TEXT: Record<Shown, string> = {
  all: "No activity yet.",
  in: "No gate-ins yet.",
  out: "No gate-outs yet.",
};

/**
 * The dashboard's live feed of gate movements: every gate-in and gate-out,
 * newest first, under a heading per day.
 */
export const RecentActivityCard = ({
  containers,
  loading,
  filtersActive,
  resetKey,
  showLogLink,
  onOpen,
  className,
}: {
  /** Visits already narrowed by the dashboard's filters. */
  containers: ContainerType[];
  loading: boolean;
  filtersActive: boolean;
  /** Changes when the dashboard's filters do, to start the list from the top again. */
  resetKey: unknown;
  /** Link to the full activity log, for those who can open it. */
  showLogLink: boolean;
  onOpen: (c: ContainerType) => void;
  className?: string;
}) => {
  const [shown, setShown] = useState<Shown>("all");
  const [limit, setLimit] = useState(PAGE);

  // "12m ago" and the Today/Yesterday headings move on without new data.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => setLimit(PAGE), [resetKey, shown]);

  const events = useMemo(() => computeRecentActivity(containers, shown), [containers, shown]);

  const groups = useMemo(() => {
    const out: { label: string; events: ActivityEvent<ContainerType>[] }[] = [];
    for (const e of events.slice(0, limit)) {
      const label = activityDayLabel(e.at, now);
      const last = out[out.length - 1];
      if (last?.label === label) last.events.push(e);
      else out.push({ label, events: [e] });
    }
    return out;
  }, [events, limit, now]);

  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <Clock className="h-4 w-4 text-maritime" />
            Recent Activity
          </CardTitle>
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={shown}
            onValueChange={(v) => v && setShown(v as Shown)}
            aria-label="Activity shown"
          >
            <ToggleGroupItem value="all" className="h-7 px-2 text-xs">All</ToggleGroupItem>
            <ToggleGroupItem value="in" className="h-7 px-2 text-xs">In</ToggleGroupItem>
            <ToggleGroupItem value="out" className="h-7 px-2 text-xs">Out</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col pb-3">
        <div className="h-64 overflow-y-auto pr-1 lg:h-48">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : groups.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {filtersActive ? "No gate movements match these filters." : EMPTY_TEXT[shown]}
            </p>
          ) : (
            <>
              {groups.map((g) => (
                <section key={g.label} aria-label={g.label}>
                  <h3 className="sticky top-0 z-10 bg-card py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {g.label}
                  </h3>
                  <ul className="divide-y">
                    {g.events.map((e) => (
                      <ActivityItem
                        key={e.key}
                        event={e}
                        now={now}
                        showRelative={g.label === "Today"}
                        onClick={() => onOpen(e.container)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
              {events.length > limit && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-7 w-full text-xs"
                  onClick={() => setLimit((n) => n + PAGE)}
                >
                  Show more ({events.length - limit} older)
                </Button>
              )}
            </>
          )}
        </div>
        {showLogLink && (
          <Link
            to="/activity"
            className="mt-2 inline-flex items-center gap-1 self-end rounded text-xs font-medium text-maritime hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Full activity log
            <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </CardContent>
    </Card>
  );
};
