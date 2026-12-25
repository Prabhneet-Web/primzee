import { irisOf, itemOf, pupilsOf } from "@/lib/eyes";

/** How pictures open and close, the same everywhere: Web Animations, transform and clip-path only. With reduced motion
 *  the change is simply made. */
export const OPEN = "cubic-bezier(.3,.7,.1,1)"; // --open in globals.css

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Another person or product in the same place: a blink. `el` closes to the line of the eyes (`eyes`, from its top) in
 *  150 ms, `change` swaps the picture while it's shut (React: flushSync; load the picture first), and it opens again in
 *  460 ms. A newer blink of the same element takes over from wherever the lids are, so the last choice wins. */
export function blink(el: HTMLElement, change: () => void, eyes = "46%") {
  if (still()) return change();
  const shut = `ellipse(90% 0% at 50% ${eyes})`,
    wide = `ellipse(90% 100% at 50% ${eyes})`;
  const now = getComputedStyle(el).clipPath;
  el.getAnimations().forEach((a) => a.cancel());
  const close = el.animate(
    { clipPath: [now === "none" ? wide : now, shut] },
    { duration: 150, easing: "ease-in", fill: "forwards" },
  );
  close.onfinish = () => {
    change();
    close.cancel();
    el.animate({ clipPath: [shut, wide] }, { duration: 460, easing: OPEN });
  };
}

/** Where a point of a photo (shares of its width and height, as in lib/eyes) lies on its <img>, in pixels, whatever
 *  object-fit: cover cuts away. `w` is the whole photo's width there. */
export function pointOn(img: HTMLImageElement, x: number, y: number) {
  const { clientWidth: W, clientHeight: H } = img,
    ratio = img.naturalWidth / img.naturalHeight || 1;
  const w = Math.max(W, H * ratio),
    h = w / ratio;
  const [ox, oy] = getComputedStyle(img)
    .objectPosition.split(" ")
    .map((v) => parseFloat(v) / 100);
  return { x: (W - w) * ox + x * w, y: (H - h) * oy + y * h, w };
}

/** Another colour in the same eye: `img`, loaded and lying over the old photo, opens from the pupil to the rim of the
 *  iris; lids and skin stay still and follow softly. `iris` is irisOf() of the photo. Resolves when it's done. */
export async function bloom(img: HTMLImageElement, iris: { x: number; y: number; r: number }) {
  if (still()) return;
  const { x, y, w } = pointOn(img, iris.x, iris.y),
    ring = (share: number) => `circle(${iris.r * w * share}px at ${x}px ${y}px)`;
  const copy = img.cloneNode() as HTMLImageElement;
  copy.alt = "";
  img.after(copy);
  copy.animate(
    { clipPath: [ring(0.3), ring(1.04)], opacity: [1, 1] },
    { duration: 460, easing: OPEN, fill: "forwards" },
  );
  await img
    .animate({ opacity: [0, 1] }, { duration: 340, delay: 160, easing: "ease-in-out", fill: "both" })
    .finished.catch(() => {});
  copy.remove();
}

/** From her eye to her face, one camera pulling back: keyframes for the close-up and for the portrait, both filling the
 *  same box, which keep the iris of one on the iris of the other at every moment, so nothing is ever pasted on. The
 *  close-up fades into the portrait around the eye. Null where the numbers are missing: then a plain slide or fade. */
export function pullBack(
  eye: HTMLImageElement,
  iris: { x: number; y: number; r: number; flip: boolean },
  face: HTMLImageElement,
  pupils: { left: { x: number; y: number }; right: { x: number; y: number } } | undefined,
) {
  if (!pupils) return null;
  const near = pointOn(eye, iris.x, iris.y),
    her = iris.flip ? pupils.left : pupils.right,
    far = pointOn(face, her.x, her.y);
  const dx = pupils.right.x - pupils.left.x,
    dy = pupils.right.y - pupils.left.y;
  const zoom = (iris.r * near.w) / (Math.hypot(dx, dy) * 0.093 * far.w), // an iris is that share of the eyes' distance
    tilt = (Math.atan2(dy, dx) * 180) / Math.PI;
  const steps = Array.from({ length: 25 }, (_, i) => i / 24);
  const away = (t: number) => Math.max(0, (t - 0.08) / 0.92); // first the edges of the close-up go soft, then it moves
  const place = (from: { x: number; y: number }, scale: number, turn: number, t: number) => {
    const back = (zoom ** (1 - t) - 1) / (zoom - 1); // a real zoom: one point of her face stays where it is
    const x = far.x + (near.x - far.x) * back,
      y = far.y + (near.y - far.y) * back;
    return `translate(${x}px,${y}px) rotate(${turn}deg) scale(${scale}) translate(${-from.x}px,${-from.y}px)`;
  };
  const soft = (r: number) => ({
    maskSize: `${2 * r}px ${2 * r}px`,
    maskPosition: `${near.x - r}px ${near.y - r}px`,
  });
  return {
    mask: "radial-gradient(closest-side,#000 45%,transparent)",
    eye: steps.map((t) => ({
      transform: place(near, zoom ** -away(t), tilt * away(t), away(t)),
      opacity: Math.min(1, Math.max(0, (0.6 - t) / 0.3)),
      ...soft(near.w * Math.max(0.42, 2 * 0.15 ** (t / 0.08))),
    })),
    face: steps.map((t) => ({ transform: place(far, zoom ** (1 - away(t)), tilt * (away(t) - 1), away(t)) })),
  };
}

let along: HTMLElement | undefined, watch: MutationObserver | undefined; // the picture that's travelling
const end = () => {
  watch?.disconnect();
  along?.remove();
  along = undefined;
};
/** The page's own first photo is there: once it's drawn and the picture has arrived, the picture goes. */
export function landed(own: HTMLImageElement | null) {
  const it = along;
  const moves = it?.getAnimations({ subtree: true }).map((a) => a.finished) ?? [];
  if (it) void Promise.allSettled([own?.decode(), ...moves]).then(() => it === along && end());
}

/** From a card to its page: the tapped picture itself goes to the page's stage and grows into it. A lens goes into her
 *  eye on the way (the pull-back, the other way round), a frame or a lash to where its page puts it. It's a copy above
 *  both pages: no tap, page or scroll ever waits for it, and it lies on the stage until the page's own photo is drawn,
 *  so the stage never opens empty. `vis` is the card's .card__vis. Photos without numbers: the page simply opens. */
export function travel(vis: HTMLElement) {
  end();
  const pic = (at: string) => vis.querySelector<HTMLImageElement>(`${at} .card__photo:last-child img`),
    url = (img: HTMLImageElement) => new URL(img.src).searchParams.get("url") ?? img.src;
  const lens = vis.matches(".card__vis--eye"),
    worn = pic(".card__b"),
    into = lens && worn && getComputedStyle(worn.closest(".card__b")!).opacity === "0"; // still her face: into her eye
  const img = lens && !into ? worn : pic(".card__a");
  if (still() || !img?.naturalWidth) return;
  const item = lens ? undefined : itemOf(url(img)),
    pupils = into ? pupilsOf(url(img)) : undefined;
  if (into ? !pupils : !lens && !item) return;

  const card = vis.getBoundingClientRect(),
    was = img.getBoundingClientRect(),
    corners = getComputedStyle(vis.closest(".card__media")!).borderRadius;
  const page = vis.closest("a")!.pathname;
  watch = new MutationObserver(() => {
    const stage =
      location.pathname === page &&
      [...document.querySelectorAll(".pdp__stage.sk,.stage__view")].find((el) => el.getClientRects().length);
    if (along && !stage) end(); // she went elsewhere
    if (along || !stage) return;
    if (into && !worn.naturalWidth) return end(); // her eye isn't here yet (a phone fetches it at the touch)
    if (scrollY) scrollTo({ top: 0, behavior: "instant" }); // the new page's, before Next does it: no footer flies by
    const to = stage.getBoundingClientRect();
    along = document.createElement("div");
    along.className = item ? "travel itemplate" : "travel";
    along.style.cssText = `inset:${to.top + scrollY}px auto auto ${to.left + scrollX}px;width:${to.width}px;height:${to.height}px`;
    const copy = (from: HTMLImageElement, style: string) => {
      const c = from.cloneNode() as HTMLImageElement;
      c.className = item ? "put" : "stage__photo";
      c.style.cssText = style;
      c.decoding = "sync";
      along!.append(c);
      return c;
    };
    const mine = copy(
      img,
      item ? `--w:${74 / item.w};--x:${item.x};--y:${item.y}` : into ? "object-position:50% 20%" : "",
    );
    const eye = into && copy(worn!, "");
    document.body.append(along);
    // It starts where it was on the card, at its size and cut to the card, and ends as the stage.
    const now = mine.getBoundingClientRect(),
      k = was.width / now.width,
      x = was.left - to.left - k * (now.left - to.left),
      y = was.top - to.top - k * (now.top - to.top);
    const cut = [
      (card.top - to.top - y) / k,
      to.width - (card.right - to.left - x) / k,
      to.height - (card.bottom - to.top - y) / k,
      (card.left - to.left - x) / k,
    ];
    const time = { duration: 460, easing: OPEN, fill: "both" } as const;
    along.animate(
      {
        transform: [`translate(${x}px,${y}px) scale(${k})`, "none"],
        clipPath: [
          `inset(${cut.map((n) => `${n}px`).join(" ")} round ${corners.replace(/[\d.]+/g, (n) => String(+n / k))})`,
          `inset(0px round ${getComputedStyle(stage).borderRadius})`,
        ],
      },
      time,
    );
    const move = eye && pullBack(eye, irisOf(url(eye)), mine, pupils);
    if (move) {
      eye.style.maskImage = move.mask;
      eye.style.maskRepeat = "no-repeat";
      eye.animate(move.eye.toReversed(), time);
      mine.animate(move.face.toReversed(), time);
    }
    if (stage.matches(".stage__view")) landed(stage.querySelector("img"));
  });
  watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
  setTimeout(() => !along && end(), 8000);
}

/** Runs once, when `share` of `el` is on the screen and the page has come to rest: nothing starts under a moving
 *  finger. Returns the clean-up. */
export function settled(el: Element, run: () => void, share = 0.6) {
  let seen = false,
    timer = 0;
  const wait = () => {
    clearTimeout(timer);
    if (seen)
      timer = window.setTimeout(() => {
        stop();
        run();
      }, 220);
  };
  const io = new IntersectionObserver(
    ([e]) => {
      seen = e.intersectionRatio >= share;
      wait();
    },
    { threshold: share },
  );
  const stop = () => {
    clearTimeout(timer);
    io.disconnect();
    removeEventListener("scroll", wait);
  };
  io.observe(el);
  addEventListener("scroll", wait, { passive: true });
  return stop;
}
