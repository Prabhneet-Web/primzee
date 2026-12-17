import { EyeInvisibleOutlined, PlusOutlined } from "@ant-design/icons";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Flex, Input, Segmented, Select, Table, Tag, Typography } from "antd";
import { Link, useNavigate, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { categoryName, DeleteButton, money } from "../format";
import { t } from "../i18n";
import { DownloadSheet, UploadSheet } from "./CatalogSheet";
import { ErrorState } from "../states";

type Row = Schemas["ProductRow"];

export const PRODUCT_STATUS: Record<string, [string, string]> = {
  draft: [t("Draft"), "default"],
  active: [t("Live"), "success"],
  archived: [t("Archived"), "default"],
};
export const SHOP = import.meta.env.VITE_SHOP_URL ?? "http://localhost:3000";
/** Built-in demo images are paths on the website; uploads are full addresses. */
export const imageSrc = (url?: string | null) => (url?.startsWith("/") ? `${SHOP}${url}` : (url ?? ""));

export function Products() {
  const can = useCan();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const query = {
    q: params.get("q") || undefined,
    category: params.get("category") || undefined,
    status: (params.get("status") || undefined) as "draft" | "active" | "archived" | undefined,
    page,
    page_size: 25,
  };
  const products = useQuery({
    queryKey: ["products", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/products", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  const setup = useQuery({
    queryKey: ["catalog-setup"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/catalog/setup")),
    staleTime: 5 * 60_000,
  });
  const categories = setup.data?.categories ?? [];
  const set = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };

  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Products")}
        </Typography.Title>
        <Flex gap={8} wrap>
          <DownloadSheet />
          {can("catalog.update") && <UploadSheet />}
          {can("catalog.update") && (
            <Button
              type="primary"
              icon={<PlusOutlined aria-hidden />}
              onClick={() => navigate(`/catalog/products/new${query.category ? `?category=${query.category}` : ""}`)}
            >
              {t("New product")}
            </Button>
          )}
        </Flex>
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Everything you sell. Open a product to change its photos, details and prices.")}
      </Typography.Paragraph>
      <search>
        <Flex wrap gap={8} style={{ marginBottom: 12 }}>
          <Segmented
            aria-label={t("Category")}
            value={query.category ?? ""}
            onChange={(category) => set({ category })}
            options={[
              { value: "", label: t("All") },
              ...categories.map((c) => ({ value: c.category_slug, label: categoryName(c) })),
            ]}
          />
          <Input.Search
            aria-label={t("Search products")}
            placeholder={t("Name or item code")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => set({ q: q.trim() || undefined })}
            style={{ width: 280, maxWidth: "100%" }}
          />
          <Select
            aria-label={t("Status")}
            value={params.get("status") ?? ""}
            onChange={(status: string) => set({ status })}
            style={{ width: 160 }}
            options={[
              { value: "", label: t("Any status") },
              ...Object.entries(PRODUCT_STATUS).map(([value, [label]]) => ({ value, label })),
            ]}
          />
        </Flex>
      </search>
      {products.error ? (
        <ErrorState error={products.error} retry={() => products.refetch()} />
      ) : (
        <Table<Row>
          rowKey="id"
          loading={products.isFetching}
          dataSource={products.data?.results}
          scroll={{ x: 980 }}
          onRow={(p) => ({ onClick: () => navigate(`/catalog/products/${p.id}`) })}
          pagination={{
            current: page,
            pageSize: 25,
            total: products.data?.count ?? 0,
            showSizeChanger: false,
            onChange: (p) => set({ page: String(p) }),
          }}
          columns={[
            {
              title: t("Product"),
              render: (_, p) => (
                <Flex gap={12} align="center">
                  {p.image_url ? (
                    <img
                      src={imageSrc(p.image_url)}
                      alt=""
                      style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 4 }}
                    />
                  ) : (
                    <span style={{ width: 44 }} />
                  )}
                  <Flex vertical>
                    <Link to={`/catalog/products/${p.id}`} onClick={(e) => e.stopPropagation()}>
                      {p.product_name}
                    </Link>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {p.brand_name}
                    </Typography.Text>
                  </Flex>
                </Flex>
              ),
            },
            {
              title: t("Category"),
              render: (_, p) => (
                <Flex wrap gap={6} align="center">
                  {p.category_name}
                  {!p.category_on && <Tag icon={<EyeInvisibleOutlined aria-hidden />}>{t("Off")}</Tag>}
                </Flex>
              ),
            },
            {
              title: t("Status"),
              render: (_, p) => {
                const [label, color] = PRODUCT_STATUS[p.product_status] ?? [p.product_status, "default"];
                return <Tag color={color}>{label}</Tag>;
              },
            },
            { title: t("Versions"), dataIndex: "shade_count", align: "right", className: "num" },
            { title: t("Items"), dataIndex: "sku_count", align: "right", className: "num" },
            {
              title: t("Price"),
              align: "right",
              className: "num",
              render: (_, p) =>
                p.price_min === p.price_max ? money(p.price_min) : `${money(p.price_min)} – ${money(p.price_max)}`,
            },
            { title: t("Boxes in stock"), dataIndex: "stock", align: "right", className: "num", render: (n) => n ?? 0 },
            ...(can("catalog.update")
              ? [
                  {
                    title: "",
                    onCell: () => ({ onClick: (e: React.MouseEvent) => e.stopPropagation() }), // the row opens the product
                    render: (_: unknown, p: Row) => (
                      <DeleteButton
                        iconOnly
                        name={p.product_name}
                        detail={t(
                          "Its versions, items and photos go too. This can't be undone. A product with orders, stock or purchase orders can't be deleted: archive it instead.",
                        )}
                        onDelete={() =>
                          unwrap(
                            client.DELETE("/api/v1/admin/products/{product_id}", {
                              params: { path: { product_id: p.id } },
                            }),
                          )
                        }
                        onDone={() => {
                          void queryClient.invalidateQueries({ queryKey: ["products"] });
                          void queryClient.invalidateQueries({ queryKey: ["categories"] });
                        }}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
    </>
  );
}
