"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce, type Reorder } from "@/components/commerce";
import { useShop } from "@/components/providers";
import { EmptyState, LoadFailed } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, messageOf } from "@/lib/client";
import { itemLabel, t } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

type Plan = components["schemas"]["ReorderPlan"];
type Strings = Pick<Dictionary, "account" | "bag" | "error">;

/** Subscribe & reorder plans: when they're next due, change the interval, pause, stop, or reorder now. */
export function Reorders({ lang, d }: { lang: Locale; d: Strings }) {
  const { reloadBag, reorderDays, channels } = useCommerce();
  const { toast } = useShop();
  const router = useRouter();
  const a = d.account;
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [busy, setBusy] = useState(0);
  const [failed, setFailed] = useState(false);
  const load = () =>
    client.GET("/api/v1/store/me/reorders").then(
      ({ data }) => (data ? setPlans(data) : setFailed(true)),
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);

  const edit = async (
    plan: Plan,
    body: { interval_days?: Reorder; plan_status?: "active" | "paused" | "cancelled" },
  ) => {
    const { error } = await client.PATCH("/api/v1/store/me/reorders/{plan_id}", {
      params: { path: { plan_id: plan.id } },
      body,
    });
    if (error) return toast(messageOf(error, d.bag.failed), "error");
    toast(body.plan_status === "cancelled" ? a.reorderStopped : a.saved);
    void load();
  };

  if (failed)
    return (
      <LoadFailed
        d={d.error}
        onRetry={() => {
          setFailed(false);
          void load();
        }}
      />
    );
  if (plans === null) return <Skeleton shape="rows" lang={lang} />;
  if (!plans.length)
    return (
      <EmptyState
        icon="refresh"
        title={a.reorderEmpty}
        text={channels.length ? a.reorderEmptyText : a.reorderEmptyPlain}
        action={
          <Link className="btn" href={`/${lang}/shop`}>
            {d.bag.explore}
          </Link>
        }
      />
    );
  return (
    <>
      <div className="acctbar">
        <p>{a.reorderNote}</p>
      </div>
      <ul className="acards">
        {plans.map((plan) => (
          <li className="acard" key={plan.id}>
            <div className="ocard__what">
              <p className={`ocard__state${plan.plan_status === "paused" ? " is-off" : ""}`}>
                {plan.plan_status === "paused"
                  ? a.reorderPaused
                  : t(a.reorderNext, {
                      date: new Date(`${plan.next_due_on}T12:00:00`).toLocaleDateString(
                        lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB",
                        {
                          day: "numeric",
                          month: "long",
                        },
                      ),
                    })}
              </p>
              <h3>
                {plan.items
                  .map(
                    (i) =>
                      `${i.product_name} · ${i.variant_name} · ${itemLabel(i, i.lens_power, d.bag.noPower)}\u00a0×\u00a0${i.quantity}`,
                  )
                  .join(lang === "ar" ? "، " : ", ")}
              </h3>
            </div>
            <div className="acard__go">
              <label className="select select--inline">
                <span className="sr-only">{d.bag.reorderLabel}</span>
                <select
                  value={plan.interval_days}
                  onChange={(e) => void edit(plan, { interval_days: Number(e.target.value) as Reorder })}
                >
                  {[...new Set([...reorderDays, plan.interval_days])].map((n) => (
                    <option key={n} value={n}>
                      {t(d.bag.reorderEvery, { n })}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn"
                disabled={busy === plan.id}
                aria-busy={busy === plan.id}
                onClick={async () => {
                  setBusy(plan.id);
                  const { error } = await client.POST("/api/v1/store/me/reorders/{plan_id}/refill", {
                    params: { path: { plan_id: plan.id } },
                  });
                  setBusy(0);
                  if (error) return toast(messageOf(error, d.bag.failed), "error");
                  await reloadBag();
                  router.push(`/${lang}/checkout`);
                }}
              >
                {a.reorderNow}
              </button>
            </div>
            <div className="acard__do">
              <button
                type="button"
                className="textbtn"
                onClick={() => void edit(plan, { plan_status: plan.plan_status === "paused" ? "active" : "paused" })}
              >
                {plan.plan_status === "paused" ? a.reorderResume : a.reorderPause}
              </button>
              <button
                type="button"
                className="textbtn textbtn--danger"
                onClick={() => confirm(a.reorderStopConfirm) && void edit(plan, { plan_status: "cancelled" })}
              >
                {a.reorderStop}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
