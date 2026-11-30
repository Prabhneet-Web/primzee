/**
 * Loading, one way everywhere (ui-ux-pro-max: skeletons, reserve space, no flash, reduced motion):
 * - <Loading shape="..."> draws the screen that's coming in grey, so nothing jumps when it arrives. It fades in only
 *   after a quarter of a second, so fast answers never flash, and screen readers hear "Loading" once.
 * - <TopBar> is a thin bar across the top while a page or a new period loads for the first time; background
 *   refreshes (badges, data already on screen) don't show it.
 * The shimmer stops for people who ask their device for less motion (index.css).
 */
import { useIsFetching } from "@tanstack/react-query";
import { Card, Col, Flex, Grid, Layout, Row } from "antd";

import { t } from "./i18n";

/** One grey bar. Width in % or px; height in px or %. */
function Bone({ w = "100%", h = 12, r = 4 }: { w?: number | string; h?: number | string; r?: number }) {
  return <span className="bone" style={{ inlineSize: w, blockSize: h, borderRadius: r }} />;
}

function Rows({ n = 6, cols = [38, 18, 14, 16] }: { n?: number; cols?: number[] }) {
  return (
    <Flex vertical gap={20}>
      {Array.from({ length: n }, (_, i) => (
        <Flex key={i} gap={16} align="center" justify="space-between">
          {cols.map((c, j) => (
            <Bone key={j} w={`${j ? c : Math.max(20, c - (i % 3) * 6)}%`} />
          ))}
        </Flex>
      ))}
    </Flex>
  );
}

const Stat = () => (
  <Card size="small" styles={{ body: { padding: 16 } }}>
    <Flex vertical gap={10}>
      <Bone w="45%" />
      <Bone w="70%" h={26} />
      <Bone w="55%" h={10} />
    </Flex>
  </Card>
);

const BARS = [46, 62, 38, 70, 55, 80, 66, 48, 72, 58, 84, 64];
const Chart = ({ h = 220 }: { h?: number }) => (
  <Card size="small" title={<Bone w={180} h={14} />}>
    <Flex align="flex-end" gap={10} style={{ blockSize: h }}>
      {BARS.map((p, i) => (
        <Bone key={i} w="100%" h={`${p}%`} r={3} />
      ))}
    </Flex>
  </Card>
);

const Table = ({ n = 8 }: { n?: number }) => (
  <Card size="small" styles={{ body: { padding: 16 } }}>
    <Flex vertical gap={20}>
      <Flex gap={16} justify="space-between" style={{ paddingBlockEnd: 12, borderBlockEnd: "1px solid #EFECEC" }}>
        <Bone w="22%" h={10} />
        <Bone w="12%" h={10} />
        <Bone w="12%" h={10} />
        <Bone w="14%" h={10} />
      </Flex>
      <Rows n={n} />
    </Flex>
  </Card>
);

const Lines = ({ n = 7 }: { n?: number }) => (
  <Flex vertical gap={16}>
    {Array.from({ length: n }, (_, i) => (
      <Flex key={i} justify="space-between" gap={16}>
        <Bone w={`${32 + ((i * 7) % 20)}%`} />
        <Bone w="16%" />
      </Flex>
    ))}
  </Flex>
);

const Field = () => (
  <Flex vertical gap={8}>
    <Bone w="22%" h={10} />
    <Bone h={32} r={6} />
  </Flex>
);

const SHAPES = {
  /** Where a table is coming: its header and rows. */
  table: () => <Table />,
  /** Plain rows inside a card that's already there. */
  rows: () => <Rows n={4} cols={[44, 20, 16]} />,
  /** Figures, then charts, then a table (Accounts, Analytics, Reports). */
  report: () => (
    <Flex vertical gap={16}>
      <Row gutter={[12, 12]}>
        {[0, 1, 2, 3].map((i) => (
          <Col key={i} xs={12} md={6}>
            <Stat />
          </Col>
        ))}
      </Row>
      <Row gutter={[12, 12]}>
        <Col xs={24} xl={12}>
          <Chart />
        </Col>
        <Col xs={24} xl={12}>
          <Chart />
        </Col>
      </Row>
      <Table n={5} />
    </Flex>
  ),
  /** A statement: labelled lines with amounts (profit and loss, balance sheet). */
  statement: () => (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={12}>
        <Card size="small" title={<Bone w={140} h={14} />}>
          <Lines n={9} />
        </Card>
      </Col>
      <Col xs={24} lg={12}>
        <Card size="small" title={<Bone w={140} h={14} />}>
          <Lines n={9} />
        </Card>
      </Col>
    </Row>
  ),
  /** One record: what it is, then its parts (an order, a return, a customer). */
  detail: () => (
    <Flex vertical gap={16}>
      <Flex gap={12} align="center">
        <Bone w={220} h={24} />
        <Bone w={84} h={22} r={11} />
      </Flex>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16}>
          <Flex vertical gap={16}>
            <Card size="small" title={<Bone w={120} h={14} />}>
              <Rows n={3} cols={[50, 14, 18]} />
            </Card>
            <Card size="small" title={<Bone w={120} h={14} />}>
              <Lines n={4} />
            </Card>
          </Flex>
        </Col>
        <Col xs={24} lg={8}>
          <Card size="small" title={<Bone w={100} h={14} />}>
            <Flex vertical gap={14}>
              {[70, 55, 80, 45, 60].map((w, i) => (
                <Bone key={i} w={`${w}%`} />
              ))}
            </Flex>
          </Card>
        </Col>
      </Row>
    </Flex>
  ),
  /** An editor or settings: labelled fields. */
  form: () => (
    <Card size="small" styles={{ body: { padding: 20 } }}>
      <Flex vertical gap={22} style={{ maxInlineSize: 720 }}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Field key={i} />
        ))}
      </Flex>
    </Card>
  ),
  /** The dashboard: six figures, the sales chart and what needs attention. */
  dashboard: () => (
    <Flex vertical gap={16}>
      <Row gutter={[16, 16]}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Col key={i} xs={24} sm={12} xl={8}>
            <Stat />
          </Col>
        ))}
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Chart h={260} />
        </Col>
        <Col xs={24} xl={8}>
          <Card size="small" title={<Bone w={140} h={14} />}>
            <Rows n={5} cols={[60, 12]} />
          </Card>
        </Col>
      </Row>
    </Flex>
  ),
  /** Pictures (the image library). */
  grid: () => (
    <div className="picker">
      {Array.from({ length: 12 }, (_, i) => (
        <Bone key={i} w="100%" h={124} r={8} />
      ))}
    </div>
  ),
  /** A page whose code is still arriving: a heading, then a table. */
  page: () => (
    <Flex vertical gap={20}>
      <Flex vertical gap={8}>
        <Bone w={200} h={26} />
        <Bone w={360} h={12} />
      </Flex>
      <Table />
    </Flex>
  ),
};

export function Loading({ shape = "table" }: { shape?: keyof typeof SHAPES }) {
  return (
    <div className="loading">
      <output className="sr-only">{t("Loading…")}</output>
      <div aria-hidden>{SHAPES[shape]()}</div>
    </div>
  );
}

/** First loads and new periods only: data already on screen refreshing quietly doesn't count. */
export function TopBar() {
  const loading = useIsFetching({ predicate: (q) => q.state.status === "pending" }) > 0;
  return <div className={loading ? "loadbar on" : "loadbar"} aria-hidden />;
}

/** The first load: the admin's frame (menu, header) in grey around a page, so nothing moves when it arrives. */
export function AppLoading() {
  const screens = Grid.useBreakpoint();
  return (
    <Layout style={{ minHeight: "100dvh" }}>
      <TopBar />
      <Layout.Sider
        width={248}
        breakpoint="lg"
        collapsedWidth={0}
        trigger={null}
        theme="dark"
        className="sider"
        style={{ position: "sticky", top: 0, height: "100dvh" }}
      >
        <Flex vertical gap={10} style={{ padding: "22px 24px" }} aria-hidden>
          <Bone w={120} h={20} />
          <Bone w={60} h={10} />
          <Flex vertical gap={22} style={{ marginBlockStart: 28 }}>
            {[70, 55, 62, 48, 66, 52, 58, 44, 60, 50].map((w, i) => (
              <Bone key={i} w={`${w}%`} />
            ))}
          </Flex>
        </Flex>
      </Layout.Sider>
      <Layout>
        <Layout.Header className="topbar">
          <Flex align="center" justify="space-between" gap={16} style={{ blockSize: "100%" }} aria-hidden>
            <Bone w={screens.md ? 420 : 180} h={32} r={8} />
            <Flex gap={12} align="center">
              <Bone w={90} h={32} r={8} />
              <Bone w={32} h={32} r={16} />
            </Flex>
          </Flex>
        </Layout.Header>
        <Layout.Content style={{ padding: screens.md ? "28px 32px" : "20px 16px" }}>
          <div style={{ maxWidth: 1440, marginInline: "auto" }}>
            <Loading shape="page" />
          </div>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
