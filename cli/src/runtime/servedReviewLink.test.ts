import { afterEach, describe, expect, it } from "vitest";

import { markReviewLinksServed, resetReviewLinksServedForTests } from "./reviewSurface";
import { humanTaskCommand, reviewPageFieldsForViewer, servedPublicBaseUrl, servedReviewLink } from "./servedReviewLink";

describe("the one Human Task link rule", () => {
  afterEach(() => {
    resetReviewLinksServedForTests();
    delete process.env.PUBLIC_BASE_URL;
  });

  it("prints /human-task <id> unless links are served and PUBLIC_BASE_URL is an accepted https hostname", () => {
    expect(humanTaskCommand("ht-1")).toBe("/human-task ht-1");
    expect(servedReviewLink("ht-1", (base) => `${base}/human-tasks/ht-1`)).toBe("/human-task ht-1");
    markReviewLinksServed();
    expect(servedReviewLink("ht-1", (base) => `${base}/human-tasks/ht-1`)).toBe("/human-task ht-1");
    expect(servedPublicBaseUrl({ PUBLIC_BASE_URL: "https://abc.ngrok-free.dev" })).toBeUndefined();
    expect(servedPublicBaseUrl({ PUBLIC_BASE_URL: "http://localhost:8788" })).toBeUndefined();
    expect(servedPublicBaseUrl({ PUBLIC_BASE_URL: "https://sign.harbourlegal.example" })).toBe("https://sign.harbourlegal.example");
    expect(servedReviewLink("ht-1", (base) => `${base}/human-tasks/ht-1?token=abc`, { PUBLIC_BASE_URL: "https://sign.harbourlegal.example" })).toBe(
      "https://sign.harbourlegal.example/human-tasks/ht-1?token=abc"
    );
  });

  it("shows no client details on a linked page before sign-in", () => {
    const page = { heading: "Sign off", body: "A draft is waiting.", clientName: "Kowhai Books", clientDetails: "Matter 14, a lease." };
    expect(reviewPageFieldsForViewer(false, page)).toEqual({ heading: "Sign off", body: "A draft is waiting.", clientName: undefined, clientDetails: undefined });
    expect(reviewPageFieldsForViewer(true, page)).toEqual(page);
  });
});
