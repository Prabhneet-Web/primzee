"use client";

import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { RxForm, eyes, type Prescription } from "@/components/account/Prescriptions";
import { useCommerce } from "@/components/commerce";
import { Sheet } from "@/components/Sheet";
import { SignIn } from "@/components/SignIn";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client } from "@/lib/client";
import { money, t } from "@/lib/format";

type Options = components["schemas"]["LensOptions"];
type Use = components["schemas"]["LensUseEnum"];
export type LensStrings = Pick<Dictionary, "glasses" | "account" | "pdp" | "bag" | "common" | "error">;

/** A glasses frame's prescription lenses, as the shopper picks them: off (frame only) until they ask for them. */
export function useLenses(slug: string, glasses: boolean, d: LensStrings["glasses"]) {
  const { me } = useCommerce();
  const [on, setOn] = useState(false);
  const [use, setUse] = useState<Use>("distance");
  const [rxId, setRxId] = useState<number | null>(null);
  const [packageId, setPackageId] = useState<number | null>(null);
  const [extraIds, setExtraIds] = useState<number[]>([]);
  const [options, setOptions] = useState<Options | null>(null);
  const [saved, setSaved] = useState<Prescription[] | null>(null);
  const signedIn = Boolean(me);

  useEffect(() => {
    if (!glasses) return;
    const query = { use, ...(rxId && signedIn ? { prescription_id: rxId } : {}) };
    void client
      .GET("/api/v1/store/products/{product_slug}/lenses", { params: { path: { product_slug: slug }, query } })
      .then(({ data }) => data && setOptions(data));
  }, [glasses, slug, use, rxId, signedIn]);
  useEffect(() => {
    if (!on || !signedIn) return;
    void client.GET("/api/v1/store/me/prescriptions").then(({ data }) => data && setSaved(data));
  }, [on, signedIn]);

  const offered = Boolean(options?.prescription_ready && options.packages.length);
  const pack = options?.packages.find((p) => p.id === packageId && !p.problem);
  const extras = pack?.extras.filter((e) => extraIds.includes(e.id)) ?? [];
  const ready = on && signedIn && rxId !== null && !options?.prescription_problem && pack;
  return {
    offered,
    on: on && offered,
    setOn,
    use,
    setUse: (next: Use) => {
      setUse(next);
      setPackageId(null);
      setExtraIds([]);
    },
    rxId,
    setRxId,
    packageId,
    setPackageId: (id: number) => {
      setPackageId(id);
      setExtraIds([]);
    },
    extraIds,
    toggleExtra: (id: number, tint: boolean) => {
      const tints = pack?.extras.filter((e) => e.extra_group === "tint").map((e) => e.id) ?? [];
      setExtraIds((ids) =>
        ids.includes(id) ? ids.filter((x) => x !== id) : [...ids.filter((x) => !tint || !tints.includes(x)), id],
      );
    },
    options,
    saved,
    addSaved: (rx: Prescription) => {
      setSaved((list) => [rx, ...(list ?? []).filter((x) => x.id !== rx.id)]);
      setRxId(rx.id);
    },
    pack,
    /** Per pair, on top of the frame. */
    price: on && offered && pack ? Number(pack.price) + extras.reduce((sum, e) => sum + Number(e.price), 0) : 0,
    /** What's still to choose, for the Add to bag button; empty when done (or frame only). */
    missing:
      !on || !offered ? "" : rxId === null || options?.prescription_problem ? d.chooseRx : !pack ? d.chooseLenses : "",
    lenses: ready ? { use, package_id: pack.id, extra_ids: extras.map((e) => e.id), prescription_id: rxId } : null,
  };
}
export type LensState = ReturnType<typeof useLenses>;

/** Frame only, or made up with the shopper's prescription: what for, whose prescription, which lenses, extras. */
export function LensPicker({ lang, d, lens }: { lang: Locale; d: LensStrings; lens: LensState }) {
  const { me } = useCommerce();
  const [editing, setEditing] = useState<Prescription | "new" | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const g = d.glasses;
  const options = lens.options;
  if (!lens.offered || !options) return null;
  const tints = lens.pack?.extras.some((e) => e.extra_group === "tint");
  return (
    <div className="opt lenspick" id="lenses">
      <div className="opt__head">
        <span className="opt__label">{g.title}</span>
        {lens.price > 0 && (
          <span className="opt__value turn" key={lens.price}>
            +{money(lens.price, lang)}
          </span>
        )}
      </div>
      <div className="seg" role="group" aria-label={g.title}>
        <button type="button" aria-pressed={!lens.on} onClick={() => lens.setOn(false)}>
          {g.frameOnly}
        </button>
        <button type="button" aria-pressed={lens.on} onClick={() => lens.setOn(true)}>
          {g.withRx}
        </button>
      </div>

      {lens.on && (
        <>
          <fieldset className="lenspick__step">
            <legend className="opt__label">{g.useTitle}</legend>
            <div className="chips">
              {options.uses.map((u) => (
                <label key={u} className="chip">
                  <input
                    type="radio"
                    name="lens-use"
                    className="sr-only"
                    checked={lens.use === u}
                    onChange={() => lens.setUse(u)}
                  />
                  {g.uses[u]}
                </label>
              ))}
            </div>
            <p className="note" aria-live="polite">
              {g.useHelp[lens.use]}
            </p>
          </fieldset>

          <fieldset className="lenspick__step" data-missing={lens.missing === g.chooseRx || undefined}>
            <legend className="opt__label">{g.rxTitle}</legend>
            {!me ? (
              <>
                <p className="note">{g.signIn}</p>
                {signingIn ? (
                  <SignIn lang={lang} d={d.account} failed={d.bag.failed} onDone={() => setSigningIn(false)} />
                ) : (
                  <button type="button" className="btn btn--ghost" onClick={() => setSigningIn(true)}>
                    {g.signInButton}
                  </button>
                )}
              </>
            ) : (
              <>
                {lens.saved && lens.saved.length > 0 && (
                  <div className="ship ship--list">
                    {lens.saved.map((rx) => (
                      <label key={rx.id}>
                        <input
                          type="radio"
                          name="lens-rx"
                          checked={lens.rxId === rx.id}
                          disabled={Boolean(rx.glasses_problem) && lens.rxId !== rx.id}
                          onChange={() => lens.setRxId(rx.id)}
                        />
                        <span>
                          <b>{rx.profile_name}</b>
                          <small>
                            <bdi dir="ltr">
                              {eyes(rx, d.pdp) || g.photoOnly}
                              {rx.pd
                                ? ` · PD ${Number(rx.pd)}`
                                : rx.right_pd
                                  ? ` · PD ${Number(rx.right_pd)}/${Number(rx.left_pd)}`
                                  : ""}
                            </bdi>
                          </small>
                          {rx.glasses_problem && <small className="field__err">{rx.glasses_problem}</small>}
                          <button
                            type="button"
                            className="textbtn"
                            aria-label={t(d.account.rxEditOf, { name: rx.profile_name })}
                            onClick={() => setEditing(rx)}
                          >
                            {d.account.rxEdit}
                          </button>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="field__err" role="alert">
                  {options.prescription_problem}
                </p>
                <button type="button" className="btn btn--ghost" onClick={() => setEditing("new")}>
                  {g.rxAdd}
                </button>
              </>
            )}
          </fieldset>

          <fieldset className="lenspick__step" data-missing={lens.missing === g.chooseLenses || undefined}>
            <legend className="opt__label">{g.lensTitle}</legend>
            <div className="ship ship--list">
              {options.packages.map((p) => (
                <label key={p.id}>
                  <input
                    type="radio"
                    name="lens-package"
                    checked={lens.packageId === p.id}
                    disabled={Boolean(p.problem)}
                    onChange={() => lens.setPackageId(p.id)}
                  />
                  <span>
                    <b>
                      {p.package_name} · <bdi>{p.lens_index}</bdi>
                    </b>
                    {p.suggested && <span className="tag">{g.suggested}</span>}
                    {p.description && <small>{p.description}</small>}
                    <small>{t(g.days, { n: p.days_to_make })}</small>
                    {p.included.length > 0 && (
                      <small>{t(g.included, { list: p.included.map((e) => e.extra_name).join(", ") })}</small>
                    )}
                    {p.problem && <small className="field__err">{p.problem}</small>}
                  </span>
                  <span className="ship__price">+{money(p.price, lang)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {lens.pack && lens.pack.extras.length > 0 && (
            <fieldset className="lenspick__step">
              <legend className="opt__label">{g.extrasTitle}</legend>
              {tints && <p className="note">{g.oneTint}</p>}
              <div className="ship ship--list">
                {lens.pack.extras.map((e) => (
                  <label key={e.id}>
                    <input
                      type="checkbox"
                      checked={lens.extraIds.includes(e.id)}
                      onChange={() => lens.toggleExtra(e.id, e.extra_group === "tint")}
                    />
                    <span>
                      <b>{e.extra_name}</b>
                      {e.description && <small>{e.description}</small>}
                    </span>
                    <span className="ship__price">+{money(e.price, lang)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <p className="note">{g.promise}</p>
        </>
      )}

      <Sheet
        title={editing === "new" ? g.rxAdd : d.account.rxEdit}
        close={d.common.close}
        open={editing !== null}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <RxForm
            key={editing === "new" ? "new" : editing.id}
            d={d}
            now={editing === "new" ? null : editing}
            glasses
            onCancel={() => setEditing(null)}
            onSaved={(rx) => {
              lens.addSaved(rx);
              setEditing(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}
