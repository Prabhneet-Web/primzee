import { getLocale } from "@/app/[lang]/dictionaries";
import { Skeleton } from "@/components/Skeleton";

/** Shown at once when someone opens the shop or a colour, until its products arrive. */
export default async function Loading() {
  return <Skeleton shape="shop" lang={await getLocale()} />;
}
