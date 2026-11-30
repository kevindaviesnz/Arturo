/**
 * Where /reset keeps what must outlive the wipe: the reset record and the
 * offered copy (reset brief final, stories 4 and 7). Both must resolve,
 * after following symlinks, outside the data directory and outside the
 * folder that holds the runtime database, because the wipe empties both.
 *
 * The folder is `ARTURO_RESET_COPY_DIRECTORY`, or `~/Arturo copies`.
 *
 * SIDE EFFECT: Reads the environment and the file system (realpath).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { resolveRuntimeDatabasePath } from "../storage/runtimeDatabase";
import { resolveRuntimeDataDirectory } from "../storage/runtimeStoragePaths";

export type ResetPaths = {
  /** The data directory the wipe empties. */
  readonly dataDirectory: string;
  /** The runtime database file the wipe empties, or ":memory:" in tests. */
  readonly databaseFile: string;
  /** The folder outside both, holding copies and reset records. */
  readonly outsideDirectory: string;
  /** Reset records, one file per wipe. */
  readonly recordDirectory: string;
};

/** Follows symlinks on the longest part of the path that exists. PURE apart from reading the file system. */
export function resolveFollowingSymlinks(candidate: string): string {
  const absolute = path.resolve(candidate);
  let existing = absolute;
  const rest: string[] = [];
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) break;
    rest.unshift(path.basename(existing));
    existing = parent;
  }
  const real = fs.existsSync(existing) ? fs.realpathSync(existing) : existing;
  return path.join(real, ...rest);
}

/** Whether `inner` is `outer` or inside it. PURE. */
export function isInside(inner: string, outer: string): boolean {
  const relative = path.relative(outer, inner);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Says why a folder cannot hold the copy or the record, or undefined when it
 * can. It must not be inside the data directory, or inside the folder that
 * holds the runtime database, once symlinks are followed.
 */
export function refuseOutsideDirectory(
  candidate: string,
  dataDirectory: string,
  databaseFile: string
): string | undefined {
  const real = resolveFollowingSymlinks(candidate);
  if (isInside(real, resolveFollowingSymlinks(dataDirectory))) {
    return `The copy folder ${candidate} is inside Arturo's data folder, which the wipe empties.`;
  }
  if (databaseFile !== ":memory:" && isInside(real, resolveFollowingSymlinks(path.dirname(databaseFile)))) {
    return `The copy folder ${candidate} is inside the folder that holds Arturo's database, ${path.dirname(databaseFile)}.`;
  }
  return undefined;
}

/** SIDE EFFECT: Reads the environment. */
export function resolveResetPaths(environment: Readonly<Record<string, string | undefined>> = process.env): ResetPaths {
  const configured = environment.ARTURO_RESET_COPY_DIRECTORY?.trim();
  const outsideDirectory = path.resolve(configured || path.join(os.homedir(), "Arturo copies"));
  return {
    dataDirectory: resolveRuntimeDataDirectory(environment),
    databaseFile: resolveRuntimeDatabasePath(environment),
    outsideDirectory,
    recordDirectory: path.join(outsideDirectory, "reset records"),
  };
}

/**
 * Whether a folder looks synced to a cloud service, so the copy (which holds
 * client information) would leave this computer (Amy, Anthony). A warning,
 * not a refusal. PURE.
 */
export function looksSyncedOrCloud(folder: string): boolean {
  return /(dropbox|onedrive|icloud|google ?drive|mobile documents|cloudstorage|box sync|pcloud|mega)/i.test(folder);
}

/** "27 Nov 2026 7-46-05 am NZDT": NZ time, safe in a file name, unique to the second. PURE. */
export function resetStamp(at: number): string {
  const parts = new Intl.DateTimeFormat("en-NZ", {
    timeZone: "Pacific/Auckland",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).formatToParts(new Date(at));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const zone = /^NZ[DS]T$/.test(get("timeZoneName")) ? get("timeZoneName") : (/\+13/.test(get("timeZoneName")) ? "NZDT" : "NZST");
  return `${get("day")} ${get("month")} ${get("year")} ${get("hour")}-${get("minute")}-${get("second")} ${get("dayPeriod").toLowerCase()} ${zone}`;
}
