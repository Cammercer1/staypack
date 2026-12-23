import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchDomainJson } from "./client";

const query = new URLSearchParams({ query: "907-2-10-greenslopes-street" });
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv("RAPIDAPI_REA_KEY", "test");
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); fetchMock.mockReset(); });

it.each([503, 429, 408])("retries a %i once without changing the selected property", async status => {
  fetchMock.mockResolvedValueOnce(new Response("", { status })).mockResolvedValueOnce(Response.json({ ok: true }));
  const result = fetchDomainJson("/estimates/details", query);
  await vi.advanceTimersByTimeAsync(500);
  expect(await result).toEqual({ ok: true });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[0][0]).toEqual(fetchMock.mock.calls[1][0]);
});

it.each([400, 401, 404, 429])("does not retry permanent errors or long backoff instructions (%i)", async status => {
  fetchMock.mockResolvedValueOnce(new Response("", { status, headers: { "Retry-After": "60" } }));
  await expect(fetchDomainJson("/estimates/details", query)).rejects.toThrow(/request failed/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("does not continue after cancellation during backoff", async () => {
  fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
  const controller = new AbortController();
  const result = fetchDomainJson("/estimates/details", query, controller.signal);
  await vi.advanceTimersByTimeAsync(100);
  controller.abort();
  await expect(result).rejects.toThrow(/timed out/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
