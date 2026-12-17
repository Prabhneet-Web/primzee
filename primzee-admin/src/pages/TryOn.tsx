import {
  CheckCircleOutlined,
  CloudUploadOutlined,
  ExclamationCircleOutlined,
  MinusCircleOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Drawer,
  Flex,
  Radio,
  Segmented,
  Skeleton,
  Slider,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import { useState } from "react";

import { client, unwrap, type Schemas } from "../api";
import { when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";

type Shade = Schemas["TryOnShade"];
type Publication = Schemas["Publication"];

const DARK_IRIS = "#4A3122"; // previews sit on a brown eye: most shoppers' natural colour
const code = (texture: string) => texture.split("/").at(-2) ?? texture; // /contacts/primzee/prz-cl-07/v1.webp
// A lens shade takes a lens texture (/contacts/…); a lash style a straightened strip (/lashes/…); a frame colour a
// frame model built from its product photo (/frames/…/v1.glb, its picture beside it as v1.png).
const FOLDER = { lenses: "/contacts/", lashes: "/lashes/", glasses: "/frames/" } as const;
type Kind = keyof typeof FOLDER;
const kindOf = (s: Shade): Kind =>
  s.product_kind === "lashes" || s.product_kind === "glasses" ? s.product_kind : "lenses";
const KINDS: Kind[] = ["lenses", "lashes", "glasses"];
const picture = (texture: string) => texture.replace(/\.glb$/, ".png");

/** Reads the try-on itself (public files): which PRIMZEE version it serves, and the textures it ships. */
async function vtoFile<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status}`);
  return (await response.json()) as T;
}

/** Each shade's lens texture and each lash style's strip on the virtual try-on, then Publish: the try-on rebuilds
 *  with PRIMZEE's list. */
export function TryOn() {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [editing, setEditing] = useState<Shade | null>(null);
  const [kind, setKind] = useState<Kind>("lenses");
  const page = useQuery({ queryKey: ["tryon"], queryFn: () => unwrap(client.GET("/api/v1/admin/tryon")) });
  const vto = page.data ? `${page.data.vto_base_url}/c/${page.data.client_code}` : "";
  const latest = page.data?.publications.find((p) => p.publication_status === "succeeded");
  const live = useQuery({
    queryKey: ["tryon-live", vto],
    queryFn: () => vtoFile<{ contactsVersion?: number }>(`${vto}/catalog.json`).then((c) => c.contactsVersion ?? null),
    enabled: !!vto,
    retry: false,
    // While a publish is on its way, look again every 15 seconds.
    refetchInterval: (query) => (latest && query.state.data !== latest.catalog_version ? 15_000 : false),
  });
  const textures = useQuery({
    queryKey: ["tryon-textures", vto],
    queryFn: () => vtoFile<string[]>(`${vto}/textures.json`),
    enabled: !!vto,
    retry: false,
    staleTime: 10 * 60_000,
  });
  const publish = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/admin/tryon/publish")),
    onSuccess: (p) => {
      void queryClient.invalidateQueries({ queryKey: ["tryon"] });
      void queryClient.invalidateQueries({ queryKey: ["tryon-live"] });
      void message.success(
        t("Published version {catalog_version} with {item_count} items.", {
          catalog_version: p.catalog_version,
          item_count: p.item_count,
        }),
      );
    },
    onError: (error) => void message.error(error.message),
  });

  if (page.error) return <ErrorState error={page.error} retry={() => page.refetch()} />;
  if (!page.data) return <Loading shape="table" />;
  const data = page.data;
  const inUse = [...new Set(data.shades.flatMap((s) => (s.texture_url ? [s.texture_url] : [])))].sort();
  // The switch shows only once there are lash styles or frame colours.
  const kinds = KINDS.filter((k) => k === "lenses" || data.shades.some((s) => kindOf(s) === k));
  const shown = kinds.includes(kind) ? kind : "lenses";
  const rows = data.shades.filter((s) => kindOf(s) === shown);
  const words = {
    lenses: { item: t("Shade"), texture: t("Lens image") },
    lashes: { item: t("Lash style"), texture: t("Lash strip") },
    glasses: { item: t("Frame colour"), texture: t("Frame") },
  }[shown];

  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <div>
          <Typography.Title level={1} style={{ margin: 0 }}>
            {t("Try-on")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {kinds.length > 1
              ? t(
                  "Which lens image, lash strip or frame each product shows in the virtual try-on. Shoppers see changes after you publish.",
                )
              : t("Which lens image each shade shows in the virtual try-on. Shoppers see changes after you publish.")}
          </Typography.Text>
        </div>
        <Button
          type="primary"
          icon={<CloudUploadOutlined aria-hidden />}
          loading={publish.isPending}
          onClick={() => publish.mutate()}
        >
          {t("Publish to try-on")}
        </Button>
      </Flex>

      <Flex vertical gap={12}>
        <LiveStatus
          latest={latest}
          live={live.data}
          unreachable={live.isError}
          autoDeploy={data.auto_deploy}
          base={data.vto_base_url}
        />
        {data.unpublished_changes && latest && (
          <Alert
            type="warning"
            showIcon
            title={t("You have changes that aren't published. The try-on shows them after you publish.")}
          />
        )}
        {kinds.length > 1 && (
          <Segmented<Kind>
            aria-label={t("Products")}
            value={shown}
            onChange={setKind}
            options={kinds.map((k) => ({
              label: { lenses: t("Lenses"), lashes: t("Lashes"), glasses: t("Glasses") }[k],
              value: k,
            }))}
            style={{ alignSelf: "flex-start" }}
          />
        )}
        <Table
          scroll={{ x: "max-content" }}
          rowKey="variant_code"
          size="small"
          dataSource={rows}
          pagination={{ pageSize: 50, hideOnSinglePage: true }}
          locale={{ emptyText: t("No shades yet. Add them under Products.") }}
          columns={[
            {
              title: words.item,
              render: (_, s) => (
                <Flex gap={8} align="center">
                  {shown === "lenses" && (
                    <span
                      aria-hidden
                      style={{
                        width: 20,
                        height: 20,
                        flex: "none",
                        borderRadius: "50%",
                        background: s.color_hex || "#E6E2E3",
                        border: "1px solid #E6E2E3",
                      }}
                    />
                  )}
                  <Flex vertical>
                    <span>{s.variant_name}</span>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {s.product_name}
                      {!s.product_live && ` · ${t("product not live")}`}
                    </Typography.Text>
                  </Flex>
                </Flex>
              ),
            },
            {
              title: words.texture,
              render: (_, s) =>
                s.texture_url ? (
                  <Flex gap={8} align="center">
                    <TexturePreview base={data.vto_base_url} texture={s.texture_url} opacity={1} size={36} />
                    <Typography.Text type="secondary">{code(s.texture_url)}</Typography.Text>
                  </Flex>
                ) : (
                  <Typography.Text type="secondary">{t("None")}</Typography.Text>
                ),
            },
            ...(shown !== "lenses"
              ? []
              : [
                  {
                    title: t("Colour strength"),
                    align: "right" as const,
                    className: "num",
                    render: (_: unknown, s: Shade) => (s.opacity ? `${Math.round(Number(s.opacity) * 100)}%` : "—"),
                  },
                ]),
            {
              title: t("Try on button"),
              filters: [
                { text: t("On"), value: true },
                { text: t("Off"), value: false },
              ],
              onFilter: (value, s) => s.is_active === value,
              render: (_, s) =>
                s.is_active && s.texture_url ? (
                  <Tag color="success" icon={<CheckCircleOutlined aria-hidden />}>
                    {t("On")}
                  </Tag>
                ) : (
                  <Tag icon={<MinusCircleOutlined aria-hidden />}>{t("Off")}</Tag>
                ),
            },
            {
              title: "",
              align: "right",
              render: (_, s) => (
                <Button
                  size="small"
                  onClick={() => setEditing(s)}
                  aria-label={t("Edit try-on for {product_name} {variant_name}", {
                    product_name: s.product_name,
                    variant_name: s.variant_name,
                  })}
                >
                  {t("Edit")}
                </Button>
              ),
            },
          ]}
        />
        <Card
          size="small"
          title={
            <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
              {t("Publish history")}
            </Typography.Title>
          }
        >
          <Table
            scroll={{ x: "max-content" }}
            rowKey="catalog_version"
            size="small"
            pagination={false}
            dataSource={data.publications}
            locale={{ emptyText: t("Not published yet.") }}
            columns={[
              { title: t("Version"), dataIndex: "catalog_version", className: "num" },
              { title: t("Items"), dataIndex: "item_count", align: "right", className: "num" },
              {
                title: t("Result"),
                dataIndex: "publication_status",
                render: (status: string) =>
                  status === "succeeded" ? (
                    <Tag color="success" icon={<CheckCircleOutlined aria-hidden />}>
                      {t("Saved")}
                    </Tag>
                  ) : (
                    <Tag color="error" icon={<ExclamationCircleOutlined aria-hidden />}>
                      {t("Failed, publish again")}
                    </Tag>
                  ),
              },
              { title: t("By"), dataIndex: "published_by", render: (by: string | null) => by ?? "—" },
              { title: t("When"), dataIndex: "published_at", render: when },
            ]}
          />
        </Card>
      </Flex>

      {editing && (
        <TextureDrawer
          shade={editing}
          base={data.vto_base_url}
          textures={(textures.data ?? inUse).filter((x) => x.startsWith(FOLDER[kindOf(editing)]))}
          texturesMissing={textures.isError}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** Says whether the try-on serves the last published version yet (a deploy takes a minute or two). */
function LiveStatus({
  latest,
  live,
  unreachable,
  autoDeploy,
  base,
}: {
  latest: Publication | undefined;
  live: number | null | undefined;
  unreachable: boolean;
  autoDeploy: boolean;
  base: string;
}) {
  if (!latest)
    return <Alert type="info" showIcon title={t("Not published yet. Choose lens images below, then publish.")} />;
  if (unreachable)
    return (
      <Alert
        type="warning"
        showIcon
        title={t(
          "Couldn't reach the try-on at {base} to check which version it shows. Shoppers may not see Try on buttons.",
          { base },
        )}
      />
    );
  if (live === undefined) return <Skeleton.Input active size="small" style={{ width: 320 }} />;
  if (live === latest.catalog_version)
    return (
      <Alert
        type="success"
        showIcon
        title={t("Live: the try-on shows version {catalog_version} ({item_count} items).", {
          catalog_version: latest.catalog_version,
          item_count: latest.item_count,
        })}
      />
    );
  const now = live === null ? t("its own list") : t("version {n}", { n: live });
  if (!autoDeploy)
    return (
      <Alert
        type="warning"
        showIcon
        title={t("Version {catalog_version} is saved but can't be sent: the try-on still shows {now}.", {
          catalog_version: latest.catalog_version,
          now,
        })}
        description={
          <>
            {t("Ask your developer: sending needs the try-on deploy token (VTO_DEPLOY_TOKEN) on the server.")}{" "}
            {t("For a try-on running on this computer, rebuild it in the VTO folder with")}{" "}
            <Typography.Text code copyable>
              npm run build
            </Typography.Text>
          </>
        }
      />
    );
  return (
    <Alert
      type="info"
      showIcon
      icon={<SyncOutlined spin aria-hidden />}
      title={t("Version {catalog_version} is on its way to the try-on. It shows {now} until then.", {
        catalog_version: latest.catalog_version,
        now,
      })}
      description={t(
        t(
          "This usually takes a minute or two. If it hasn't changed after 10 minutes, ask your developer to check the try-on publishing.",
        ),
      )}
    />
  );
}

/** The texture over a brown eye, at the chosen opacity: roughly how it reads on most shoppers. A lash strip shows
 *  flat and wide (the try-on bends it along the lash line); a frame, its model's picture. */
function TexturePreview({
  base,
  texture,
  opacity,
  size,
}: {
  base: string;
  texture: string;
  opacity: number;
  size: number;
}) {
  if (texture.startsWith(FOLDER.lashes) || texture.startsWith(FOLDER.glasses))
    return (
      <img
        src={`${base}${picture(texture)}`}
        alt=""
        width={size * 2}
        height={texture.startsWith(FOLDER.glasses) ? size : size / 2} // a frame's picture is 2:1, a strip much wider
        loading="lazy"
        style={{ display: "block", objectFit: "contain", background: "#F3EEF0", borderRadius: 6 }}
      />
    );
  return (
    <span style={{ display: "inline-block", width: size, height: size, borderRadius: "50%", background: DARK_IRIS }}>
      <img
        src={`${base}${texture}`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        style={{ display: "block", opacity, borderRadius: "50%" }}
      />
    </span>
  );
}

function TextureDrawer({
  shade,
  base,
  textures,
  texturesMissing,
  onClose,
}: {
  shade: Shade;
  base: string;
  textures: string[];
  texturesMissing: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const kind = kindOf(shade);
  const lash = kind === "lashes";
  const frame = kind === "glasses";
  // A frame colour starts on the model built from its own photo (its folder is its code), when there is one.
  const own = frame
    ? textures.find((x) => code(x) === shade.variant_code.toLowerCase().replace(/[^a-z0-9]+/g, "-"))
    : "";
  const [texture, setTexture] = useState(shade.texture_url ?? own ?? "");
  const [opacity, setOpacity] = useState(Number(shade.opacity ?? 0.9));
  const [active, setActive] = useState(shade.texture_url ? shade.is_active : true);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/tryon/{variant_code}", {
          params: { path: { variant_code: shade.variant_code } },
          body: { texture_url: texture, opacity: opacity.toFixed(2), is_active: active },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tryon"] });
      void message.success(
        t("{product_name} {variant_name} saved. Publish to show it on the try-on.", {
          product_name: shade.product_name,
          variant_name: shade.variant_name,
        }),
      );
      onClose();
    },
  });
  return (
    <Drawer
      open
      size="large"
      title={t("Try-on: {product_name} {variant_name}", {
        product_name: shade.product_name,
        variant_name: shade.variant_name,
      })}
      onClose={onClose}
      footer={
        <Flex justify="flex-end">
          <Button type="primary" loading={save.isPending} disabled={!texture} onClick={() => save.mutate()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap={20}>
        {save.error && <Alert type="error" showIcon title={save.error.message} role="alert" />}
        {texturesMissing && (
          <Alert
            type="warning"
            showIcon
            title={
              lash
                ? t("Couldn't load the try-on's list of lash strips, so only the ones already in use are shown.")
                : frame
                  ? t("Couldn't load the try-on's list of frames, so only the ones already in use are shown.")
                  : t("Couldn't load the try-on's list of lens images, so only the ones already in use are shown.")
            }
          />
        )}
        <Flex gap={16} align="center">
          {texture ? (
            <TexturePreview base={base} texture={texture} opacity={opacity} size={120} />
          ) : (
            kind === "lenses" && (
              <span
                style={{ width: 120, height: 120, borderRadius: "50%", background: DARK_IRIS, display: "inline-block" }}
              />
            )
          )}
          <Typography.Text type="secondary">
            {lash
              ? t("The strip as it was photographed, straightened. The try-on bends it along the shopper's lash line.")
              : frame
                ? t(
                    "The frame as built from its product photo. The try-on fits it to the shopper's face at its real size.",
                  )
                : t("Preview on a brown eye. The try-on adds the shopper's own eye, light and lens edge.")}
          </Typography.Text>
        </Flex>

        <div>
          <Typography.Title level={2} style={{ fontSize: 14, marginBottom: 8 }} id="texture-label">
            {lash ? t("Lash strip") : frame ? t("Frame") : t("Lens image")}
          </Typography.Title>
          <Radio.Group
            aria-labelledby="texture-label"
            value={texture}
            onChange={(e) => setTexture(e.target.value as string)}
            optionType="button"
            style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
          >
            {textures.map((t) => (
              <Radio.Button key={t} value={t} style={{ height: "auto", padding: 6, borderRadius: 8 }}>
                <Flex vertical align="center" gap={4}>
                  <TexturePreview base={base} texture={t} opacity={1} size={56} />
                  <span style={{ fontSize: 12, lineHeight: 1.2 }}>{code(t)}</span>
                </Flex>
              </Radio.Button>
            ))}
          </Radio.Group>
          <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0, fontSize: 12 }}>
            {lash
              ? t("New lash strips are added by your developer and appear here once they're live.")
              : frame
                ? t("New frames are built by your developer from the product photo and appear here once they're live.")
                : t("New lens images are added by your developer and appear here once they're live.")}
          </Typography.Paragraph>
        </div>

        <div hidden={kind !== "lenses"}>
          <Flex justify="space-between">
            <Typography.Title level={2} style={{ fontSize: 14, margin: 0 }} id="opacity-label">
              {t("Colour strength")}
            </Typography.Title>
            <span className="num">{Math.round(opacity * 100)}%</span>
          </Flex>
          <Slider
            ariaLabelledByForHandle="opacity-label"
            ariaValueTextFormatterForHandle={(v) => `${Math.round((v ?? 0) * 100)}%`}
            min={0.3}
            max={1}
            step={0.05}
            value={opacity}
            onChange={setOpacity}
            tooltip={{ formatter: (v) => `${Math.round((v ?? 0) * 100)}%` }}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t("Lower lets more of the natural eye show through: natural shades sit around 80–90%.")}
          </Typography.Text>
        </div>

        <Flex gap={8} align="center">
          <Switch checked={active} onChange={setActive} id="tryon-active" />
          <label htmlFor="tryon-active">
            {lash
              ? t("Show a Try on button for this lash style")
              : frame
                ? t("Show a Try on button for this frame colour")
                : t("Show a Try on button for this shade")}
          </label>
        </Flex>
      </Flex>
    </Drawer>
  );
}
