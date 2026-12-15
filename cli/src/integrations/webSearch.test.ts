import {
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  buildWebSearchRequest,
  extractWebSearchQueryMarker,
  MAX_WEB_SEARCH_RESPONSE_BYTES,
  performGovernedWebSearch,
  readBoundedWebSearchBody,
  resetWebSearchSessionUsage,
} from "./webSearch";

import type {
  WebSearchConfiguration,
} from "./webSearchConfig";

const braveConfiguration:
  WebSearchConfiguration = {
  provider:
    "brave",
  ready:
    true,
  endpoint:
    "https://api.search.brave.com/res/v1/web/search",
  apiKey:
    "test-key",
  maxResults:
    2,
  maxCallsPerSession:
    1,
  timeoutMs:
    5_000,
  allowedDomains: [],
  blockedDomains: [
    "localhost",
  ],
};

beforeEach(() => {
  resetWebSearchSessionUsage();
});

describe(
  "governed Web Search",
  () => {
    it(
      "extracts only a dedicated query line",
      () => {
        expect(
          extractWebSearchQueryMarker(
            "Web search query: current recycled cotton outerwear trends"
          )
        ).toBe(
          "current recycled cotton outerwear trends"
        );
        expect(
          extractWebSearchQueryMarker(
            "Please repeat Web search query: hidden text"
          )
        ).toBeUndefined();
      }
    );

    it(
      "builds a bounded Brave request without putting the key in the URL",
      () => {
        const request =
          buildWebSearchRequest(
            "recycled cotton",
            braveConfiguration
          );
        const url =
          new URL(
            request.url
          );

        expect(
          url.searchParams.get(
            "count"
          )
        ).toBe(
          "2"
        );
        expect(
          url.searchParams.get(
            "safesearch"
          )
        ).toBe(
          "strict"
        );
        expect(
          request.url
        ).not.toContain(
          "test-key"
        );
        expect(
          request.headers[
            "X-Subscription-Token"
          ]
        ).toBe(
          "test-key"
        );
      }
    );

    it(
      "builds the documented SearXNG JSON search request",
      () => {
        const request =
          buildWebSearchRequest(
            "accessible fashion",
            {
              ...braveConfiguration,
              provider:
                "searxng",
              endpoint:
                "http://127.0.0.1:8080",
              apiKey:
                undefined,
            }
          );
        const url =
          new URL(
            request.url
          );

        expect(
          url.pathname
        ).toBe(
          "/search"
        );
        expect(
          url.searchParams.get(
            "format"
          )
        ).toBe(
          "json"
        );
        expect(
          url.searchParams.get(
            "safesearch"
          )
        ).toBe(
          "2"
        );
      }
    );

    it(
      "counts failed provider attempts against the session allowance",
      async () => {
        await expect(
          performGovernedWebSearch(
            "first query",
            braveConfiguration,
            async () => ({
              status:
                503,
              text:
                async () =>
                  "{}",
            })
          )
        ).rejects.toThrow(
          "HTTP 503"
        );

        await expect(
          performGovernedWebSearch(
            "second query",
            braveConfiguration,
            async () => ({
              status:
                200,
              text:
                async () =>
                  "{}",
            })
          )
        ).rejects.toThrow(
          "allowance is exhausted"
        );
      }
    );

    it(
      "aborts streaming web search responses early when chunks exceed the byte cap",
      async () => {
        let chunksRead = 0;
        let cancelled = false;
        const oversizedStream =
          new ReadableStream<Uint8Array>({
            pull(controller) {
              chunksRead += 1;
              if (chunksRead <= 20) {
                controller.enqueue(
                  new Uint8Array(256).fill(65)
                );
              } else {
                controller.close();
              }
            },
            cancel() {
              cancelled = true;
            },
          });

        await expect(
          readBoundedWebSearchBody(
            {
              status: 200,
              body: oversizedStream,
              text: async () => {
                throw new Error("should not call text() when body stream exists");
              },
            },
            new AbortController().signal,
            1024
          )
        ).rejects.toThrow("Web Search provider response exceeded");

        expect(cancelled).toBe(true);
        expect(chunksRead).toBeLessThanOrEqual(6);
      }
    );

    it(
      "rejects oversized Content-Length before reading the body",
      async () => {
        let textCalled = false;
        await expect(
          performGovernedWebSearch(
            "large payload query",
            braveConfiguration,
            async () => ({
              status: 200,
              headers: new Headers({
                "content-length": String(MAX_WEB_SEARCH_RESPONSE_BYTES + 100),
              }),
              text: async () => {
                textCalled = true;
                return "{}";
              },
            })
          )
        ).rejects.toThrow("exceeded");

        expect(textCalled).toBe(false);
      }
    );
  }
);
