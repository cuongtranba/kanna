import { expect, test } from "vite-plus/test"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { harnessLifecycle } from "#server/test-helpers/chatgpt-harness.ts"
import type { JsonObject } from "#shared/json.ts"

const harnesses = harnessLifecycle()

const delta = (text: string): JsonObject => ({ type: "response.output_text.delta", delta: text })

test("a usage limit after some output is a usage_limit error with the settings link and never a partial answer", async () => {
  const h = await harnesses.start({
    responses: {
      kind: "events",
      events: [
        delta("A half-finished answer"),
        { type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded", message: "limit reached" } } },
      ],
    },
  })
  await h.signIn()

  const asked = await h.ask()

  expect(asked.isError).toBe(true)
  expect(asked.body).toMatchObject({ status: "usage_limit", usage_settings: "https://chatgpt.com/#settings" })
  expect(JSON.stringify(asked.body)).not.toContain("half-finished")
  expect(asked.body.output_text).toBeUndefined()
})

test("a stream that closes without a terminal event is disconnected and returns no partial answer", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: [delta("cut off")] } })
  await h.signIn()

  const asked = await h.ask()

  expect(asked).toMatchObject({ isError: true, body: { status: "disconnected" } })
  expect(JSON.stringify(asked.body)).not.toContain("cut off")
})

test("an incomplete response reports why and returns no partial answer", async () => {
  const h = await harnesses.start({
    responses: {
      kind: "events",
      events: [delta("truncated"), { type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } }],
    },
  })
  await h.signIn()

  const asked = await h.ask()

  expect(asked).toMatchObject({ isError: true, body: { status: "incomplete" } })
  expect(JSON.stringify(asked.body)).toContain("max_output_tokens")
  expect(JSON.stringify(asked.body)).not.toContain("truncated")
})

test("an ineligible account is reported once with its request id and the call is never retried", async () => {
  const h = await harnesses.start({
    responses: {
      kind: "http",
      status: 403,
      body: { error: { code: "subscription_sharing_user_not_eligible", message: "not eligible" } },
      requestId: "req-403",
    },
  })
  await h.signIn()

  const asked = await h.ask()

  expect(asked).toMatchObject({ isError: true, body: { status: "not_eligible", http_status: 403, request_id: "req-403" } })
  expect(h.fake.requestsTo("/v1/responses")).toHaveLength(1)
})

test("a stream that never finishes ends as timed_out", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: [delta("still thinking")], hang: true } })
  await h.signIn()

  const asked = await h.newAdvisor({ askTimeoutMs: 100 }).ask({ prompt: "slow question", model: "gpt-test-1" })

  expect(asked.status).toBe("timed_out")
})

test("aborting the caller's signal cancels the call and closes the request to OpenAI", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: [delta("working")], hang: true } })
  await h.signIn()
  const controller = new AbortController()

  const pending = h.advisor.ask({ prompt: "long question", model: "gpt-test-1" }, controller.signal)
  await waitFor(() => h.fake.requestsTo("/v1/responses").length === 1, 5000, "the inference request")
  controller.abort()

  expect((await pending).status).toBe("cancelled")
  await waitFor(() => h.fake.abortedResponses() === 1, 5000, "the closed request")
})
