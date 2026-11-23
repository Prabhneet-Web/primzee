import { notFound } from "next/navigation";

export const instant = false; // always a 404: nothing to prerender

/** Unmatched URLs under a locale render the localized 404. */
export default function Missing() {
  notFound();
}
