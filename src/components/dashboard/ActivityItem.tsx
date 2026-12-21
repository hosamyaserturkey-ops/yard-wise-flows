import { LogIn, LogOut } from "lucide-react";
import { Container as ContainerType } from "@/types/container";
import { timeAgo, type ActivityEvent } from "@/lib/dashboardStats";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const KIND_STYLE = {
  in: {
    label: "Gate in",
    icon: LogIn,
    cls: "bg-maritime/10 text-maritime border-maritime/30",
  },
  out: {
    label: "Gate out",
    icon: LogOut,
    cls: "bg-success/10 text-success border-success/30",
  },
} as const;

/** One gate movement in the dashboard's Recent Activity feed. */
export const ActivityItem = ({
  event,
  now,
  showRelative = false,
  onClick,
}: {
  event: ActivityEvent<ContainerType>;
  now: Date;
  /** Add "12m ago" under the time — for today's entries, where it says more than the clock. */
  showRelative?: boolean;
  onClick?: () => void;
}) => {
  const { kind, at, container: c } = event;
  const style = KIND_STYLE[kind];
  const Icon = style.icon;
  // A gate-in whose container is now booked for pickup.
  const reservedNow = kind === "in" && c.status === "reserved";

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        aria-label={`${style.label} ${c.containerNumber}, ${c.shippingLine}, ${formatTime(at)}`}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left text-xs transition-colors",
          onClick
            ? "hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            : "cursor-default",
        )}
      >
        <span
          className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md border", style.cls)}
          title={style.label}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono font-medium">{c.containerNumber}</span>
          <span className="block truncate text-muted-foreground">
            {c.shippingLine} · {c.containerType}
            {reservedNow && <span className="text-warning"> · Reserved</span>}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block font-medium">{formatTime(at)}</span>
          {showRelative && (
            <span className="block text-[10px] text-muted-foreground">{timeAgo(at, now)}</span>
          )}
        </span>
      </button>
    </li>
  );
};
