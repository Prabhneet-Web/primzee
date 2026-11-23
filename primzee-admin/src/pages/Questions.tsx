import { CheckOutlined, StopOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Card, Empty, Flex, Form, Input, Pagination, Result, Tabs, Tag, Typography } from "antd";
import { useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { when } from "../format";
import { SHOP } from "./Products";
import { t } from "../i18n";
import { Loading } from "../loading";

type Question = Schemas["QuestionRow"];
type Status = "published" | "rejected";
const TABS = [
  { key: "pending", label: t("To answer") },
  { key: "published", label: t("Live") },
  { key: "rejected", label: t("Rejected") },
] as const;

/** Shoppers' questions from product pages. An answered, published question shows there and is emailed back. */
export function Questions() {
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") ?? "pending") as (typeof TABS)[number]["key"];
  const page = Number(params.get("page") ?? 1);
  const questions = useQuery({
    queryKey: ["questions", status, page],
    queryFn: () => unwrap(client.GET("/api/v1/admin/questions", { params: { query: { status, page } } })),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Questions")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Questions shoppers asked on product pages. Your answer appears on the page and is emailed to them.")}
      </Typography.Paragraph>
      <Tabs
        activeKey={status}
        onChange={(s) => setParams({ status: s })}
        items={TABS.map((tab) => ({ key: tab.key, label: tab.label }))}
      />
      {questions.error ? (
        <Result
          status="error"
          title={questions.error.message}
          extra={<Button onClick={() => questions.refetch()}>{t("Retry")}</Button>}
        />
      ) : !questions.data ? (
        <Loading shape="table" />
      ) : questions.data.count === 0 ? (
        <Empty
          description={status === "pending" ? t("Nothing to answer. New questions appear here.") : t("None yet.")}
        />
      ) : (
        <Flex vertical gap={12} style={{ maxWidth: 820 }}>
          {questions.data.results.map((q) => (
            <QuestionCard key={q.id} question={q} />
          ))}
          <Pagination
            current={page}
            pageSize={25}
            total={questions.data.count}
            hideOnSinglePage
            showSizeChanger={false}
            onChange={(p) => setParams({ status, page: String(p) })}
          />
        </Flex>
      )}
    </>
  );
}

function QuestionCard({ question: q }: { question: Question }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm<{ answer_text: string }>();
  const save = useMutation({
    mutationFn: (body: { question_status: Status; answer_text: string }) =>
      unwrap(client.PUT("/api/v1/admin/questions/{question_id}", { params: { path: { question_id: q.id } }, body })),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["questions"] });
      void message.success(
        r.question_status === "published"
          ? q.answered_at
            ? t("Answer updated on the product page.")
            : t("Published. It's on the product page, and the customer has been emailed the answer.")
          : t("Rejected."),
      );
    },
    onError: (error) => void message.error(error.message),
  });
  const arabic = q.language_code === "ar";

  return (
    <Card size="small">
      <Flex vertical gap={8}>
        <Typography.Text strong style={{ whiteSpace: "pre-wrap" }} lang={q.language_code}>
          {q.question_text}
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {q.customer} on{" "}
          <a href={`${SHOP}/${q.language_code}/p/${q.product_slug}`} target="_blank" rel="noopener">
            {q.product_name}
          </a>{" "}
          · {when(q.created_at)} {arabic && <Tag>{t("Asked in Arabic")}</Tag>}
        </Typography.Text>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ answer_text: q.answer_text }}
          onFinish={(v) => save.mutate({ question_status: "published", answer_text: v.answer_text })}
        >
          <Form.Item
            name="answer_text"
            label={arabic ? t("Answer (in Arabic: the customer asked in Arabic)") : t("Answer")}
            rules={[{ required: true, whitespace: true, message: t("Write an answer before publishing.") }]}
            style={{ marginBottom: 12 }}
          >
            <Input.TextArea
              autoSize={{ minRows: 2, maxRows: 8 }}
              maxLength={2000}
              showCount
              dir={arabic ? "rtl" : "auto"}
              lang={q.language_code}
            />
          </Form.Item>
          <Flex gap={8} wrap>
            <Button type="primary" htmlType="submit" icon={<CheckOutlined aria-hidden />} loading={save.isPending}>
              {q.question_status === "published" ? t("Update answer") : t("Publish answer")}
            </Button>
            {q.question_status !== "rejected" && (
              <Button
                danger
                icon={<StopOutlined aria-hidden />}
                loading={save.isPending}
                onClick={() => save.mutate({ question_status: "rejected", answer_text: q.answer_text })}
              >
                {q.question_status === "published" ? t("Take down") : t("Reject")}
              </Button>
            )}
          </Flex>
        </Form>
      </Flex>
    </Card>
  );
}
