"use client";

import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce } from "@/components/commerce";
import { Field } from "@/components/Field";
import { useShop } from "@/components/providers";
import { Sheet } from "@/components/Sheet";
import { Skeleton } from "@/components/Skeleton";
import { EmptyState, Icon, LoadFailed } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, messageOf } from "@/lib/client";
import { t } from "@/lib/format";

type Address = components["schemas"]["SavedAddress"];
type Strings = Pick<Dictionary, "account" | "bag" | "checkout" | "common" | "error">;
const FIELDS = [
  "recipient_name",
  "phone_number",
  "zone_number",
  "street_number",
  "building_number",
  "unit_number",
  "city",
  "address_line",
] as const;

/** Saved addresses as cards, each with its zone, street and building as on the plate by the door; a panel to add or
 *  edit one. */
export function Addresses({ lang, d }: { lang: Locale; d: Strings }) {
  const { toast } = useShop();
  const { me } = useCommerce(); // a new address starts as the shopper's own name and mobile
  const [list, setList] = useState<Address[] | null>(null);
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = () =>
    client.GET("/api/v1/store/me/addresses").then(
      ({ data }) => (data ? (setFailed(false), setList(data)) : setFailed(true)),
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);
  const c = d.checkout;
  const a = d.account;
  const edit = (ad: Address | "new" | null) => {
    setError("");
    setEditing(ad);
  };
  const now = editing === "new" || !editing ? null : editing;

  if (failed) return <LoadFailed d={d.error} onRetry={() => void load()} />;
  if (list === null) return <Skeleton shape="rows" lang={lang} />;
  const add = (
    <button type="button" className="btn" onClick={() => edit("new")}>
      <Icon name="plus" size={16} /> {a.addAddress}
    </button>
  );
  return (
    <>
      {list.length ? (
        <>
          <div className="acctbar">
            <p>{a.addressesText}</p>
            {add}
          </div>
          <ul className="acards">
            {list.map((ad) => (
              <li className="acard" key={ad.id}>
                <div className="acard__t">
                  <h3>{ad.recipient_name}</h3>
                  {ad.is_default_shipping && <span className="tag">{a.default}</span>}
                </div>
                <dl className="plate">
                  {(
                    [
                      [c.zone, ad.zone_number],
                      [c.street, ad.street_number],
                      [c.building, ad.building_number],
                      [c.unit, ad.unit_number],
                    ] as const
                  )
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                </dl>
                <p className="muted">
                  {[ad.address_line, ad.city].filter(Boolean).join(lang === "ar" ? "، " : ", ")}
                  <br />
                  <bdi>{ad.phone_number}</bdi>
                </p>
                <div className="acard__do">
                  <button
                    type="button"
                    className="textbtn"
                    aria-label={t(a.editAddressOf, { name: ad.recipient_name })}
                    onClick={() => edit(ad)}
                  >
                    {a.editAddress}
                  </button>
                  {!ad.is_default_shipping && (
                    <button
                      type="button"
                      className="textbtn"
                      onClick={async () => {
                        const { error: err } = await client.PATCH("/api/v1/store/me/addresses/{address_id}", {
                          params: { path: { address_id: ad.id } },
                          body: { is_default_shipping: true },
                        });
                        if (err) return toast(messageOf(err, d.bag.failed), "error");
                        void load();
                      }}
                    >
                      {a.makeDefault}
                    </button>
                  )}
                  <button
                    type="button"
                    className="textbtn textbtn--danger"
                    onClick={async () => {
                      if (!confirm(a.removeAddressConfirm)) return;
                      const { error: err } = await client.DELETE("/api/v1/store/me/addresses/{address_id}", {
                        params: { path: { address_id: ad.id } },
                      });
                      if (err) return toast(messageOf(err, d.bag.failed), "error");
                      void load();
                    }}
                  >
                    {a.removeAddress}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState icon="pin" title={a.addressesEmpty} text={a.addressesText} action={add} />
      )}
      <Sheet
        title={now ? a.editAddress : a.addAddress}
        close={d.common.close}
        open={Boolean(editing)}
        onClose={() => edit(null)}
      >
        <form
          className="fsheet__form"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const body = Object.fromEntries(FIELDS.map((k) => [k, String(f.get(k) ?? "").trim()])) as Record<
              (typeof FIELDS)[number],
              string
            >;
            setBusy(true);
            const { error: err } = now
              ? await client.PATCH("/api/v1/store/me/addresses/{address_id}", {
                  params: { path: { address_id: now.id } },
                  body,
                })
              : await client.POST("/api/v1/store/me/addresses", { body: { ...body, is_default_shipping: false } });
            setBusy(false);
            if (err) return setError(messageOf(err, d.bag.failed));
            toast(now ? a.addressSaved : a.addressAdded);
            edit(null);
            void load();
          }}
        >
          <div className="fsheet__body">
            <Field
              id="recipient_name"
              label={c.recipient}
              required
              autoComplete="name"
              defaultValue={now ? now.recipient_name : [me?.first_name, me?.last_name].filter(Boolean).join(" ")}
            />
            <Field
              id="phone_number"
              label={c.phone}
              type="tel"
              required
              inputMode="tel"
              autoComplete="tel"
              defaultValue={now ? now.phone_number : (me?.phone_number ?? "")}
            />
            <div className="grid2 grid2--keep">
              <Field id="zone_number" label={c.zone} inputMode="numeric" defaultValue={now?.zone_number} />
              <Field id="street_number" label={c.street} inputMode="numeric" defaultValue={now?.street_number} />
              <Field id="building_number" label={c.building} inputMode="numeric" defaultValue={now?.building_number} />
              <Field id="unit_number" label={c.unit} defaultValue={now?.unit_number} />
            </div>
            <Field
              id="city"
              label={c.city}
              required
              defaultValue={now?.city ?? c.cityStart}
              autoComplete="address-level2"
            />
            <Field
              id="address_line"
              label={c.addressLine}
              autoComplete="address-line1"
              defaultValue={now?.address_line}
            />
            <p className="field__err" role="alert">
              {error}
            </p>
          </div>
          <div className="fsheet__foot">
            <button type="button" className="textbtn" onClick={() => edit(null)}>
              {a.cancelEdit}
            </button>
            <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
              {now ? a.saveAddress : a.addAddress}
            </button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
