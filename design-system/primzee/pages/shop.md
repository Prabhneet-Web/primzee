# Shop pages

Overrides `MASTER.md` for everything under `/shop`: Lenses, Glasses, Eyelashes, Bestsellers, Offers, search and the filter pages (`/shop/brown`, `/shop/glasses/round`). Code: `components/shop/ShopPage.tsx`, `ShopBar.tsx`, `components/ProductCard.tsx`.

## Order of the page
1. **Band (`.shophead`)**, black with a plum glow: breadcrumb, title, intro (written by staff), then the ways on.
   - Photo: the chosen filter's picture, else the category's, both from Admin. It fades out towards the words, so text never sits on a face. Views (Bestsellers, Offers, search) have none.
   - **Categories (`.shelves`)**: underlined words, only when the shop sells more than one. Hidden above 1240px on category pages, where the menu has them.
   - **Main filter (`.looks`)**: round picture links. Lenses use eye photos, glasses and lashes use line drawings (`ShapeIcon`). "All" comes first. The chosen one has a ring and bold text, not colour alone. On phones the row scrolls sideways and the last one is cut off on purpose, to show there's more.
   - Offers adds the code chosen in Admin, with Copy.
2. **Toolbar (`.shopbar`)**, sticky, one row at every width: count, applied filters as removable chips, Filters (n), Sort.
3. **Products**: 4 across for lenses and mixed pages. 3 across for one other category (`.grid--wide`), with a lower frame, because frames and lashes are wide. Phones always 2.

## Product card
- Brand, name, details, price. The heart sits beside the name, not on the photo.
- Sale or New is a small pill at the bottom of the photo.
- Glasses show the frame first and the face on hover. Lenses and lashes show the face or eye first.
- Compare shows on hover or focus with a mouse, and always on touch screens.

## Rules
- The band's pictures are links with real addresses; they keep the sort order.
- Cards appear at once. No scroll-in animation on listing pages.
- Loading keeps the band, toolbar and a screen of products in place.
