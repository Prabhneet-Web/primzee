# Shop pages

Overrides `MASTER.md` for everything under `/shop`: Lenses, Glasses, Eyelashes, Bestsellers, Offers, search and the filter pages (`/shop/brown`, `/shop/glasses/round`). Code: `components/shop/` (`Band`, `ShopBar`, `ShopGrid`, `Turn`, `rhythm.ts`), `components/ProductCard.tsx`. The band lives in `shop/layout.tsx`, so it stays in place while the products change.

## Order of the page
1. **Band (`.shophead`)**, black, straight on from the menu: title, intro (written by staff), then the main filter.
   - **Photo:** somebody wearing the chosen filter, cropped to the eyes, in a frame with one wide curve. It is twice as wide as it is high, beside the title; from 1280px it takes the band's whole height (500px wide at most). So the glasses or lashes are always whole. On very wide screens its edge lines up with the page. Views (Bestsellers, Offers, search) have none.
   - **Main filter (`.looks`):** round picture links. Lenses use eye photos; glasses and lashes use line drawings (`ShapeIcon`). "All" comes first. One ring travels to the chosen one, and its name is bold, not colour alone. The row ends before the photo and never runs over the face; what doesn't fit fades out and slides.
   - **Categories (`.shelves`):** words, only where the menu doesn't show them.
   - Offers shows only the categories that have something on sale, and adds the code chosen in Admin, with Copy.
2. **Toolbar (`.shopbar`)**, sticky, one line: count, the photo switch, Filters (n), Sort. On phones Filters and Sort are icons. Once the band is out of sight, the chosen picture takes the count's place and goes back to it. Applied filters are a row of removable chips under it, Daily and Monthly included.
3. **Products:** 4 across for lenses and mixed pages, 3 across for one other category (`.grid--wide`), 2 on phones. Now and then a card is two columns wide and shows somebody wearing it (`rhythm.ts`); a single product is an ordinary card. "Show more" adds the next ones.

## Rules
- The first product starts at about 430px on a computer and 340px on a phone.
- The photo switch: "Product / On the face" for glasses and lashes, "Face / Eye" for lenses. It turns every card and is remembered. On phones the second photos load only when it's used.
- The band's pictures are links with real addresses; they keep the sort order. The choice answers at once, before its products arrive.
- Words and prices are there at once. Only the photos open.
- Loading keeps the band, toolbar and a screen of products in place.
