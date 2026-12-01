/**
 * One rule for Human Task and review links (demo 2 Dec 2026, name-only fences).
 *
 * A URL is printed only when this process is serving review links and
 * PUBLIC_BASE_URL passes parsePublicBaseUrl (https:// plus a hostname, not a
 * decrypting tunnel). Otherwise the terminal command `/human-task <id>` is
 * printed, so a token is not sent to a page that nobody answers.
 *
 * Linked pages show no client details before the person has signed in. The
 * company page that used to serve these links is gone (THREAT_MODEL item 25);
 * this helper is the rule any later page must use.
 *
 * SIDE EFFECT: Reads the review-surface flag and PUBLIC_BASE_URL.
 */

import { parsePublicBaseUrl } from "../offterminal/publicBaseUrl";
import { areReviewLinksServed } from "./reviewSurface";

export function humanTaskCommand(id: string): string {
  return `/human-task ${id}`;
}

/** The public base URL if links may be printed, otherwise undefined. */
export function servedPublicBaseUrl(
  environment: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  if (!areReviewLinksServed()) return undefined;
  const parsed = parsePublicBaseUrl(environment.PUBLIC_BASE_URL);
  return parsed.ok ? parsed.baseUrl : undefined;
}

/** A full public URL, or the `/human-task` command when a link must not be printed. */
export function servedReviewLink(
  id: string,
  pathFromOrigin: (baseUrl: string) => string,
  environment: Readonly<Record<string, string | undefined>> = process.env
): string {
  const baseUrl = servedPublicBaseUrl(environment);
  return baseUrl ? pathFromOrigin(baseUrl) : humanTaskCommand(id);
}

/**
 * Fields a linked review or Human Task page may show. Client details are
 * omitted until the person has signed in.
 *
 * PURE: No side effects.
 */
export function reviewPageFieldsForViewer<T extends { readonly clientName?: string; readonly clientDetails?: string }>(
  signedIn: boolean,
  page: T
): T {
  if (signedIn) return page;
  return { ...page, clientName: undefined, clientDetails: undefined };
}
