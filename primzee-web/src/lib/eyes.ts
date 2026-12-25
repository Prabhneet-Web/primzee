import data from "./eyes.json";

/** Where the eyes are in a catalogue photo, as shares of its width and height, so a picture can open from the pupil
 *  and faces can share one eye line. Measured once for each photo, by its file name.
 *  ponytail: a list in the code; when staff add photos often, make it two clicks on the photo in Admin › Products. A
 *  close-up that isn't here gets the usual place; for a face or a packshot whoever asks decides (cards: the usual place
 *  for a face, a packshot whole). */
const key = (url: string) =>
  url
    .split(/[?#]/)[0]
    .split("/")
    .slice(-2)
    .join("/")
    .replace(/\.\w+$/, "");
const at = (group: "eyes" | "faces" | "items", url = "") =>
  (data[group] as Record<string, number[] | undefined>)[key(url)];

/** An eye close-up: the iris's centre and radius; `flip` when it's the other eye (the brow on the right). */
export function irisOf(url?: string) {
  const [x, y, r, flip] = at("eyes", url) ?? [0.5, 0.555, 0.195];
  return { x, y, r, flip: Boolean(flip) };
}

/** A face: both pupils, left one in the picture first. `most`: how wide it can go, as a share of its place, before the
 *  arm of the frame she wears is cut by the edge (the fifth number: where that arm ends). */
export function pupilsOf(url?: string) {
  const p = at("faces", url);
  return (
    p && {
      left: { x: p[0], y: p[1] },
      right: { x: p[2], y: p[3] },
      most: p[4] ? 0.49 / ((p[0] + p[2]) / 2 - p[4]) : Infinity,
    }
  );
}

/** A packshot of a frame or a lash: its centre and width. */
export function itemOf(url?: string) {
  const p = at("items", url);
  return p && { x: p[0], y: p[1], w: p[2] };
}
