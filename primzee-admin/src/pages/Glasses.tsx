import {
  CheckOutlined,
  ExperimentOutlined,
  FileImageOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
} from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Segmented,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import {
  DeleteButton,
  JOB_STATUS,
  LENS_USE,
  Phone,
  StatusTag,
  VISION,
  day,
  itemLabel,
  money,
  useUnsaved,
  when,
} from "../format";
import { lang, t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";

type Row = Schemas["LabJobRow"];
type Job = Schemas["LabJob"];
type Body = Schemas["PatchedLabJobRequest"];

const TABS = ["check", "question", "approved", "at_lab", "quality", "ready", "cancelled"] as const;
const SIDES = [
  ["right", t("OD · right")],
  ["left", t("OS · left")],
] as const;
const BASES = [
  { value: "in", label: t("In") },
  { value: "out", label: t("Out") },
  { value: "up", label: t("Up") },
  { value: "down", label: t("Down") },
];

/** "−2.50", "+1.25", "—": a power as the lab reads it, kept left-to-right in Arabic. */
const signed = (v: string | null | undefined) =>
  v == null || v === "" ? "—" : `⁦${Number(v) < 0 ? "−" : "+"}${Math.abs(Number(v)).toFixed(2)}⁩`;

// ------------------------------------------------------------------ the queue

/** Sales > Prescription glasses: every pair ordered, from the prescription check to the quality check. */
export function GlassesQueue() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const status = (params.get("status") ?? "check") as (typeof TABS)[number];
  const q = params.get("q") ?? "";
  const page = Number(params.get("page") ?? 1);
  const list = useQuery({
    queryKey: ["lab-jobs", status, q, page],
    queryFn: () => unwrap(client.GET("/api/v1/admin/lab-jobs", { params: { query: { status, q, page } } })),
    placeholderData: keepPreviousData,
  });
  const update = (next: Record<string, string | undefined>) => {
    const merged = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ ...next, page: next.page })) {
      if (v) merged.set(k, v);
      else merged.delete(k);
    }
    setParams(merged);
  };
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Glasses to make")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Every pair made with a customer's prescription. Check the prescription, send it to the lab, then check the pair when it comes back. The order can be packed once its glasses are ready.",
        )}
      </Typography.Paragraph>
      <fieldset className="status-filter">
        <legend className="sr-only">{t("Show glasses that are")}</legend>
        {TABS.map((key) => {
          const n = list.data?.counts[key] ?? null;
          return (
            <button key={key} type="button" aria-pressed={key === status} onClick={() => update({ status: key })}>
              {JOB_STATUS[key].label}
              {n !== null && <span className={`status-filter__n num${n ? "" : " is-zero"}`}>{n}</span>}
            </button>
          );
        })}
      </fieldset>
      <search>
        <Input.Search
          aria-label={t("Search prescription glasses")}
          placeholder={t("Order number or who they're for")}
          allowClear
          defaultValue={q}
          onSearch={(v) => update({ q: v.trim() || undefined })}
          style={{ width: 300, maxWidth: "100%", marginBottom: 12 }}
        />
      </search>
      {list.error ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : (
        <Table<Row>
          rowKey="id"
          loading={list.isFetching}
          dataSource={list.data?.results}
          scroll={{ x: "max-content" }}
          onRow={(r) => ({ onClick: () => navigate(`/glasses/${r.id}`), style: { cursor: "pointer" } })}
          pagination={{
            current: page,
            pageSize: 50,
            total: list.data?.count,
            hideOnSinglePage: true,
            showSizeChanger: false,
            onChange: (p) => update({ page: String(p) }),
          }}
          locale={{ emptyText: t("Nothing here right now.") }}
          columns={[
            {
              title: t("Order"),
              render: (_, r) => (
                <Flex vertical>
                  <Link to={`/glasses/${r.id}`} className="num" onClick={(e) => e.stopPropagation()}>
                    {r.order_number}
                  </Link>
                  <Typography.Text type="secondary">{when(r.placed_at)}</Typography.Text>
                </Flex>
              ),
            },
            { title: t("For"), render: (_, r) => r.wearer_name || "—" },
            {
              title: t("Frame"),
              render: (_, r) => (
                <Flex vertical>
                  <span>
                    {r.product_name} · {r.variant_name}
                  </span>
                  <Typography.Text type="secondary">
                    {itemLabel(r.item_label)}
                    {r.quantity > 1 ? ` · ×${r.quantity}` : ""}
                  </Typography.Text>
                </Flex>
              ),
            },
            {
              title: t("Lenses"),
              render: (_, r) => (
                <Flex vertical>
                  <span>
                    {r.package_name} · {r.lens_index}
                  </span>
                  <Typography.Text type="secondary">{LENS_USE[r.lens_use] ?? r.lens_use}</Typography.Text>
                </Flex>
              ),
            },
            {
              title: t("Lab"),
              render: (_, r) =>
                r.laboratory_name ? (
                  <Flex vertical>
                    <span>{r.laboratory_name}</span>
                    <Typography.Text type="secondary" className="num">
                      {r.lab_reference}
                    </Typography.Text>
                  </Flex>
                ) : (
                  "—"
                ),
            },
            {
              title: t("Due"),
              render: (_, r) => (
                <Flex vertical gap={4} align="start">
                  <span>{r.due_on ? t("Back from the lab {date}", { date: day(r.due_on) }) : "—"}</span>
                  {r.promised_by && (
                    <Typography.Text type="secondary">
                      {t("Promised to the customer {date}", { date: day(r.promised_by) })}
                    </Typography.Text>
                  )}
                  {r.remakes > 0 && <Tag>{t("Remade {n}×", { n: r.remakes })}</Tag>}
                </Flex>
              ),
            },
          ]}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------------ one pair

const FRAME_LABELS: Record<string, string> = {
  frame_lens_width: t("Lens width (A)"),
  frame_lens_height: t("Lens height (B)"),
  frame_bridge: t("Bridge (DBL)"),
  frame_temple: t("Temple length"),
  frame_total_width: t("Total width"),
  frame_weight: t("Weight"),
  frame_base_curve: t("Base curve"),
  rx_max_power: t("Strongest power it takes"),
  rx_progressive: t("Takes bifocal and progressive lenses"),
};

/** The frame's sizes in the order an optician reads them, then what lenses it takes. */
const sizesOf = (job: Job) =>
  Object.entries(FRAME_LABELS).flatMap(([code, label]) => (job.frame[code] ? [[label, job.frame[code]] as const] : []));

const MEASUREMENTS: [keyof Schemas["Measurements"], string, string][] = [
  ["right_height", t("Right height (mm)"), t("Fitting or segment height. Needed for bifocal and progressive lenses.")],
  ["left_height", t("Left height (mm)"), ""],
  ["near_pd", t("Near PD (mm)"), t("For reading and office lenses.")],
  ["vertex_distance", t("Vertex distance (mm)"), t("From the eye to the back of the lens.")],
  ["pantoscopic_tilt", t("Pantoscopic tilt (°)"), t("How far the frame front tilts down.")],
  ["wrap_angle", t("Frame wrap (°)"), t("How much the frame curves around the face.")],
];

const RX = [
  "right_sphere",
  "left_sphere",
  "right_cylinder",
  "left_cylinder",
  "right_axis",
  "left_axis",
  "right_add",
  "left_add",
  "right_prism",
  "left_prism",
  "right_base",
  "left_base",
  "pd",
  "right_pd",
  "left_pd",
] as const;
const EDITABLE = ["check", "question", "approved"];

/** The form's values as the API takes them: empty numbers are null, empty text (a BASE, a name) is "". */
function toBody(v: Body): Body {
  const out: Record<string, unknown> = {};
  for (const [k, value] of Object.entries(v)) {
    if (k === "measurements") {
      out[k] = Object.fromEntries(
        Object.entries((value ?? {}) as Record<string, unknown>).map(([m, n]) => [m, n === "" ? null : (n ?? null)]),
      );
    } else if (k.endsWith("_base") || k.endsWith("_name")) out[k] = value ?? "";
    else if (k === "issued_on" || k === "expires_on")
      out[k] = value ? dayjs(value as string).format("YYYY-MM-DD") : null;
    else out[k] = value === "" ? null : (value ?? null);
  }
  return out as Body;
}

/** One pair: the prescription as the lab will make it, the optician's measurements, and the next step. */
export function GlassesJob() {
  const { id } = useParams();
  const jobId = Number(id);
  const [form] = Form.useForm<Body>();
  const [dirty, setDirty] = useUnsaved();
  const [dialog, setDialog] = useState<"ask" | "send" | "inspect" | "file" | null>(null);
  const [eachEyeChoice, setEachEye] = useState<boolean | null>(null);
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const job = useQuery({
    queryKey: ["lab-job", jobId],
    queryFn: () => unwrap(client.GET("/api/v1/admin/lab-jobs/{job_id}", { params: { path: { job_id: jobId } } })),
  });
  const data = job.data;
  const eachEye = eachEyeChoice ?? (data?.pd == null && data?.right_pd != null);
  useEffect(() => {
    if (!data) return;
    form.setFieldsValue({
      ...data,
      issued_on: data.issued_on ? (dayjs(data.issued_on) as unknown as string) : null,
      expires_on: data.expires_on ? (dayjs(data.expires_on) as unknown as string) : null,
    });
  }, [data, form]);
  const done = (next: Job, words: string) => {
    queryClient.setQueryData(["lab-job", jobId], next);
    void queryClient.invalidateQueries({ queryKey: ["lab-jobs"] });
    void queryClient.invalidateQueries({ queryKey: ["badges"] });
    void message.success(words);
  };
  const save = useMutation({
    mutationFn: (body: Body) =>
      unwrap(client.PATCH("/api/v1/admin/lab-jobs/{job_id}", { params: { path: { job_id: jobId } }, body })),
    onSuccess: (next) => {
      setDirty(false);
      done(next, t("Saved."));
    },
    onError: (error) =>
      form.setFields(
        Object.entries(error.fields).map(([name, text]) => ({ name: name as keyof Body, errors: [text] })),
      ),
  });
  const step = useMutation({
    mutationFn: ({ action, body }: { action: string; body?: Schemas["LabJobActionInputRequest"]; words: string }) =>
      unwrap(
        client.POST("/api/v1/admin/lab-jobs/{job_id}/{action}", {
          params: { path: { job_id: jobId, action } },
          body: body ?? {},
        }),
      ),
    onSuccess: (next, { words }) => {
      setDialog(null);
      done(next, words);
    },
    onError: (error) => void message.error(error.message),
  });

  const crumbs = (
    <Breadcrumb
      className="no-print"
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/glasses">{t("Glasses to make")}</Link> }, { title: data?.order_number ?? "" }]}
    />
  );
  if (job.error)
    return (
      <>
        {crumbs}
        <ErrorState error={job.error} retry={() => job.refetch()} />
      </>
    );
  if (!data)
    return (
      <>
        {crumbs}
        <Loading shape="detail" />
      </>
    );

  const editable = EDITABLE.includes(data.job_status) && data.order_status === "processing";
  const problems = Object.values(data.problems);
  const has = (a: string) => data.actions.includes(a as Job["actions"][number]);
  const frame = sizesOf(data);
  const cell = (name: (typeof RX)[number], kind: "power" | "axis" | "base", label: string) =>
    kind === "base" ? (
      <Form.Item name={name} noStyle>
        <Select
          allowClear
          options={BASES}
          aria-label={label}
          disabled={!editable}
          style={{ width: "100%", minWidth: 72 }}
        />
      </Form.Item>
    ) : (
      <Form.Item name={name} noStyle>
        <InputNumber
          stringMode
          aria-label={label}
          disabled={!editable}
          step={kind === "axis" ? 1 : 0.25}
          precision={kind === "axis" ? 0 : 2}
          min={kind === "axis" ? "0" : "-20"}
          max={kind === "axis" ? "180" : "20"}
          style={{ width: "100%", minWidth: 72 }}
          className="ltr"
        />
      </Form.Item>
    );

  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="flex-start" wrap gap={12} style={{ marginBottom: 16 }} className="no-print">
        <Flex vertical gap={6}>
          <Typography.Title level={1} style={{ fontSize: 26, margin: 0 }} className="num">
            {data.order_number}
          </Typography.Title>
          <Flex wrap gap={6} align="center">
            <StatusTag status={data.job_status} of={JOB_STATUS} />
            <Typography.Text type="secondary">
              {data.product_name} · {data.variant_name} · {itemLabel(data.item_label)}
            </Typography.Text>
          </Flex>
        </Flex>
        <Flex wrap gap={8}>
          {has("approve") && (
            <Button
              type="primary"
              icon={<CheckOutlined aria-hidden />}
              disabled={dirty || problems.length > 0}
              title={dirty ? t("Save your changes first.") : undefined}
              loading={step.isPending && step.variables?.action === "approve"}
              onClick={() => step.mutate({ action: "approve", words: t("Approved. Send it to the lab next.") })}
            >
              {t("Approve for the lab")}
            </Button>
          )}
          {has("send") && (
            <Button type="primary" icon={<SendOutlined aria-hidden />} onClick={() => setDialog("send")}>
              {t("Send to the lab")}
            </Button>
          )}
          {has("arrived") && (
            <Button
              type="primary"
              icon={<ExperimentOutlined aria-hidden />}
              loading={step.isPending}
              onClick={() => step.mutate({ action: "arrived", words: t("Back from the lab. Check the pair next.") })}
            >
              {t("Back from the lab")}
            </Button>
          )}
          {has("inspect") && (
            <Button
              type="primary"
              icon={<SafetyCertificateOutlined aria-hidden />}
              onClick={() => setDialog("inspect")}
            >
              {t("Quality check")}
            </Button>
          )}
          {has("ask") && (
            <Button icon={<QuestionCircleOutlined aria-hidden />} onClick={() => setDialog("ask")}>
              {t("Ask the customer")}
            </Button>
          )}
          <Button icon={<PrinterOutlined aria-hidden />} onClick={() => window.print()}>
            {t("Print work order")}
          </Button>
          <Link to={`/orders/${data.order_number}`}>
            <Button>{t("Open the order")}</Button>
          </Link>
        </Flex>
      </Flex>

      <div className="no-print">
        {data.job_status === "question" && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            title={t("Waiting for the customer")}
            description={t("You asked: {question}", { question: data.question })}
          />
        )}
        {problems.length > 0 && (
          <Alert
            type="warning"
            showIcon
            role="alert"
            style={{ marginBottom: 16 }}
            title={t("Before it can go to the lab")}
            description={
              <ul className="plain-list">
                {[...new Set(problems)].map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            }
          />
        )}
        {data.remakes > 0 && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            title={t("Remade {n}×", { n: data.remakes })}
            description={data.remake_reason}
          />
        )}
        {!editable && data.job_status !== "cancelled" && (
          <Typography.Paragraph type="secondary">
            {t("The prescription can't be changed once the lenses are being made. Ask the lab first.")}
          </Typography.Paragraph>
        )}

        <Form<Body>
          form={form}
          layout="vertical"
          onValuesChange={() => setDirty(true)}
          onFinish={(v) => save.mutate(toBody(eachEye ? { ...v, pd: null } : { ...v, right_pd: null, left_pd: null }))}
        >
          <Row gutter={[16, 16]}>
            <Col xs={24} xl={15}>
              <Flex vertical gap={16}>
                <Card
                  title={t("Prescription")}
                  extra={
                    data.has_file && (
                      <Button icon={<FileImageOutlined aria-hidden />} onClick={() => setDialog("file")}>
                        {t("See what they sent")}
                      </Button>
                    )
                  }
                >
                  {/* tabIndex: on a phone the grid scrolls sideways, and keyboards must reach that too */}
                  <section style={{ overflowX: "auto" }} tabIndex={0} aria-label={t("Prescription")}>
                    <fieldset className="rx-grid" aria-label={t("Prescription")}>
                      <span />
                      <span>{t("SPH")}</span>
                      <span>{t("CYL")}</span>
                      <span>{t("AXIS")}</span>
                      <span>{t("ADD")}</span>
                      <span>{t("Prism")}</span>
                      <span>{t("Base")}</span>
                      {SIDES.map(([side, label]) => (
                        <div key={side} className="rx-grid__row">
                          <strong>{label}</strong>
                          {cell(`${side}_sphere`, "power", `${label} ${t("SPH")}`)}
                          {cell(`${side}_cylinder`, "power", `${label} ${t("CYL")}`)}
                          {cell(`${side}_axis`, "axis", `${label} ${t("AXIS")}`)}
                          {cell(`${side}_add`, "power", `${label} ${t("ADD")}`)}
                          {cell(`${side}_prism`, "power", `${label} ${t("Prism")}`)}
                          {cell(`${side}_base`, "base", `${label} ${t("Base")}`)}
                        </div>
                      ))}
                    </fieldset>
                  </section>
                  <Flex wrap gap={16} align="end" style={{ marginTop: 16 }}>
                    <Form.Item label={t("Pupillary distance (PD)")} style={{ margin: 0 }}>
                      <Segmented
                        disabled={!editable}
                        value={eachEye ? "each" : "one"}
                        onChange={(v) => {
                          setEachEye(v === "each");
                          setDirty(true);
                        }}
                        options={[
                          { value: "one", label: t("One number") },
                          { value: "each", label: t("Each eye") },
                        ]}
                      />
                    </Form.Item>
                    {eachEye ? (
                      <>
                        <Form.Item name="right_pd" label={t("Right PD (mm)")} style={{ margin: 0 }}>
                          <InputNumber stringMode step={0.5} min="20" max="42.5" disabled={!editable} />
                        </Form.Item>
                        <Form.Item name="left_pd" label={t("Left PD (mm)")} style={{ margin: 0 }}>
                          <InputNumber stringMode step={0.5} min="20" max="42.5" disabled={!editable} />
                        </Form.Item>
                      </>
                    ) : (
                      <Form.Item name="pd" label={t("PD (mm)")} style={{ margin: 0 }}>
                        <InputNumber stringMode step={0.5} min="40" max="85" disabled={!editable} />
                      </Form.Item>
                    )}
                  </Flex>
                  <Row gutter={16} style={{ marginTop: 16 }}>
                    <Col xs={24} md={6}>
                      <Form.Item name="wearer_name" label={t("Who it's for")}>
                        <Input maxLength={60} disabled={!editable} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={6}>
                      <Form.Item name="prescriber_name" label={t("Prescribed by")}>
                        <Input maxLength={120} disabled={!editable} />
                      </Form.Item>
                    </Col>
                    <Col xs={12} md={6}>
                      <Form.Item name="issued_on" label={t("Eye test")}>
                        <DatePicker disabled={!editable} style={{ width: "100%" }} />
                      </Form.Item>
                    </Col>
                    <Col xs={12} md={6}>
                      <Form.Item name="expires_on" label={t("Valid until")}>
                        <DatePicker disabled={!editable} style={{ width: "100%" }} />
                      </Form.Item>
                    </Col>
                  </Row>
                  {Object.entries(data.problems).map(([field, text]) => (
                    <Typography.Text key={field} type="danger" style={{ display: "block" }}>
                      {text}
                    </Typography.Text>
                  ))}
                </Card>

                <Card title={t("Measurements")}>
                  <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
                    {t("Taken by the optician. Only what these lenses need: leave the rest empty.")}
                  </Typography.Paragraph>
                  <Row gutter={16}>
                    {MEASUREMENTS.map(([key, label, help]) => (
                      <Col xs={12} md={8} key={key}>
                        <Form.Item name={["measurements", key]} label={label} extra={help || undefined}>
                          <InputNumber stringMode step={0.5} min="0" max="80" disabled={!editable} />
                        </Form.Item>
                      </Col>
                    ))}
                  </Row>
                </Card>
                {editable && (
                  <Flex justify="end">
                    <Button type="primary" htmlType="submit" loading={save.isPending} disabled={!dirty}>
                      {t("Save changes")}
                    </Button>
                  </Flex>
                )}
              </Flex>
            </Col>

            <Col xs={24} xl={9}>
              <Flex vertical gap={16}>
                <Card title={t("Lenses")}>
                  <Descriptions
                    size="small"
                    column={1}
                    items={[
                      { label: t("For"), children: LENS_USE[data.lens_use] ?? data.lens_use },
                      { label: t("Lenses"), children: `${data.package_name} · ${VISION[data.vision_type] ?? ""}` },
                      { label: t("Index"), children: `${data.lens_index} ${data.material}`.trim() },
                      { label: t("Treatments"), children: data.extras.join(", ") || "—" },
                      { label: t("Made in"), children: <span className="num">{data.sphere_range}</span> },
                      { label: t("Price per pair"), children: money(data.lens_price) },
                    ]}
                  />
                </Card>
                <Card title={t("Frame")}>
                  <Descriptions
                    size="small"
                    column={1}
                    items={frame.map(([label, v]) => ({ label, children: <bdi dir="ltr">{v}</bdi> }))}
                  />
                </Card>
                <Card title={t("Customer")}>
                  <Flex vertical gap={4}>
                    <span>{data.customer_name || "—"}</span>
                    <Phone number={data.customer_phone} />
                  </Flex>
                </Card>
                <Card title={t("Lab")}>
                  <Descriptions
                    size="small"
                    column={1}
                    items={[
                      { label: t("Lab"), children: data.laboratory_name || "—" },
                      { label: t("Lab reference"), children: data.lab_reference || "—" },
                      { label: t("Back from the lab"), children: day(data.due_on) },
                      {
                        label: t("Checked by"),
                        children: data.checked_by ? `${data.checked_by} · ${when(data.checked_at)}` : "—",
                      },
                      {
                        label: t("Quality checked by"),
                        children: data.inspected_by ? `${data.inspected_by} · ${when(data.inspected_at)}` : "—",
                      },
                    ]}
                  />
                </Card>
              </Flex>
            </Col>
          </Row>
        </Form>
      </div>

      <WorkOrder job={data} />

      {dialog === "ask" && (
        <AskDialog
          busy={step.isPending}
          onClose={() => setDialog(null)}
          onAsk={(question) => step.mutate({ action: "ask", body: { question }, words: t("Sent to the customer.") })}
        />
      )}
      {dialog === "send" && (
        <SendDialog
          job={data}
          busy={step.isPending}
          onClose={() => setDialog(null)}
          onSend={(body) => step.mutate({ action: "send", body, words: t("At the lab.") })}
        />
      )}
      {dialog === "inspect" && (
        <InspectDialog
          busy={step.isPending}
          onClose={() => setDialog(null)}
          onDone={(body) =>
            step.mutate({
              action: "inspect",
              body,
              words: body.passed ? t("Passed. The order can be packed.") : t("Back to the lab to be remade."),
            })
          }
        />
      )}
      {dialog === "file" && <FileDialog jobId={jobId} onClose={() => setDialog(null)} />}
    </>
  );
}

function AskDialog({ busy, onClose, onAsk }: { busy: boolean; onClose: () => void; onAsk: (q: string) => void }) {
  const [question, setQuestion] = useState("");
  return (
    <Modal
      open
      title={t("Ask the customer")}
      okText={t("Send")}
      okButtonProps={{ disabled: !question.trim(), loading: busy }}
      onOk={() => onAsk(question.trim())}
      onCancel={onClose}
    >
      <Typography.Paragraph type="secondary">
        {t(
          "They get it by email and WhatsApp, with a link to their order. They answer by updating their prescription. Write it in their language.",
        )}
      </Typography.Paragraph>
      <Input.TextArea
        aria-label={t("Your question")}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        maxLength={500}
        showCount
        autoSize={{ minRows: 3 }}
        placeholder={t("e.g. Your prescription photo is cut off at the AXIS. Please send the whole page.")}
      />
    </Modal>
  );
}

function SendDialog({
  job,
  busy,
  onClose,
  onSend,
}: {
  job: Job;
  busy: boolean;
  onClose: () => void;
  onSend: (body: Schemas["LabJobActionInputRequest"]) => void;
}) {
  const setup = useQuery({ queryKey: ["lenses"], queryFn: () => unwrap(client.GET("/api/v1/admin/lenses")) });
  const labs = (setup.data?.laboratories ?? []).filter((l) => l.is_active);
  const [labId, setLabId] = useState<number | undefined>(job.laboratory_id ?? undefined);
  const [reference, setReference] = useState(job.lab_reference ?? "");
  const [due, setDue] = useState<dayjs.Dayjs | null>(null);
  return (
    <Modal
      open
      title={t("Send to the lab")}
      okText={t("Send")}
      okButtonProps={{ disabled: !labId, loading: busy }}
      onOk={() => onSend({ laboratory_id: labId, lab_reference: reference.trim(), due_on: due?.format("YYYY-MM-DD") })}
      onCancel={onClose}
    >
      <Typography.Paragraph type="secondary">
        {t("Print the work order and send it with the frame. Write down the lab's own reference so you can follow up.")}
      </Typography.Paragraph>
      <Form layout="vertical">
        <Form.Item label={t("Lab")} required htmlFor="send-lab">
          <Select
            id="send-lab"
            value={labId}
            onChange={setLabId}
            loading={setup.isPending}
            options={labs.map((l) => ({ value: l.id, label: l.lab_name }))}
            notFoundContent={t("Add a lab under Products › Prescription lenses first.")}
          />
        </Form.Item>
        <Form.Item label={t("Lab reference")} htmlFor="send-lab-reference">
          <Input
            id="send-lab-reference"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            maxLength={60}
          />
        </Form.Item>
        <Form.Item label={t("Back from the lab by")} htmlFor="send-lab-due">
          <DatePicker
            id="send-lab-due"
            value={due}
            onChange={setDue}
            disabledDate={(d) => d.isBefore(dayjs(), "day")}
            style={{ width: "100%" }}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function InspectDialog({
  busy,
  onClose,
  onDone,
}: {
  busy: boolean;
  onClose: () => void;
  onDone: (body: { passed: boolean; reason: string }) => void;
}) {
  const [passed, setPassed] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  return (
    <Modal
      open
      title={t("Quality check")}
      okText={passed === false ? t("Send back to be remade") : t("Passed")}
      okButtonProps={{
        disabled: passed === null || (!passed && !reason.trim()),
        loading: busy,
        danger: passed === false,
      }}
      onOk={() => onDone({ passed: Boolean(passed), reason: reason.trim() })}
      onCancel={onClose}
    >
      <Typography.Paragraph type="secondary">
        {t("Check both lenses against the work order: powers, AXIS, PD, treatments, and how they sit in the frame.")}
      </Typography.Paragraph>
      <Radio.Group
        value={passed}
        onChange={(e) => setPassed(e.target.value)}
        options={[
          { value: true, label: t("Everything matches") },
          { value: false, label: t("Something's wrong") },
        ]}
        style={{ display: "flex", flexDirection: "column", gap: 8 }}
      />
      {passed === false && (
        <Input.TextArea
          aria-label={t("What's wrong")}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={255}
          showCount
          autoSize={{ minRows: 2 }}
          placeholder={t("e.g. Right AXIS is 170, should be 180")}
          style={{ marginTop: 12 }}
        />
      )}
    </Modal>
  );
}

/** The photo or PDF the customer sent, fetched with the staff session (and logged by the API). */
function FileDialog({ jobId, onClose }: { jobId: number; onClose: () => void }) {
  const file = useQuery({
    queryKey: ["lab-job-file", jobId],
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await client.GET("/api/v1/admin/lab-jobs/{job_id}/file", {
        params: { path: { job_id: jobId } },
        parseAs: "blob",
      });
      if (error || !data) throw new Error(t("The file couldn't be opened. Try again."));
      return data as Blob;
    },
  });
  const url = useMemo(() => (file.data ? URL.createObjectURL(file.data) : ""), [file.data]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <Modal open title={t("What the customer sent")} footer={null} onCancel={onClose} width={860}>
      {file.error ? (
        <ErrorState error={file.error} retry={() => file.refetch()} />
      ) : !url ? (
        <Loading shape="rows" />
      ) : file.data?.type === "application/pdf" ? (
        <iframe src={url} title={t("Prescription")} style={{ width: "100%", height: "70vh", border: 0 }} />
      ) : (
        <img src={url} alt={t("Prescription")} style={{ width: "100%", height: "auto" }} />
      )}
    </Modal>
  );
}

/** What goes to the lab with the frame: printed from the job page. */
function WorkOrder({ job }: { job: Job }) {
  const m = job.measurements ?? {};
  const pd = job.pd ? Number(job.pd) : job.right_pd ? `${Number(job.right_pd)} / ${Number(job.left_pd)}` : "—";
  return (
    <section className="print-only work-order" dir={lang === "ar" ? "rtl" : "ltr"}>
      <h1>{t("PRIMZEE · Work order")}</h1>
      <p className="num">
        {job.order_number} · {when(job.placed_at)}
        {job.lab_reference ? ` · ${t("Lab reference")} ${job.lab_reference}` : ""}
      </p>
      <h2>{t("Lenses")}</h2>
      <p>
        {job.package_name} · {job.lens_index} {job.material} · {LENS_USE[job.lens_use] ?? job.lens_use}
        {job.extras.length ? ` · ${job.extras.join(", ")}` : ""}
      </p>
      <h2>{t("Prescription")}</h2>
      <table>
        <thead>
          <tr>
            <th>
              <span className="sr-only">{t("Eye")}</span>
            </th>
            <th>SPH</th>
            <th>CYL</th>
            <th>AXIS</th>
            <th>ADD</th>
            <th>{t("Prism")}</th>
            <th>{t("Base")}</th>
          </tr>
        </thead>
        <tbody>
          {SIDES.map(([side, label]) => (
            <tr key={side}>
              <th>{label}</th>
              <td>{signed(job[`${side}_sphere`])}</td>
              <td>{signed(job[`${side}_cylinder`])}</td>
              <td>{job[`${side}_axis`] ?? "—"}</td>
              <td>{signed(job[`${side}_add`])}</td>
              <td>{job[`${side}_prism`] ?? "—"}</td>
              <td>{BASES.find((b) => b.value === job[`${side}_base`])?.label ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {t("PD")}: {pd}
        {MEASUREMENTS.filter(([k]) => m[k]).map(([k, label]) => ` · ${label}: ${m[k]}`)}
      </p>
      <h2>{t("Frame")}</h2>
      <p>
        {job.product_name} · {job.variant_name} · {itemLabel(job.item_label)}
        {job.quantity > 1 ? ` · ×${job.quantity}` : ""}
      </p>
      <p>
        {sizesOf(job).map(([label, v], i) => (
          <span key={label}>
            {i > 0 && " · "}
            {label}: <bdi dir="ltr">{v}</bdi>
          </span>
        ))}
      </p>
      {job.remakes > 0 && (
        <p>
          <strong>{t("Remake")}:</strong> {job.remake_reason}
        </p>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ what the shop offers

type Package = Schemas["LensPackageAdmin"];
type Extra = Schemas["LensExtraAdmin"];
type Lab = Schemas["Laboratory"];
type Editing =
  | { kind: "package"; row: Partial<Package> }
  | { kind: "extra"; row: Partial<Extra> }
  | { kind: "lab"; row: Partial<Lab> };

const named = (en: string, ar?: string) => (lang === "ar" && ar) || en;
const onOff = (on: boolean) => (on ? <Tag color="success">{t("Offered")}</Tag> : <Tag>{t("Off")}</Tag>);

/** Products > Prescription lenses: the lenses shoppers can choose for a frame, the extras, and the labs. */
export function LensSetup() {
  const can = useCan();
  const edit = can("catalog.update");
  const [editing, setEditing] = useState<Editing | null>(null);
  const setup = useQuery({ queryKey: ["lenses"], queryFn: () => unwrap(client.GET("/api/v1/admin/lenses")) });
  if (setup.error) return <ErrorState page error={setup.error} retry={() => setup.refetch()} />;
  const s = setup.data;
  const add = (kind: Editing["kind"], label: string) =>
    edit && (
      <Button icon={<PlusOutlined aria-hidden />} onClick={() => setEditing({ kind, row: {} } as Editing)}>
        {label}
      </Button>
    );
  const editButton = (e: Editing, name: string) =>
    edit && (
      <Button onClick={() => setEditing(e)} aria-label={t("Edit {name}", { name })}>
        {t("Edit")}
      </Button>
    );
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Prescription lenses")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "The lenses shoppers can choose for a glasses frame, the treatments they can add, and the labs that make them. Shoppers see them on frames marked “Takes prescription lenses”.",
        )}
      </Typography.Paragraph>
      {!s ? (
        <Loading shape="rows" />
      ) : (
        <Flex vertical gap={16}>
          {!s.packages.some((p) => p.is_active) && (
            <Alert
              type="info"
              showIcon
              title={t("No lenses on offer yet")}
              description={t("Until you add some, glasses sell as frames only.")}
            />
          )}
          <Card title={t("Lenses")} extra={add("package", t("Add lenses"))}>
            <Table<Package>
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={s.packages}
              scroll={{ x: "max-content" }}
              locale={{ emptyText: t("No lenses yet.") }}
              columns={[
                { title: t("Name"), render: (_, p) => named(p.package_name, p.package_name_ar) },
                { title: t("Type"), render: (_, p) => VISION[p.vision_type ?? "single"] },
                { title: t("Index"), render: (_, p) => `${p.lens_index} ${p.material ?? ""}`.trim() },
                { title: t("Price per pair"), className: "num", render: (_, p) => money(p.price_amount) },
                {
                  title: t("Made in"),
                  render: (_, p) => (
                    <span dir="ltr">
                      {signed(p.sphere_min)} … {signed(p.sphere_max)} · CYL ≤ {p.cylinder_max}
                    </span>
                  ),
                },
                { title: t("Days to make"), dataIndex: "days_to_make", className: "num" },
                { title: t("Ordered"), dataIndex: "ordered", className: "num" },
                { title: "", render: (_, p) => onOff(p.is_active ?? true) },
                { title: "", render: (_, p) => editButton({ kind: "package", row: p }, p.package_name) },
              ]}
            />
          </Card>
          <Card title={t("Treatments")} extra={add("extra", t("Add a treatment"))}>
            <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
              {t("Coatings can be combined. A lens takes one tint at most (photochromic, polarised or a colour).")}
            </Typography.Paragraph>
            <Table<Extra>
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={s.extras}
              scroll={{ x: "max-content" }}
              locale={{ emptyText: t("No treatments yet.") }}
              columns={[
                { title: t("Name"), render: (_, e) => named(e.extra_name, e.extra_name_ar) },
                { title: t("Kind"), render: (_, e) => (e.extra_group === "tint" ? t("Tint") : t("Coating")) },
                {
                  title: t("Price"),
                  className: "num",
                  render: (_, e) => (Number(e.price_amount) ? money(e.price_amount) : t("Free")),
                },
                { title: "", render: (_, e) => onOff(e.is_active ?? true) },
                { title: "", render: (_, e) => editButton({ kind: "extra", row: e }, e.extra_name) },
              ]}
            />
          </Card>
          <Card title={t("Labs")} extra={add("lab", t("Add a lab"))}>
            <Table<Lab>
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={s.laboratories}
              scroll={{ x: "max-content" }}
              locale={{ emptyText: t("No labs yet.") }}
              columns={[
                { title: t("Name"), dataIndex: "lab_name" },
                { title: t("Contact"), render: (_, l) => l.contact_name || "—" },
                { title: t("Phone"), render: (_, l) => <Phone number={l.phone_number} /> },
                { title: t("Email"), render: (_, l) => l.email || "—" },
                {
                  title: "",
                  render: (_, l) => (l.is_active ? <Tag color="success">{t("In use")}</Tag> : <Tag>{t("Off")}</Tag>),
                },
                { title: "", render: (_, l) => editButton({ kind: "lab", row: l }, l.lab_name) },
              ]}
            />
          </Card>
        </Flex>
      )}
      {editing && s && <SetupDrawer editing={editing} setup={s} onClose={() => setEditing(null)} />}
    </>
  );
}

const MATERIALS = ["CR-39", "Trivex", "Mid-index resin", "Polycarbonate", "High-index resin"];

function SetupDrawer({
  editing,
  setup,
  onClose,
}: {
  editing: Editing;
  setup: Schemas["LensSetup"];
  onClose: () => void;
}) {
  const [form] = Form.useForm();
  const [, setDirty] = useUnsaved();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const { kind, row } = editing;
  const id = row.id;
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>): Promise<unknown> => {
      if (kind === "package")
        return id
          ? unwrap(
              client.PATCH("/api/v1/admin/lenses/packages/{package_id}", {
                params: { path: { package_id: id } },
                body,
              }),
            )
          : unwrap(client.POST("/api/v1/admin/lenses/packages", { body: body as Schemas["LensPackageAdminRequest"] }));
      if (kind === "extra")
        return id
          ? unwrap(client.PATCH("/api/v1/admin/lenses/extras/{extra_id}", { params: { path: { extra_id: id } }, body }))
          : unwrap(client.POST("/api/v1/admin/lenses/extras", { body: body as Schemas["LensExtraAdminRequest"] }));
      return id
        ? unwrap(client.PATCH("/api/v1/admin/lenses/laboratories/{lab_id}", { params: { path: { lab_id: id } }, body }))
        : unwrap(client.POST("/api/v1/admin/lenses/laboratories", { body: body as Schemas["LaboratoryRequest"] }));
    },
    onSuccess: () => {
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["lenses"] });
      void message.success(t("Saved."));
      onClose();
    },
    onError: (error) => form.setFields(Object.entries(error.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  const remove = async () => {
    await unwrap(
      kind === "package"
        ? client.DELETE("/api/v1/admin/lenses/packages/{package_id}", { params: { path: { package_id: id! } } })
        : client.DELETE("/api/v1/admin/lenses/extras/{extra_id}", { params: { path: { extra_id: id! } } }),
    );
    setDirty(false);
    void queryClient.invalidateQueries({ queryKey: ["lenses"] });
  };
  const title = {
    package: id ? t("Edit lenses") : t("Add lenses"),
    extra: id ? t("Edit treatment") : t("Add a treatment"),
    lab: id ? t("Edit lab") : t("Add a lab"),
  }[kind];
  const extraOptions = setup.extras.map((e) => ({
    value: e.id,
    label: `${named(e.extra_name, e.extra_name_ar)}${e.extra_group === "tint" ? ` (${t("tint")})` : ""}`,
  }));
  const ar = { dir: "rtl" as const, lang: "ar" };
  const power = (name: string, label: string, help?: string) => (
    <Col xs={12}>
      <Form.Item name={name} label={label} extra={help}>
        <InputNumber stringMode step={0.25} min="-20" max="20" style={{ width: "100%" }} className="ltr" />
      </Form.Item>
    </Col>
  );
  return (
    <Drawer
      open
      size="large"
      title={title}
      onClose={onClose}
      footer={
        <Flex justify="space-between" gap={8}>
          {id && kind !== "lab" ? (
            <DeleteButton
              name={
                (kind === "package" ? (row as Partial<Package>).package_name : (row as Partial<Extra>).extra_name) ?? ""
              }
              onDelete={remove}
              onDone={onClose}
            />
          ) : (
            <span />
          )}
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={
          kind === "package"
            ? { vision_type: "single", lens_index: "1.50", days_to_make: 5, is_active: true, ...row }
            : kind === "extra"
              ? { extra_group: "coating", price_amount: "0", is_active: true, ...row }
              : { is_active: true, ...row }
        }
        onValuesChange={() => setDirty(true)}
        onFinish={(v) => save.mutate(v)}
      >
        {kind === "lab" && (
          <>
            <Form.Item name="lab_name" label={t("Name")} rules={[{ required: true, message: t("Name it.") }]}>
              <Input maxLength={120} />
            </Form.Item>
            <Form.Item name="contact_name" label={t("Contact person")}>
              <Input maxLength={120} />
            </Form.Item>
            <Form.Item name="phone_number" label={t("Phone")}>
              <Input maxLength={20} type="tel" dir="ltr" />
            </Form.Item>
            <Form.Item name="email" label={t("Email")}>
              <Input maxLength={254} type="email" dir="ltr" />
            </Form.Item>
            <Form.Item
              name="note"
              label={t("Note")}
              extra={t("e.g. account number, opening hours, how they want work orders sent")}
            >
              <Input.TextArea maxLength={500} autoSize={{ minRows: 2 }} />
            </Form.Item>
            <Form.Item name="is_active" label={t("In use")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </>
        )}
        {kind === "extra" && (
          <>
            <Form.Item
              name="extra_name"
              label={t("Name (English)")}
              rules={[{ required: true, message: t("Name it.") }]}
            >
              <Input maxLength={80} placeholder={t("e.g. Blue light filter")} />
            </Form.Item>
            <Form.Item name="extra_name_ar" label={t("Name (Arabic)")}>
              <Input maxLength={80} {...ar} />
            </Form.Item>
            <Form.Item name="description" label={t("What it does (English)")}>
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="description_ar" label={t("What it does (Arabic)")}>
              <Input maxLength={200} {...ar} />
            </Form.Item>
            <Form.Item name="extra_group" label={t("Kind")}>
              <Radio.Group
                options={[
                  { value: "coating", label: t("Coating: can be combined") },
                  { value: "tint", label: t("Tint: one per lens (photochromic, polarised, a colour)") },
                ]}
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              />
            </Form.Item>
            <Form.Item name="price_amount" label={t("Price per pair (QAR)")} extra={t("0 when it's always included.")}>
              <InputNumber stringMode min="0" step={5} style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item name="is_active" label={t("Offered")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </>
        )}
        {kind === "package" && (
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="package_name"
                label={t("Name (English)")}
                rules={[{ required: true, message: t("Name it.") }]}
              >
                <Input maxLength={80} placeholder={t("e.g. Thin")} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="package_name_ar" label={t("Name (Arabic)")}>
                <Input maxLength={80} {...ar} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="description" label={t("One line for shoppers (English)")}>
                <Input maxLength={200} placeholder={t("e.g. Thinner and lighter for stronger prescriptions")} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="description_ar" label={t("One line for shoppers (Arabic)")}>
                <Input maxLength={200} {...ar} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="vision_type" label={t("Type")}>
                <Select options={Object.entries(VISION).map(([value, label]) => ({ value, label }))} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item
                name="lens_index"
                label={t("Index")}
                extra={t("1.50 standard · 1.60 thin · 1.67 extra thin · 1.74 ultra thin")}
              >
                <InputNumber stringMode step={0.01} min="1.40" max="1.90" precision={2} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="material" label={t("Material")}>
                <Select
                  allowClear
                  showSearch
                  options={MATERIALS.map((m) => ({ value: m, label: m }))}
                  aria-label={t("Material")}
                />
              </Form.Item>
            </Col>
            <Col xs={12}>
              <Form.Item
                name="price_amount"
                label={t("Price per pair (QAR)")}
                rules={[{ required: true, message: t("Price it.") }]}
              >
                <InputNumber stringMode min="0" step={10} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12}>
              <Form.Item name="cost_amount" label={t("The lab charges (QAR)")} extra={t("For your profit figures.")}>
                <InputNumber stringMode min="0" step={10} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Typography.Title level={3} style={{ fontSize: 15 }}>
                {t("What the lab can make")}
              </Typography.Title>
            </Col>
            {power("sphere_min", t("Strongest minus (SPH)"), t("e.g. −6.00"))}
            {power("sphere_max", t("Strongest plus (SPH)"), t("e.g. +4.00"))}
            <Col xs={12}>
              <Form.Item name="cylinder_max" label={t("Strongest CYL")}>
                <InputNumber stringMode step={0.25} min="0" max="10" style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12}>
              <Form.Item name="prism_max" label={t("Strongest prism")} extra={t("0: made without prism.")}>
                <InputNumber stringMode step={0.25} min="0" max="10" style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12}>
              <Form.Item
                name="suggest_from"
                label={t("Suggest from this power up")}
                extra={t("Shoppers whose stronger eye reaches it see these lenses suggested. Empty: never suggested.")}
              >
                <InputNumber stringMode step={0.25} min="0" max="20" style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12}>
              <Form.Item name="days_to_make" label={t("Working days to make")} extra={t("Added to the delivery date.")}>
                <InputNumber min={0} max={60} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item name="laboratory" label={t("Usually made by")}>
                <Select
                  allowClear
                  options={setup.laboratories.map((l) => ({ value: l.id, label: l.lab_name }))}
                  aria-label={t("Usually made by")}
                />
              </Form.Item>
              <Form.Item name="included" label={t("Treatments included in the price")}>
                <Select mode="multiple" options={extraOptions} aria-label={t("Treatments included in the price")} />
              </Form.Item>
              <Form.Item name="extras" label={t("Treatments shoppers can add, for their price")}>
                <Select mode="multiple" options={extraOptions} aria-label={t("Treatments shoppers can add")} />
              </Form.Item>
              <Form.Item name="is_active" label={t("Offered to shoppers")} valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </Row>
        )}
      </Form>
    </Drawer>
  );
}
