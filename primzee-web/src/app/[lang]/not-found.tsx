import Link from "next/link";

import { EmptyState, Icon } from "@/components/ui";

import { getDictionary, getLocale } from "./dictionaries";

export default async function NotFound() {
  const [d, lang] = await Promise.all([getDictionary(), getLocale()]);
  return (
    <div className="wrap section-sm section-top">
      <EmptyState
        as="h1"
        eyebrow={d.notFound.eyebrow}
        title={d.notFound.title}
        text={d.notFound.text}
        action={
          <Link className="btn btn--ghost" href={`/${lang}/shop`}>
            {d.notFound.cta} <Icon name="arrow" size={16} />
          </Link>
        }
      />
    </div>
  );
}
