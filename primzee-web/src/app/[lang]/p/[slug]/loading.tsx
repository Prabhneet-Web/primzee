import { getLocale } from "@/app/[lang]/dictionaries";
import { Skeleton } from "@/components/Skeleton";

/** Shown at once when someone opens a product, until it arrives. */
export default async function Loading() {
  return <Skeleton shape="pdp" lang={await getLocale()} />;
}
