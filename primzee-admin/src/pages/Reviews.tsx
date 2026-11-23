import { CheckOutlined, StopOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Card, Empty, Flex, Pagination, Result, Tabs, Tag, Typography } from "antd";
import { useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { when } from "../format";
import { SHOP } from "./Products";
import { t } from "../i18n";
import { Loading } from "../loading";

type Review = Schemas["ReviewRow"];
const TABS = [
  { key: "pending", label: t("To check") },
  { key: "approved", label: t("Live") },
  { key: "rejected", label: t("Rejected") },
] as const;

/** Customers' reviews wait here until someone reads them; approved ones show on the product page. */
export function Reviews() {
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") ?? "pending") as (typeof TABS)[number]["key"];
  const page = Number(params.get("page") ?? 1);
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const reviews = useQuery({
    queryKey: ["reviews", status, page],
    queryFn: () => unwrap(client.GET("/api/v1/admin/reviews", { params: { query: { status, page } } })),
    placeholderData: keepPreviousData,
  });
  const moderate = useMutation({
    mutationFn: ({ id, review_status }: { id: number; review_status: "approved" | "rejected" }) =>
      unwrap(
        client.PUT("/api/v1/admin/reviews/{review_id}", {
          params: { path: { review_id: id } },
          body: { review_status },
        }),
      ),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["reviews"] });
      void message.success(
        r.review_status === "approved" ? t("Approved. It's on the product page now.") : t("Rejected."),
      );
    },
    onError: (error) => void message.error(error.message),
  });

  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Reviews")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Reviews customers wrote. Approve a review to show it on the product page.")}
      </Typography.Paragraph>
      <Tabs
        activeKey={status}
        onChange={(s) => setParams({ status: s })}
        items={TABS.map((tab) => ({ key: tab.key, label: tab.label }))}
      />
      {reviews.error ? (
        <Result
          status="error"
          title={reviews.error.message}
          extra={<Button onClick={() => reviews.refetch()}>{t("Retry")}</Button>}
        />
      ) : !reviews.data ? (
        <Loading shape="table" />
      ) : reviews.data.count === 0 ? (
        <Empty description={status === "pending" ? t("Nothing to check. New reviews appear here.") : t("None yet.")} />
      ) : (
        <Flex vertical gap={12} style={{ maxWidth: 820 }}>
          {reviews.data.results.map((r: Review) => (
            <Card key={r.id} size="small">
              <Flex justify="space-between" wrap gap={8}>
                <Flex vertical gap={4}>
                  <Flex gap={8} align="center" wrap>
                    <span
                      aria-label={t("{rating} out of 5 stars", { rating: r.rating })}
                      style={{ color: "#9A5B00", letterSpacing: 2 }}
                    >
                      {"★".repeat(r.rating)}
                      <span style={{ color: "#C9C6C8" }}>{"★".repeat(5 - r.rating)}</span>
                    </span>
                    <Typography.Text strong>{r.review_title || t("No title")}</Typography.Text>
                    {r.verified && <Tag color="success">{t("Verified purchase")}</Tag>}
                  </Flex>
                  <Typography.Paragraph style={{ marginBottom: 0, whiteSpace: "pre-wrap" }}>
                    {r.review_body || "—"}
                  </Typography.Paragraph>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {r.customer} on{" "}
                    <a href={`${SHOP}/en/p/${r.product_slug}`} target="_blank" rel="noopener">
                      {r.product_name}
                    </a>{" "}
                    · {when(r.created_at)}
                  </Typography.Text>
                </Flex>
                {status !== "approved" && (
                  <Flex gap={8} align="flex-start">
                    <Button
                      type="primary"
                      icon={<CheckOutlined aria-hidden />}
                      loading={moderate.isPending}
                      onClick={() => moderate.mutate({ id: r.id, review_status: "approved" })}
                    >
                      {t("Approve")}
                    </Button>
                    {status === "pending" && (
                      <Button
                        danger
                        icon={<StopOutlined aria-hidden />}
                        loading={moderate.isPending}
                        onClick={() => moderate.mutate({ id: r.id, review_status: "rejected" })}
                      >
                        {t("Reject")}
                      </Button>
                    )}
                  </Flex>
                )}
                {status === "approved" && (
                  <Button danger onClick={() => moderate.mutate({ id: r.id, review_status: "rejected" })}>
                    {t("Take down")}
                  </Button>
                )}
              </Flex>
            </Card>
          ))}
          <Pagination
            current={page}
            pageSize={25}
            total={reviews.data.count}
            hideOnSinglePage
            showSizeChanger={false}
            onChange={(p) => setParams({ status, page: String(p) })}
          />
        </Flex>
      )}
    </>
  );
}
