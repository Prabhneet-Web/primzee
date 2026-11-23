import { CopyOutlined, InboxOutlined, PictureOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Card, Col, Empty, Flex, Modal, Pagination, Result, Row, Typography, Upload } from "antd";
import { useState } from "react";
import { useSearchParams } from "react-router";

import { client, unwrap } from "../api";
import { day, DeleteButton } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

/** Uploads one image to the media library; the API checks it really is an image and renames it. */
export function uploadImage(file: File, alt = "") {
  const form = new FormData();
  form.append("file", file);
  form.append("alt_text", alt);
  return unwrap(
    client.POST("/api/v1/admin/media", { body: form as never, bodySerializer: (body) => body as unknown as FormData }),
  );
}

const listMedia = (page: number) =>
  unwrap(client.GET("/api/v1/admin/media", { params: { query: { page, page_size: 24 } } }));

/** Upload a new image, or choose one already in the library: either way the field gets its address, never typed. */
export function ImageUpload({
  onUploaded,
  label = t("Upload image"),
}: {
  onUploaded: (url: string) => void;
  label?: string;
}) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: (file: File) => uploadImage(file),
    onSuccess: (asset) => {
      void queryClient.invalidateQueries({ queryKey: ["media"] });
      onUploaded(asset.url);
      void message.success(t("Image uploaded."));
    },
    onError: (error) => void message.error(error.message),
  });
  const [picking, setPicking] = useState(false);
  return (
    <Flex gap={8} wrap>
      <Upload
        accept={ACCEPT}
        showUploadList={false}
        beforeUpload={(file) => {
          upload.mutate(file);
          return false; // we upload ourselves (cookies + the API's checks), not antd's XHR
        }}
      >
        <Button loading={upload.isPending}>{label}</Button>
      </Upload>
      <Button icon={<PictureOutlined aria-hidden />} onClick={() => setPicking(true)}>
        {t("Choose from library")}
      </Button>
      {picking && (
        <LibraryPicker
          onClose={() => setPicking(false)}
          onPick={(url) => {
            setPicking(false);
            onUploaded(url);
          }}
        />
      )}
    </Flex>
  );
}

/** The image library in a dialog: one click on a picture uses it. */
function LibraryPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const media = useQuery({ queryKey: ["media", page], queryFn: () => listMedia(page) });
  return (
    <Modal open title={t("Image library")} footer={null} width={880} onCancel={onClose}>
      {media.error ? (
        <Result
          status="error"
          title={media.error.message}
          extra={<Button onClick={() => media.refetch()}>{t("Retry")}</Button>}
        />
      ) : !media.data ? (
        <Loading shape="grid" />
      ) : media.data.count === 0 ? (
        <Empty description={t("No images yet. Use Upload to add the first one.")} />
      ) : (
        <>
          <Typography.Paragraph type="secondary">{t("Click a picture to use it.")}</Typography.Paragraph>
          <div className="picker">
            {media.data.results.map((asset) => {
              const name = asset.alt_text || asset.url.split("/").pop() || "";
              return (
                <button
                  key={asset.id}
                  type="button"
                  className="picker__item"
                  onClick={() => onPick(asset.url)}
                  aria-label={t("Use {name}", { name })}
                >
                  <img src={asset.url} alt="" loading="lazy" />
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
          {media.data.count > 24 && (
            <Pagination
              style={{ marginTop: 16 }}
              current={page}
              pageSize={24}
              total={media.data.count}
              showSizeChanger={false}
              onChange={setPage}
            />
          )}
        </>
      )}
    </Modal>
  );
}

export function Media() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const media = useQuery({ queryKey: ["media", page], queryFn: () => listMedia(page) });
  const upload = useMutation({
    mutationFn: (file: File) => uploadImage(file),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["media"] });
      void message.success(t("Image uploaded. Copy its address to use it on a page or in website text."));
    },
    onError: (error) => void message.error(error.message),
  });

  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Images")}
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        {t("Images for the website. JPEG, PNG, WebP or AVIF, up to 8 MB. Wide photos look best at 2000 px or more.")}
      </Typography.Paragraph>
      <Upload.Dragger
        accept={ACCEPT}
        multiple
        showUploadList={false}
        beforeUpload={(file) => {
          upload.mutate(file);
          return false;
        }}
        style={{ marginBottom: 16 }}
      >
        <p className="ant-upload-drag-icon">
          <InboxOutlined aria-hidden />
        </p>
        <p className="ant-upload-text">
          {upload.isPending ? t("Uploading…") : t("Click or drop images here to upload")}
        </p>
      </Upload.Dragger>
      {media.error ? (
        <Result
          status="error"
          title={media.error.message}
          extra={<Button onClick={() => media.refetch()}>{t("Retry")}</Button>}
        />
      ) : !media.data ? (
        <Loading shape="grid" />
      ) : media.data.count === 0 ? (
        <Empty description={t("No images yet. Upload the first one above.")} />
      ) : (
        <>
          <Row gutter={[12, 12]}>
            {media.data.results.map((asset) => (
              <Col key={asset.id} xs={12} sm={8} md={6} xl={4}>
                <Card
                  size="small"
                  cover={
                    <img
                      src={asset.url}
                      alt={asset.alt_text}
                      loading="lazy"
                      style={{ aspectRatio: "4 / 3", objectFit: "cover" }}
                    />
                  }
                >
                  <Flex vertical gap={4}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {day(asset.created_at)} · {Math.round(asset.size_bytes / 1024)} KB
                    </Typography.Text>
                    <Flex gap={6}>
                      <Button
                        size="small"
                        icon={<CopyOutlined aria-hidden />}
                        style={{ flex: 1 }}
                        onClick={() =>
                          navigator.clipboard
                            .writeText(asset.url)
                            .then(() => message.success(t("Image address copied.")))
                        }
                      >
                        {t("Copy address")}
                      </Button>
                      <DeleteButton
                        iconOnly
                        name={asset.alt_text || asset.url.split("/").pop() || t("this image")}
                        detail={t(
                          "It disappears from the image library. If a page or banner still shows it, you'll be told where.",
                        )}
                        onDelete={() =>
                          unwrap(
                            client.DELETE("/api/v1/admin/media/{asset_id}", {
                              params: { path: { asset_id: asset.id } },
                            }),
                          )
                        }
                        onDone={() => void queryClient.invalidateQueries({ queryKey: ["media"] })}
                      />
                    </Flex>
                  </Flex>
                </Card>
              </Col>
            ))}
          </Row>
          <Pagination
            style={{ marginTop: 16 }}
            current={page}
            pageSize={24}
            total={media.data.count}
            showSizeChanger={false}
            onChange={(p) => setParams({ page: String(p) })}
          />
        </>
      )}
    </>
  );
}
