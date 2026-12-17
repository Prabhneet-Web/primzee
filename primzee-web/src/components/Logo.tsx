import black from "@/assets/logo-black.webp";
import white from "@/assets/logo-white.webp";
import symbol from "@/assets/symbol-white.webp";

/** The PRIMZEE logo as the designer supplied it, never retyped: white on dark, black on light. The brand guide's least
 *  width is 180px; where a phone's bar has less room (`bar`), the symbol stands alone. */
export function Logo({ tone = "white", bar = false }: { tone?: "white" | "black"; bar?: boolean }) {
  const { src, width, height } = tone === "white" ? white : black;
  return (
    <picture>
      {bar && <source media="(max-width:374px)" srcSet={symbol.src} width={symbol.width} height={symbol.height} />}
      <img className="logo" src={src} width={width} height={height} alt="PRIMZEE" />
    </picture>
  );
}
