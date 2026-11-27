import { DownloadOutlined, UploadOutlined } from "@ant-design/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Flex, Modal, Table, Tag, Typography, Upload } from "antd";
import { useState } from "react";

import { client, unwrap, useCsv, type Schemas } from "../api";
import { parseCsv } from "../csv";
import { money } from "../format";
import { t } from "../i18n";

type Row = Schemas["SheetRowRequest"];
type Result = Schemas["SheetResult"];

const FIELD: Record<string, string> = {
  price: t("Price"),
  compare_at: t("Was-price"),
  barcode: t("Barcode"),
  status: t("Status"),
};
const COLUMNS = ["barcode", "price", "compare_at", "status"] as const;

/** Prices as money ("QAR 129.00"), everything else as typed; empty as a dash. */
const shown = (field: string, value: string | null) =>
  value === null || value === "" ? "—" : field === "price" || field === "compare_at" ? money(value) : value;

/** Download the catalogue as a spreadsheet: every item's barcode, prices and status. */
export function DownloadSheet() {
  const csv = useCsv();
  return (
    <Button
      icon={<DownloadOutlined aria-hidden />}
      onClick={() => void csv("/api/v1/admin/catalog/sheet", {}, "primzee-catalogue")}
    >
      {t("Download spreadsheet")}
    </Button>
  );
}

/**
 * Upload the edited spreadsheet: every change and problem is shown first; Apply saves them all together. Columns
 * left out of the file aren't touched, so a sheet with only sku_code and barcode sets barcodes and nothing else.
 */
export function UploadSheet() {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [fileError, setFileError] = useState("");
  const check = useMutation({
    mutationFn: (body: { rows: Row[]; apply: boolean }) =>
      unwrap(client.POST("/api/v1/admin/catalog/sheet/import", { body })),
    onSuccess: (r) => {
      if (!r.applied) return;
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void message.success(r.changed === 1 ? t("1 item updated.") : t("{n} items updated.", { n: r.changed }));
      close();
    },
  });
  const close = () => {
    setOpen(false);
    setRows(null);
    setFileError("");
    check.reset();
  };
  const read = async (file: File) => {
    const all = parseCsv(await file.text());
    const header = (all[0] ?? []).map((h) => h.replace(/^﻿/, "").trim().toLowerCase());
    const code = header.indexOf("sku_code");
    if (code < 0 || all.length < 2) {
      setFileError(t("That file has no sku_code column. Start from Download spreadsheet, then change it."));
      return;
    }
    setFileError("");
    const picked = all.slice(1).map((cells, i) => {
      const row: Row = { line: i + 2, sku_code: cells[code] ?? "" };
      for (const column of COLUMNS) {
        const at = header.indexOf(column);
        if (at >= 0) row[column] = cells[at] ?? "";
      }
      return row;
    });
    setRows(picked);
    check.mutate({ rows: picked, apply: false });
  };
  const result: Result | undefined = check.data;
  return (
    <>
      <Button icon={<UploadOutlined aria-hidden />} onClick={() => setOpen(true)}>
        {t("Upload spreadsheet")}
      </Button>
      <Modal
        open={open}
        width={880}
        title={t("Update items from a spreadsheet")}
        onCancel={close}
        okText={result?.changed === 1 ? t("Apply 1 change") : t("Apply {n} changes", { n: result?.changed ?? 0 })}
        okButtonProps={{
          disabled: !result || result.problems > 0 || result.changed === 0,
          loading: check.isPending && check.variables?.apply,
        }}
        onOk={() => rows && check.mutate({ rows, apply: true })}
      >
        <Typography.Paragraph type="secondary">
          {t(
            "Download the spreadsheet, change barcodes, prices, was-prices or status (active / inactive) in Excel, save it as CSV and upload it here. You'll see every change before anything is saved.",
          )}
        </Typography.Paragraph>
        <Upload.Dragger
          accept=".csv,text/csv"
          maxCount={1}
          showUploadList={false}
          beforeUpload={(file) => {
            void read(file);
            return false; // read here; nothing is uploaded as a file
          }}
        >
          <p>
            <UploadOutlined aria-hidden style={{ fontSize: 24 }} />
          </p>
          <p>{t("Drop the CSV file here, or click to choose it")}</p>
        </Upload.Dragger>
        {fileError && <Alert type="error" showIcon role="alert" title={fileError} style={{ marginTop: 12 }} />}
        {check.error && (
          <Alert type="error" showIcon role="alert" title={check.error.message} style={{ marginTop: 12 }} />
        )}
        {result && (
          <Flex vertical gap={8} style={{ marginTop: 16 }}>
            <Flex gap={8} wrap>
              <Tag color={result.changed ? "processing" : "default"}>
                {result.changed === 1 ? t("1 item changes") : t("{n} items change", { n: result.changed })}
              </Tag>
              {result.problems > 0 && (
                <Tag color="error">
                  {result.problems === 1
                    ? t("1 line needs fixing")
                    : t("{n} lines need fixing", { n: result.problems })}
                </Tag>
              )}
            </Flex>
            {result.problems > 0 && (
              <Alert
                type="warning"
                showIcon
                title={t(
                  "Fix the lines marked below in the file and upload it again. Nothing is saved until every line is right.",
                )}
              />
            )}
            <Table
              rowKey="line"
              size="small"
              pagination={{ pageSize: 50, hideOnSinglePage: true }}
              dataSource={result.rows}
              scroll={{ x: 600, y: 360 }}
              locale={{ emptyText: t("Nothing changes: the file matches the shop.") }}
              columns={[
                { title: t("Line"), dataIndex: "line", width: 64, className: "num" },
                { title: t("Item code"), dataIndex: "sku_code" },
                {
                  title: t("Change"),
                  render: (_, r) =>
                    r.problem ? (
                      <Typography.Text type="danger">{r.problem}</Typography.Text>
                    ) : (
                      <Flex vertical>
                        {r.changes.map((c) => (
                          <span key={c.field}>
                            {FIELD[c.field]}: {shown(c.field, c.before)} → <strong>{shown(c.field, c.after)}</strong>
                          </span>
                        ))}
                      </Flex>
                    ),
                },
              ]}
            />
          </Flex>
        )}
      </Modal>
    </>
  );
}
