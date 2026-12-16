import black from "./assets/logo-black.webp";
import white from "./assets/logo-white.webp";

/** The PRIMZEE logo as the designer supplied it, never retyped: white on dark, black on light and on paper. 180px is
 *  the brand guide's least width. */
export const Logo = ({ tone = "black" }: { tone?: "white" | "black" }) => (
  <img className="logo" src={tone === "white" ? white : black} width={180} height={38} alt="PRIMZEE" />
);
