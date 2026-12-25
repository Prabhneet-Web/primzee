"use client";

import { useLayoutEffect } from "react";

/** Next goes to the top of a new page only once its products are in; until then a page opened from far down showed its
 *  footer. In a loading page this goes there at once. Not run on a visit's first page, nor on Back (it's kept). */
export function ToTop() {
  useLayoutEffect(() => {
    scrollTo({ top: 0, behavior: "instant" });
  }, []);
  return null;
}
