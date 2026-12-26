import white from "@/assets/logo-white.webp";
import symbol from "@/assets/symbol-white.webp";

/** The PRIMZEE logo as the designer supplied it, never retyped, white: it always stands on black here. The brand guide's
 *  least width is 180px; where a phone's bar has less room (`bar`), the symbol stands alone. */
export function Logo({ bar = false }: { bar?: boolean }) {
  return (
    <picture>
      {bar && <source media="(max-width:374px)" srcSet={symbol.src} width={symbol.width} height={symbol.height} />}
      <img className="logo" src={white.src} width={white.width} height={white.height} alt="PRIMZEE" />
    </picture>
  );
}
