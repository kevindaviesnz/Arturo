import { servedReviewLink } from "../runtime/servedReviewLink";
const DEFAULT_PUBLIC_BASE_URL =
  "http://localhost:8788";

/**
 * Normalizes a public base URL by removing trailing slashes.
 *
 * @param value Raw public base URL.
 * @returns Normalized public base URL.
 *
 * PURE: No side effects.
 */
export function normalizePublicBaseUrl(
  value: string
): string {
  return value.replace(
    /\/+$/g,
    ""
  );
}

/**
 * Raw public base URL helper. Uses PUBLIC_BASE_URL when set, otherwise falls
 * back to http://localhost:8788. This is not a print path: never use it alone
 * to build a review or Human Task link (use servedReviewLink).
 *
 * @returns Public base URL.
 *
 * SIDE EFFECT: Reads process.env.
 */
export function getPublicBaseUrl():
  string {
  return normalizePublicBaseUrl(
    process.env.PUBLIC_BASE_URL ??
      DEFAULT_PUBLIC_BASE_URL
  );
}

/**
 * Builds an external review URL.
 *
 * @param jobId Review job id.
 * @param token Raw decision token.
 * @returns A URL only when review links are served and PUBLIC_BASE_URL is
 *   accepted; otherwise /human-task <id>.
 *
 * SIDE EFFECT: Reads the review-surface flag and PUBLIC_BASE_URL through servedReviewLink.
 */
export function buildReviewUrl(
  jobId: string,
  token: string
): string {
  return servedReviewLink(jobId, (baseUrl) => [
    baseUrl,
    "/review/",
    encodeURIComponent(jobId),
    "?token=",
    encodeURIComponent(token),
  ].join(""));
}

/**
 * Builds an external human task URL.
 *
 * @param taskId Human task id.
 * @param token Signed human task token.
 * @returns A URL only when review links are served and PUBLIC_BASE_URL is
 *   accepted; otherwise /human-task <id>.
 *
 * SIDE EFFECT: Reads the review-surface flag and PUBLIC_BASE_URL through servedReviewLink.
 */
export function buildHumanTaskUrl(
  taskId: string,
  token: string
): string {
  return servedReviewLink(taskId, (baseUrl) => [
    baseUrl,
    "/human-tasks/",
    encodeURIComponent(taskId),
    "?token=",
    encodeURIComponent(token),
  ].join(""));
}