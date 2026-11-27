import { CheckOutlined, EnvironmentOutlined, PhoneOutlined, PrinterOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  App,
  AutoComplete,
  Button,
  Card,
  DatePicker,
  Empty,
  Flex,
  Result,
  Segmented,
  Select,
  Table,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useState } from "react";
import { Link } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, money, StatusTag } from "../format";
import { t } from "../i18n";

type Row = Schemas["DeliveryRow"];
const NOBODY = "__nobody__";

/** Who takes an order out: type a name or pick one used before; saved when you leave the field. */
function DriverField({ row, drivers, disabled }: { row: Row; drivers: string[]; disabled: boolean }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [value, setValue] = useState(row.driver_name);
  const save = useMutation({
    mutationFn: (driver_name: string) =>
      unwrap(
        client.PUT("/api/v1/admin/deliveries/{order_number}/driver", {
          params: { path: { order_number: row.order_number } },
          body: { driver_name },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["deliveries"] }),
    onError: (e) => void message.error(e.message),
  });
  const commit = (name: string) => name.trim() !== row.driver_name && save.mutate(name.trim());
  return (
    <>
      <AutoComplete
        className="screen-only"
        aria-label={t("Driver for {order}", { order: row.order_number })}
        placeholder={t("Who takes it")}
        value={value}
        disabled={disabled}
        options={drivers.map((d) => ({ value: d }))}
        onChange={setValue}
        onSelect={(name: string) => commit(name)}
        onBlur={() => commit(value)}
        style={{ width: 160 }}
      />
      <span className="print-only">{row.driver_name || "—"}</span>
    </>
  );
}

/** Sales > Deliveries: one day's own-driver orders by time window, a driver for each, and a run sheet to print. */
export function Deliveries() {
  const can = useCan();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [on, setOn] = useState<Dayjs>(dayjs());
  const [driver, setDriver] = useState<string | undefined>();
  const board = useQuery({
    queryKey: ["deliveries", on.format("YYYY-MM-DD")],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/deliveries", { params: { query: { date: on.format("YYYY-MM-DD") } } })),
    placeholderData: keepPreviousData,
  });
  const deliver = useMutation({
    mutationFn: (order: string) =>
      unwrap(client.POST("/api/v1/admin/orders/{order_number}/deliver", { params: { path: { order_number: order } } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["deliveries"] });
      void message.success(t("Marked delivered."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (board.error)
    return (
      <Result
        status="error"
        title={board.error.message}
        extra={<Button onClick={() => board.refetch()}>{t("Retry")}</Button>}
      />
    );
  const b = board.data;
  const rows = (b?.rows ?? []).filter(
    (r) => !driver || (driver === NOBODY ? !r.driver_name : r.driver_name === driver),
  );
  const editable = can("orders.update");
  const windows = [...(b?.slots ?? []), { id: 0, name: t("No time window") }]
    .map((s) => ({ ...s, rows: rows.filter((r) => (r.slot_id ?? 0) === s.id) }))
    .filter((s) => s.rows.length);
  const cash = rows.reduce((n, r) => n + Number(r.collect ?? 0), 0);
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Typography.Title level={1} style={{ fontSize: 26, margin: 0 }}>
          {t("Deliveries")} · {day(on.format("YYYY-MM-DD"))}
          {driver && driver !== NOBODY ? ` · ${driver}` : ""}
        </Typography.Title>
        {rows.length > 0 && (
          <Button className="no-print" icon={<PrinterOutlined aria-hidden />} onClick={() => window.print()}>
            {t("Print run sheet")}
          </Button>
        )}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro no-print">
        {t(
          "Orders booked with PRIMZEE's own drivers for the day, by time window. Give each one a driver, print each driver's run sheet, and mark them delivered as they're handed over.",
        )}
      </Typography.Paragraph>
      <Flex wrap gap={8} align="center" className="no-print" style={{ marginBottom: 12 }}>
        <Segmented
          aria-label={t("Day")}
          value={on.isSame(dayjs(), "day") ? "today" : on.isSame(dayjs().add(1, "day"), "day") ? "tomorrow" : "other"}
          onChange={(v) => v !== "other" && setOn(v === "today" ? dayjs() : dayjs().add(1, "day"))}
          options={[
            { value: "today", label: t("Today") },
            { value: "tomorrow", label: t("Tomorrow") },
            { value: "other", label: t("Another day"), disabled: true },
          ]}
        />
        <DatePicker
          aria-label={t("Delivery day")}
          value={on}
          allowClear={false}
          format="D MMM YYYY"
          onChange={(d) => d && setOn(d)}
        />
        <Select
          aria-label={t("Driver")}
          placeholder={t("All drivers")}
          allowClear
          value={driver}
          onChange={setDriver}
          options={[
            { value: NOBODY, label: t("No driver yet") },
            ...(b?.drivers ?? []).map((d) => ({ value: d, label: d })),
          ]}
          style={{ width: 180 }}
        />
        {rows.length > 0 && (
          <Typography.Text>
            {rows.length === 1 ? t("1 delivery") : t("{n} deliveries", { n: rows.length })}
            {cash > 0 && ` · ${t("{amount} cash to collect", { amount: money(cash) })}`}
          </Typography.Text>
        )}
      </Flex>
      {!board.isPending && windows.length === 0 && (
        <Empty description={t("No deliveries booked for this day.")} style={{ marginTop: 32 }} />
      )}
      <Flex vertical gap={16}>
        {windows.map((w) => (
          <Card key={w.id} size="small" title={`${w.name} · ${w.rows.length}`}>
            <Table<Row>
              rowKey="order_number"
              size="small"
              pagination={false}
              dataSource={w.rows}
              scroll={{ x: 900 }}
              columns={[
                {
                  title: t("Order"),
                  render: (_, r) => (
                    <Flex vertical gap={2} align="start">
                      <Link to={`/orders/${r.order_number}`}>{r.order_number}</Link>
                      <StatusTag status={r.order_status} />
                    </Flex>
                  ),
                },
                {
                  title: t("To"),
                  render: (_, r) => (
                    <Flex vertical>
                      <span>{r.recipient}</span>
                      <a href={`tel:${r.phone_number}`} className="num">
                        <PhoneOutlined aria-hidden /> {r.phone_number}
                      </a>
                    </Flex>
                  ),
                },
                {
                  title: t("Address"),
                  render: (_, r) => (
                    <Flex vertical>
                      <span>{r.address}</span>
                      {r.map_url && (
                        <a href={r.map_url} target="_blank" rel="noreferrer" className="no-print">
                          <EnvironmentOutlined aria-hidden /> {t("Open the map")}
                        </a>
                      )}
                      {r.customer_note && (
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {r.customer_note}
                        </Typography.Text>
                      )}
                    </Flex>
                  ),
                },
                {
                  title: t("Collect"),
                  align: "end",
                  className: "num",
                  render: (_, r) => (r.collect ? money(r.collect) : t("Paid")),
                },
                { title: t("Boxes"), dataIndex: "boxes", align: "end", className: "num" },
                {
                  title: t("Driver"),
                  render: (_, r) => <DriverField row={r} drivers={b?.drivers ?? []} disabled={!editable} />,
                },
                {
                  title: "",
                  className: "no-print",
                  render: (_, r) =>
                    editable && r.order_status === "shipped" ? (
                      <Button
                        icon={<CheckOutlined aria-hidden />}
                        loading={deliver.isPending && deliver.variables === r.order_number}
                        onClick={() =>
                          modal.confirm({
                            title: t("Mark {order} delivered?", { order: r.order_number }),
                            content: r.collect
                              ? t("Only once the driver has collected {amount} in cash.", { amount: money(r.collect) })
                              : t("Once it's in the customer's hands."),
                            okText: t("Delivered"),
                            onOk: () => deliver.mutateAsync(r.order_number),
                          })
                        }
                      >
                        {t("Delivered")}
                      </Button>
                    ) : null,
                },
              ]}
            />
          </Card>
        ))}
      </Flex>
    </>
  );
}
