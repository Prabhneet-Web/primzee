export const PAGE = 24; // products on screen before "Show more"

/** Which cards of a page are large (two columns wide) in a list of `columns`: about one in eight, a row or more apart,
 *  at the end of one row and the start of the next one's. As many as it takes for every row to be full: no number of
 *  products leaves a hole. */
export function largeCards(n: number, columns: number): Set<number> {
  if (n === 1) return new Set(); // the only one is an ordinary card
  let large = Math.floor(n / 8);
  while ((n + large) % columns) large++;
  const rows = (n + large) / columns,
    at = new Set<number>();
  for (let row = 0, i = 0, start = false; row < rows; row++) {
    const here = Math.floor(((row + 1) * large) / rows) - Math.floor((row * large) / rows);
    const small = columns - 2 * here;
    for (let k = 0; k < here; k++) at.add(i + (start ? 0 : small) + k);
    if (here) start = !start;
    i += here + small;
  }
  return at;
}
