import type { Locale } from "@/lib/api";

/**
 * What a page looks like while it loads, built from the page's own layout classes (card, pdp, split...) so nothing
 * moves when the real content arrives. It fades in only after a quarter of a second, so fast answers never flash;
 * screen readers hear "Loading" once; the shimmer stops for people who ask for less motion (globals.css .sk).
 */
const LABEL: Record<Locale, string> = { en: "Loading…", ar: "جارٍ التحميل…" }; // UI microcopy

function Line({ w = "100%", h = 12 }: { w?: string; h?: number }) {
  return <span className="sk sk-line" style={{ inlineSize: w, blockSize: h }} />;
}

function Card() {
  return (
    <div className="card">
      <div className="card__media sk" />
      <div className="card__body sk-stack">
        <Line w="70%" h={14} />
        <Line w="40%" />
      </div>
    </div>
  );
}

const Grid = ({ n = 8 }: { n?: number }) => (
  <div className="grid">
    {Array.from({ length: n }, (_, i) => (
      <Card key={i} />
    ))}
  </div>
);

/** A line of a bag, an order or a list: a small picture, two lines of text, an amount. */
const Row = ({ thumb = true }: { thumb?: boolean }) => (
  <div className="sk-row">
    {thumb && <span className="sk sk-thumb" />}
    <span className="sk-stack" style={{ flex: 1 }}>
      <Line w="55%" h={14} />
      <Line w="35%" />
    </span>
    <Line w="18%" />
  </div>
);

const Head = () => (
  <div className="sk-stack sk-head">
    <Line w="160px" h={12} />
    <Line w="min(420px, 70%)" h={40} />
  </div>
);

const SHAPES = {
  /** The shop listing: its black header with the filter's pictures, the toolbar, product cards. */
  shop: () => (
    <>
      <div className="shophead on-dark">
        <div className="wrap shophead__in">
          <Head />
          <div className="looks">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className="sk looks__pic" />
            ))}
          </div>
        </div>
      </div>
      <div className="wrap section-sm" style={{ paddingTop: 64 }}>
        <Grid />
      </div>
    </>
  ),
  /** Just the cards (the shop page refiltering). */
  grid: () => <Grid />,
  /** A product: the big picture with its views, then the buying column. */
  pdp: () => (
    <div className="wrap">
      <Line w="220px" h={12} />
      <div className="pdp sk-pdp">
        <div>
          <div className="pdp__stage sk" />
          <div className="pdp__thumbs">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="sk" style={{ aspectRatio: "1 / 1" }} />
            ))}
          </div>
        </div>
        <div className="sk-stack" style={{ gap: 18 }}>
          <Line w="30%" />
          <Line w="80%" h={40} />
          <Line w="25%" h={20} />
          <div className="chips">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="sk sk-swatch" />
            ))}
          </div>
          <Line h={48} />
          <Line h={52} />
          <Line w="90%" />
          <Line w="75%" />
        </div>
      </div>
    </div>
  ),
  /** The bag or checkout: lines on one side, the summary on the other. */
  bag: () => (
    <div className="wrap split section-sm">
      <div className="lines">
        <Row />
        <Row />
        <Row />
      </div>
      <div className="sk-stack sk-box">
        <Line w="40%" h={16} />
        <Line />
        <Line />
        <Line w="60%" />
        <Line h={52} />
      </div>
    </div>
  ),
  /** An order: what happened, then its lines and the summary. */
  order: () => (
    <>
      <div className="accthead on-dark">
        <div className="wrap accthead__in">
          <Head />
        </div>
      </div>
      <div className="wrap section-sm">
        <div className="split">
          <div className="lines">
            <Row />
            <Row />
          </div>
          <div className="sk-stack sk-box">
            {[50, 70, 60, 80, 45].map((w, i) => (
              <Line key={i} w={`${w}%`} />
            ))}
          </div>
        </div>
      </div>
    </>
  ),
  /** The account under its header: its sections at the side, a list beside them. */
  account: () => (
    <div className="wrap account__in section-sm">
      <div className="acctnav sk-stack" style={{ gap: 26 }}>
        {[70, 55, 62, 74, 58, 66, 50].map((w, i) => (
          <Line key={i} w={`${w}%`} h={14} />
        ))}
      </div>
      <div className="acctmain">
        <Row />
        <Row />
        <Row />
      </div>
    </div>
  ),
  /** A list inside an account section: orders, points, wallet, reorders. */
  rows: () => (
    <div className="lines">
      <Row thumb={false} />
      <Row thumb={false} />
      <Row thumb={false} />
    </div>
  ),
  /** A page of words: a heading, then paragraphs. */
  page: () => (
    <div className="wrap section-sm">
      <Head />
      <div className="sk-stack" style={{ maxInlineSize: 720, gap: 14 }}>
        {[100, 96, 88, 100, 72, 94, 60].map((w, i) => (
          <Line key={i} w={`${w}%`} />
        ))}
      </div>
    </div>
  ),
};

export function Skeleton({ shape, lang }: { shape: keyof typeof SHAPES; lang: Locale }) {
  return (
    <div className="sk-wait">
      <output className="sr-only">{LABEL[lang] ?? LABEL.en}</output>
      <div aria-hidden>{SHAPES[shape]()}</div>
    </div>
  );
}
