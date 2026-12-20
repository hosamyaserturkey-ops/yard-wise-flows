import { z } from "zod";
import { SHIPPING_LINES } from "@/lib/shippingLines";
import { CONTAINER_NUMBER_REGEX, CONTAINER_NUMBER_MESSAGE } from "@/lib/validation";

/** The manual entry form on the Port Data page. */
export const portDataSchema = z.object({
  containerNumber: z.string().trim().min(1, "Container number is required").regex(CONTAINER_NUMBER_REGEX, CONTAINER_NUMBER_MESSAGE),
  shippingLine: z.enum(SHIPPING_LINES as unknown as [string, ...string[]]),
  containerType: z.string().min(1, "Container size is required"),
  portArrivalDate: z.string().min(1, "Port arrival date is required"),
  // An empty box must not coerce to 0 free days.
  freeDays: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : Number(v)),
    z.number({ error: (issue) => (issue.input === undefined ? "Free days are required" : "Free days must be a number") })
      .int("Free days must be a whole number")
      .min(0, "Free days can't be negative")
      .max(365, "Free days can't be more than 365"),
  ),
});
