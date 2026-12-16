/**
 * SQLite persistence repository for HMAC-signed enrolled MCP server records
 * (`mcp_servers`).
 */

import { runtimeDb } from "./runtimeDatabase";

export type PersistedMcpServerRow = {
  readonly enterpriseId: string;
  readonly serverName: string;
  readonly recordJson: string;
};

/** Saves one serialized signed MCP server record. SIDE EFFECT: Writes SQLite. */
export function saveMcpServerRow(
  enterpriseId: string,
  serverName: string,
  recordJson: string
): void {
  runtimeDb
    .prepare(
      `
      INSERT OR REPLACE INTO mcp_servers (enterprise_id, server_name, record_json)
      VALUES (?, ?, ?)
      `
    )
    .run(enterpriseId, serverName, recordJson);
}

/** Loads one serialized MCP server record by enterpriseId and serverName. SIDE EFFECT: Reads SQLite. */
export function loadMcpServerRow(
  enterpriseId: string,
  serverName: string
): string | undefined {
  const row = runtimeDb
    .prepare(
      `
      SELECT record_json
      FROM mcp_servers
      WHERE enterprise_id = ? AND server_name = ?
      `
    )
    .get(enterpriseId, serverName) as { record_json: string } | undefined;
  return row?.record_json;
}

/** Lists all persisted MCP server rows for one Enterprise. SIDE EFFECT: Reads SQLite. */
export function listMcpServerRowsForEnterprise(
  enterpriseId: string
): readonly PersistedMcpServerRow[] {
  const rows = runtimeDb
    .prepare(
      `
      SELECT enterprise_id, server_name, record_json
      FROM mcp_servers
      WHERE enterprise_id = ?
      ORDER BY server_name ASC
      `
    )
    .all(enterpriseId) as Array<{
    enterprise_id: string;
    server_name: string;
    record_json: string;
  }>;
  return rows.map((row) => ({
    enterpriseId: row.enterprise_id,
    serverName: row.server_name,
    recordJson: row.record_json,
  }));
}

/** Lists all persisted MCP server rows across all Enterprises. SIDE EFFECT: Reads SQLite. */
export function listAllMcpServerRows(): readonly PersistedMcpServerRow[] {
  const rows = runtimeDb
    .prepare(
      `
      SELECT enterprise_id, server_name, record_json
      FROM mcp_servers
      ORDER BY enterprise_id ASC, server_name ASC
      `
    )
    .all() as Array<{
    enterprise_id: string;
    server_name: string;
    record_json: string;
  }>;
  return rows.map((row) => ({
    enterpriseId: row.enterprise_id,
    serverName: row.server_name,
    recordJson: row.record_json,
  }));
}

/** Deletes one MCP server row. SIDE EFFECT: Writes SQLite. */
export function deleteMcpServerRow(
  enterpriseId: string,
  serverName: string
): boolean {
  const result = runtimeDb
    .prepare(
      "DELETE FROM mcp_servers WHERE enterprise_id = ? AND server_name = ?"
    )
    .run(enterpriseId, serverName);
  return result.changes > 0;
}

/** Deletes all persisted MCP servers (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearPersistedMcpServers(): void {
  runtimeDb.prepare("DELETE FROM mcp_servers").run();
}
