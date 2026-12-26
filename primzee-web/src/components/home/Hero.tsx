"use client";

import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { flushSync } from "react-dom";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { blink, OPEN, still } from "@/components/open";
import type { Look, Place } from "@/components/Splash";
import { TryOnLink } from "@/components/TryOn";
import { Icon } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { t } from "@/lib/format";

/** One category's part in the opening: its word, its words and what of it can be shown (built in the home page). */
export type Act = {
  slug: string;
  name: string;
  word: string; // "Your eyes, in any {word}."
  lede: string;
  count: string; // "38 shades"
  from: string; // "from QAR 109"
  shop: { label: string; href: string };
  tryLabel: string;
  looks: Look[];
};

/** On show: look `i`, or somebody wearing that lens shade. `was`: the picture under the one that's opening. */
type Shown = { i: number; worn: boolean; was?: string };
const picOf = (i: number, worn: boolean) => `${i}${worn ? "w" : ""}`;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The home opening: one large eye inside the sentence "Your eyes, in any shade." A new shade opens from the pupil and
 *  runs on into the word; the lids and skin stay. Other categories are people: the camera pulls back from the eye, and
 *  from one person to another it blinks. The picture, name, price, word and buttons change in one step, once the new
 *  picture is ready. */
export function Hero({ lang, d, acts }: { lang: Locale; d: Dictionary["home"]; acts: Act[] }) {
  const looks = acts.flatMap((a, act) => a.looks.map((look) => ({ ...look, act })));
  const [now, setNow] = useState<Shown>({ i: 0, worn: false });
  const [pics, setPics] = useState<string[]>([]); // the pictures asked for so far, one step ahead
  const [picked, setPicked] = useState(0); // the ring follows a tap at once, the picture when it's there
  const [playing, setPlaying] = useState(true);
  const [said, setSaid] = useState(""); // for screen readers, after a pick by hand only
  const hero = useRef<HTMLElement>(null);
  const shown = useRef(now);
  const latest = useRef(0);
  const moves = useRef<Animation[]>([]);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const resting = useRef(0);
  const held = useRef(false); // it played until she touched something here, and goes on when she lets go
  const steps = turnOf(acts);
  const router = useRouter();

  const ask = useCallback((id: string) => setPics((all) => (all.includes(id) ? all : [...all, id])), []);

  /** Shows a look once its picture is ready. Nothing: a later call took over. False: the picture didn't come. */
  const show = async (i: number, worn = false) => {
    const turn = ++latest.current;
    const id = picOf(i, worn);
    if (id === picOf(shown.current.i, shown.current.worn)) {
      setPicked(i);
      return true;
    }
    flushSync(() => ask(id));
    const root = hero.current!;
    const pic = root.querySelector<HTMLImageElement>(`[data-pic="${id}"]`);
    const ready = await pic?.decode().then(
      () => true,
      () => false,
    );
    if (turn !== latest.current) return;
    if (!pic || !ready) {
      setPics((all) => all.filter((p) => p !== id)); // the next turn or tap asks for it again
      return false;
    }

    moves.current.forEach((a) => a.finish());
    const from = shown.current;
    const eye = looks[i].eye && !worn;
    const wasEye = looks[from.i].eye && !from.worn;
    const change = (was?: string) =>
      flushSync(() => {
        setNow((shown.current = { i, worn, was }));
        setPicked(i);
      });
    const stage = root.querySelector<HTMLElement>(".hero__eye")!;
    if (still()) change();
    else if (!wasEye && (eye || !from.worn)) {
      await new Promise<void>((shut) =>
        blink(stage, () => shut(turn === latest.current ? change() : undefined), "var(--fy)"),
      );
      if (turn !== latest.current) return;
    } else {
      change(picOf(from.i, from.worn));
      moves.current = eye
        ? bloom(pic, root.querySelector<HTMLElement>(`[data-shade="${i}"]`))
        : wasEye
          ? pullBack(root.querySelector<HTMLElement>(".hero__macro")!, pic, looks[0].eye!, look(i, worn))
          : [putOn(pic, look(i, worn))];
      Promise.all(moves.current.map((a) => a.finished)).then(
        () => setNow((n) => (picOf(n.i, n.worn) === id ? { i, worn } : n)),
        () => {},
      );
    }
    return true;
  };
  const look = (i: number, worn: boolean): Place => ((worn ? undefined : looks[i].eye) ?? looks[i].face)!;

  /** By hand: the play stops for good, the ring answers at once, and the one after it starts to load. Answers as show. */
  const pick = async (i: number) => {
    setPlaying(false);
    setPicked(i);
    const done = await show(i);
    if (done === false) setPicked(shown.current.i);
    if (!done) return done;
    setSaid(`${looks[i].name}, ${looks[i].price}`);
    ask(picOf((i + 1) % looks.length, false));
    return true;
  };
  /** Back to the category on show while another is still coming: that one doesn't come any more. */
  const pickAct = async (act: number) => {
    const { i } = shown.current;
    const to = looks[i].act === act ? i : looks.findIndex((l) => l.act === act);
    if (to !== i || picked !== i) return pick(to);
  };

  /** Under her finger or mouse nothing changes, also not to a picture that's still coming. */
  const hold = () => {
    held.current ||= playing;
    latest.current++;
    setPlaying(false);
  };
  const letGo = () => {
    if (held.current) setPlaying(true);
    held.current = false;
  };
  const press = {
    onPointerDown: hold,
    onPointerLeave: letGo, // a finger that scrolls the page or slides off; after a tap the click comes last
    onClick: () => {
      held.current = false;
      setPlaying(false);
    },
  };

  // Left alone it loops, about 9 seconds a round, from what's on show. The line over the category is the clock: it
  // starts when the picture is on show, never before. It holds while she uses the opening (Play itself
  // apart) or has scrolled on.
  const play = useRef(show);
  useEffect(() => {
    play.current = show;
  });
  useEffect(() => {
    if (!playing || still()) return;
    const root = hero.current!;
    let live = true;
    let clock: Animation | undefined;
    const busy = () =>
      document.hidden ||
      root.querySelector(".hero__eye")!.getBoundingClientRect().bottom < 120 || // behind the header
      document.querySelector("dialog[open]") || // the try-on needs all of the phone
      root.matches(":has(:focus-visible:not(.hero__pause))") ||
      (matchMedia("(hover:hover)").matches &&
        root.querySelector(":is(.hero__item,.hero__sets,.hero__btns,.hero__shelf):hover"));
    void (async () => {
      // On a first visit the splash comes first.
      while (live && document.getElementById("intro")?.checkVisibility?.({ visibilityProperty: true })) await wait(60);
      if (!live) return;
      const { i, worn } = shown.current;
      const at = steps.findIndex((s) => s.i === i && s.worn === worn);
      for (let k = Math.max(0, at); live; k = (k + 1) % steps.length) {
        const step = steps[k];
        const next = steps[(k + 1) % steps.length];
        const done = await play.current(step.i, step.worn);
        if (!live) return;
        ask(picOf(next.i, next.worn));
        if (done === false) {
          await wait(step.ms);
          continue;
        }
        clock?.cancel();
        clock = new Animation(
          new KeyframeEffect(
            root.querySelectorAll(".hero__clock")[step.act],
            { transform: step.part.map((p) => `scaleX(${p})`) },
            { duration: step.ms, fill: "forwards" },
          ),
        );
        clock.play();
        await clock.finished.catch(() => {});
        while (live && busy()) await wait(400);
      }
    })();
    return () => {
      live = false;
      clock?.cancel();
    };
    // The turn is made from the shop's own list, which doesn't change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // A sideways swipe on the picture goes to the next one or back; up and down stays the page's (touch-action).
  const onMove = (e: PointerEvent) => {
    const at = swipe.current;
    const dx = at ? e.clientX - at.x : 0;
    if (!at || !e.buttons || Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(e.clientY - at.y) * 1.5) return;
    swipe.current = null;
    const step = (dx < 0 ? 1 : -1) * (lang === "ar" ? -1 : 1);
    pick((picked + step + looks.length) % looks.length);
  };

  const first = looks[0];
  const it = looks[now.i];
  const act = acts[it.act];
  const on = picOf(now.i, now.worn);
  const ids = now.was ? [now.was, on] : [on];
  const off = (id: string) => (ids.includes(id) ? undefined : true);
  const [line, rest = ""] = d.heroTitleAny.split(/<\/?em>/);
  const [before, after = ""] = rest.split("{word}");
  const words = new Intl.ListFormat(lang === "ar" ? "ar" : "en-GB", { type: "disjunction" });
  const inks = it.eye ? [...new Set(ids.map((id) => parseInt(id)))].filter((i) => looks[i].eye) : [];
  const picture = (id: string) => {
    const place = look(parseInt(id), id.endsWith("w"));
    return (
      <Image
        key={id}
        className={`at-eye${place.tilt === undefined ? " hero__iris" : " at-eye--two"}`}
        data-pic={id}
        data-off={off(id)}
        data-on={id === on || undefined}
        src={place.src}
        alt={id === on ? it.name : ""}
        width={1000}
        height={1000}
        sizes={place.sizes}
        loading="eager"
        draggable={false}
        style={place.style}
      />
    );
  };
  const faces = pics.filter((id) => id.endsWith("w") || !looks[parseInt(id)].eye);

  return (
    <section className="hero on-dark" ref={hero} aria-labelledby="hero-t" data-playing={playing || undefined}>
      <div
        className="hero__stage"
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={onMove}
        onPointerUp={() => {
          swipe.current = null;
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
      >
        <div className="hero__eye">
          {first.eye && (
            <div className="hero__macro" data-off={ids.some((id) => !faces.includes(id)) ? undefined : true}>
              <Image
                className="at-eye"
                src={first.eye.src}
                alt={on === "0" ? first.name : ""}
                width={1000}
                height={1000}
                sizes={first.eye.sizes}
                priority
                draggable={false}
                style={first.eye.style}
              />
              {pics.filter((id) => !faces.includes(id)).map(picture)}
            </div>
          )}
          {(first.eye ? faces : [...new Set(["0", ...faces])]).map(picture)}
        </div>
      </div>
      <div className="wrap hero__in">
        {/* First: who has the page read out can stop it before the parts that change. */}
        <button
          type="button"
          className="hero__pause"
          aria-label={playing ? d.heroPause : d.heroPlay}
          onClick={() => {
            if (playing) latest.current++;
            setPlaying(!playing);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M3 2h2.5v10H3zM8.5 2H11v10H8.5z" /> : <path d="M3.5 1.5v11l9-5.5z" />}
          </svg>
        </button>
        <h1 className="hero__t" id="hero-t">
          <span className="sr-only">{t(`${line}${rest}`, { word: words.format(acts.map((a) => a.word)) })}</span>
          <span aria-hidden="true">{line}</span>
          <em aria-hidden="true">
            {before}
            <span className="hero__word">
              {act.word}
              {after}
              {inks.map((i) => (
                <b
                  key={i}
                  data-shade={i}
                  data-word={act.word + after}
                  style={
                    {
                      ...looks[i].eye!.style,
                      "--c": looks[i].hex,
                      "--ink": `url("${thumb(looks[i].eye!.src)}")`,
                    } as CSSProperties
                  }
                >
                  {act.word}
                  {after}
                </b>
              ))}
            </span>
          </em>
        </h1>
        <div className="hero__copy">
          <div className="hero__fit">
            {acts.map((a) => (
              <p key={a.slug} className="lede" data-off={a !== act || undefined}>
                {a.lede}
              </p>
            ))}
          </div>
          <div className="hero__btns" {...press}>
            <Link className="btn" href={act.shop.href}>
              <Labels all={acts.map((a) => a.shop.label)} on={it.act} arrow />
            </Link>
            {looks.some((l) => l.act === it.act && l.canTry) && (
              <TryOnLink className="btn btn--ghost" sku={it.code} href={it.tryHref}>
                <Labels all={acts.map((a) => a.tryLabel)} on={it.act} />
              </TryOnLink>
            )}
          </div>
        </div>
        <div className="hero__rail">
          <Link className="hero__item" href={it.href} {...press}>
            <b>{it.name}</b>
            <span>
              {it.price} <Icon name="arrow" size={16} />
            </span>
          </Link>
          <div className="hero__sets" {...press}>
            {acts.map((a, k) => (
              <div
                key={a.slug}
                role="group"
                aria-label={a.looks[0].eye ? d.pickerLabel : t(d.pickerLabelAny, { category: a.name })}
                data-off={k !== it.act || undefined}
              >
                {looks.map(
                  (l, i) =>
                    l.act === k && (
                      <button
                        type="button"
                        key={l.code}
                        className="hero__dot"
                        aria-pressed={i === picked}
                        aria-label={t(d.pickerDot, { name: l.product, shade: l.shade })}
                        onClick={() => pick(i)}
                      >
                        <Small look={l} />
                      </button>
                    ),
                )}
              </div>
            ))}
          </div>
        </div>
        {/* What the shop sells. A mouse resting on one shows it above and a click goes there; on a touch screen the first
            tap shows it and the next one goes. */}
        <nav className="hero__shelf" aria-label={d.catEyebrow} onPointerLeave={letGo}>
          {acts.map((a, k) => (
            <Link
              key={a.slug}
              href={a.shop.href}
              data-on={k === it.act || undefined}
              onClick={async (e) => {
                if (k === it.act || !matchMedia("(hover:none)").matches) return;
                e.preventDefault();
                if ((await pickAct(k)) === false) router.push(a.shop.href); // no picture to show: the tap still goes there
              }}
              onPointerEnter={(e) => {
                if (e.pointerType !== "mouse") return;
                resting.current = window.setTimeout(() => {
                  hold();
                  void pickAct(k);
                }, 120);
              }}
              onPointerLeave={() => clearTimeout(resting.current)}
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && pickAct(k)}
            >
              <i className="hero__clock" aria-hidden="true" />
              <span className="hero__pic" aria-hidden="true">
                <Small look={a.looks[0]} />
              </span>
              <span>
                <b>{a.name}</b>
                <span>{a.count}</span> <small>{a.from}</small>
              </span>
              <Icon name="arrow" size={18} />
            </Link>
          ))}
        </nav>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </section>
  );
}

/** The labels of every category in one place, one showing: the button never changes its size. */
const Labels = ({ all, on, arrow }: { all: string[]; on: number; arrow?: boolean }) => (
  <span className="hero__fit">
    {all.map((label, i) => (
      <span key={i} data-off={i !== on || undefined}>
        {label} {arrow && <Icon name="arrow" size={16} />}
      </span>
    ))}
  </span>
);

/** A look's small picture: the iris, or the eyes wearing it. After the large one (low). */
function Small({ look }: { look: Look }) {
  const place = (look.eye ?? look.face)!;
  return (
    <i className={look.eye ? undefined : "is-worn"}>
      <Image
        className="at-eye"
        src={place.src}
        alt=""
        width={128}
        height={128}
        loading="eager"
        fetchPriority="low"
        style={place.style}
      />
    </i>
  );
}

/** The small picture's own file, for the word: nothing more to load. */
const thumb = (src: string) => getImageProps({ src, alt: "", width: 128, height: 128 }).props.src;

/** The rounds it plays by itself, over and over: two shades, somebody wearing the second (a lenses-only shop goes on to a
 *  third), then one of each other category. Each round goes on to the next ones, until all have been on show. `part`:
 *  how much of its category's line each step fills. */
function turnOf(acts: Act[]) {
  const shades = acts.length > 1 ? 2 : 3;
  return Array.from({ length: Math.max(...acts.map((a) => a.looks.length)) }, (_, round) => {
    let first = 0;
    return acts.flatMap(({ looks }, act) => {
      const from = first;
      first += looks.length;
      const nth = (n: number) => from + (n % looks.length);
      const n = round * shades;
      const plan = looks[0].eye
        ? [
            { i: nth(n), worn: false, ms: 1500 },
            { i: nth(n + 1), worn: false, ms: 1500 },
            { i: nth(n + 1), worn: true, ms: 2300 },
            ...(shades > 2 ? [{ i: nth(n + 2), worn: false, ms: 1500 }] : []),
          ].filter((s) => looks[s.i - from][s.worn ? "face" : "eye"])
        : [{ i: nth(round), worn: false, ms: 2000 }];
      return plan.map((s, k) => ({ ...s, act, part: [k / plan.length, (k + 1) / plan.length] }));
    });
  }).flat();
}

const spot = ({ x, y }: { x: number; y: number }) => `${x * 100}% ${y * 100}%`;

/** A new shade: from the pupil to the edge of the iris, then on through the word in reading direction, on one clock. */
function bloom(pic: HTMLElement, ink: HTMLElement | null) {
  const time = { duration: matchMedia("(max-width:760px)").matches ? 640 : 800 };
  const { x, y, r } = Object.fromEntries(["x", "y", "r"].map((k) => [k, Number(pic.style.getPropertyValue(`--${k}`))]));
  const from = document.dir === "rtl" ? "100%" : "0%";
  const moves = [
    pic.animate(
      [
        { clipPath: `circle(${r * 30}% at ${spot({ x, y })})`, easing: "cubic-bezier(.4,0,.3,1)" },
        { clipPath: `circle(${r * 118}% at ${spot({ x, y })})`, offset: 0.66 },
        { clipPath: `circle(${r * 118}% at ${spot({ x, y })})` },
      ],
      time,
    ),
  ];
  if (ink)
    moves.push(
      ink.animate(
        [
          { clipPath: `circle(0% at ${from} 60%)` },
          { clipPath: `circle(0% at ${from} 60%)`, offset: 0.42, easing: "cubic-bezier(.3,.2,.3,1)" },
          { clipPath: `circle(145% at ${from} 60%)` },
        ],
        time,
      ),
    );
  return moves;
}

/** One camera: it draws back from the close-up until the person wearing it is in view. Her pupil starts exactly where
 *  the close-up's is and as large, and her head turns level as it goes. */
function pullBack(macro: HTMLElement, pic: HTMLElement, eye: Place, face: Place) {
  const a = macro.querySelector("img")!.getBoundingClientRect();
  const b = pic.getBoundingClientRect();
  const box = macro.getBoundingClientRect();
  const x = a.left + a.width * eye.x;
  const y = a.top + a.height * eye.y;
  const dx = b.left + b.width * face.px! - x;
  const dy = b.top + b.height * face.py! - y;
  // An iris is as wide as 0.19 of the way between the pupils.
  const zoom = (a.width * eye.r) / (b.width * face.r * 2 * 0.095);
  const time = { duration: 900, easing: OPEN };
  return [
    pic.animate(
      [
        {
          transformOrigin: spot({ x: face.px!, y: face.py! }),
          transform: `translate(${-dx}px,${-dy}px) rotate(${-face.tilt!}rad) scale(${zoom})`,
          opacity: 0,
        },
        { opacity: 1, offset: 0.24 },
        { transformOrigin: spot({ x: face.px!, y: face.py! }), transform: "none", opacity: 1 },
      ],
      time,
    ),
    macro.animate(
      [
        { transformOrigin: `${x - box.left}px ${y - box.top}px`, transform: "none" },
        {
          transformOrigin: `${x - box.left}px ${y - box.top}px`,
          transform: `translate(${dx}px,${dy}px) rotate(${face.tilt}rad) scale(${1 / zoom})`,
        },
      ],
      time,
    ),
  ];
}

/** Glasses over a face that's already there: the frame first, at its own size, on the same eyes; then the person, from
 *  there outwards, with a soft edge. */
function putOn(pic: HTMLElement, face: Place) {
  const { clientWidth: w, clientHeight: h } = pic;
  const oval = (rx: number, ry: number) => ({
    maskImage: `radial-gradient(closest-side,#000 70%,transparent),${getComputedStyle(pic).maskImage}`,
    maskRepeat: "no-repeat",
    maskSize: `${2 * rx * w}px ${2 * ry * h}px,auto,auto`,
    maskPosition: `${(face.x - rx) * w}px ${(face.y - ry) * h}px,0 0,0 0`,
  });
  return pic.animate(
    [
      { ...oval(face.r * 3.2, face.r * 1.6), opacity: 0 },
      { ...oval(face.r * 3.2, face.r * 1.6), opacity: 1, offset: 0.24, easing: "cubic-bezier(.5,0,.2,1)" },
      { ...oval(1.5, 1.5), opacity: 1 },
    ],
    { duration: 520 },
  );
}
