import {
  AIS_BASE_URL,
  JDE_USERNAME,
  JDE_PASSWORD,
  JDE_ENVIRONMENT,
  JDE_ROLE,
  AIS_API_VERSION,
  DEFAULT_MAX_PAGE_SIZE,
} from "../constants.js";

import https from "node:https";
import http from "node:http";

import type {
  AisDataRequest,
  AisDataResponse,
} from "../types/ais.js";

// ──────────────────────────────────────────────────────────────
// Basic Auth — stateless, sent with every AIS request
// ──────────────────────────────────────────────────────────────

const BASIC_AUTH = Buffer.from(`${JDE_USERNAME}:${JDE_PASSWORD}`).toString("base64");

async function aisRequest<T>(
  path: string,
  body: object
): Promise<T> {
  const url = new URL(`${AIS_BASE_URL}${path}`);
  const payload = JSON.stringify(body);
  const transport = url.protocol === "https:" ? https : http;

  return new Promise<T>((resolve, reject) => {
    const req = transport.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          "Accept-Encoding": "identity",
          "Authorization": `Basic ${BASIC_AUTH}`,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf-8");
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(
              `AIS ${path} responded ${res.statusCode}: ${text.slice(0, 500)}`
            ));
            return;
          }
          try {
            resolve(JSON.parse(text) as T);
          } catch {
            reject(new Error(`AIS ${path}: invalid JSON response`));
          }
        });
        res.on("error", reject);
      }
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

// ──────────────────────────────────────────────────────────────
// Data Service — generic table query (no server-side filtering)
// This AIS server does not support query conditions in the
// dataservice endpoint. All filtering is done client-side
// by the individual tool implementations.
// ──────────────────────────────────────────────────────────────

export interface DataServiceParams {
  tableName: string;
  columns?: string[];        // Documentation only — not sent to AIS (returnControlIDs breaks it)
  maxRows?: number;
  /** Column alias used for keyset pagination (e.g. "ITM"). Defaults to "ITM". */
  paginationKey?: string;
}

// ── IMPORTANT: returnControlIDs is NOT supported ─────────────
// This AIS server silently returns empty rowsets when
// returnControlIDs is included in the request body.
// All column filtering MUST be done client-side.
// Auth: Basic Auth (no token exchange needed).
// Column keys in response strip the 2-char JDE prefix:
//   e.g. IBMCU → F4102_MCU, LIPBIN → F41021_PBIN
// ──────────────────────────────────────────────────────────────

export async function queryTable(
  params: DataServiceParams
): Promise<AisDataResponse> {
  const maxRows = params.maxRows ?? DEFAULT_MAX_PAGE_SIZE;
  const allRows: Array<Record<string, unknown>> = [];
  let moreRecords = true;
  const PAGE_SIZE = 5000; // AIS max per page

  // Keyset pagination: use a column (default "ITM") as cursor
  // Each page requests rows WHERE {table}.{key} > lastSeenValue
  const keyAlias = params.paginationKey ?? "ITM";
  const controlId = `${params.tableName}.${keyAlias}`;
  // The response key strips the 2-char prefix from the alias
  const responseKey = `${params.tableName}_${keyAlias.length > 2 ? keyAlias.slice(2) : keyAlias}`;
  // For "ITM" (3 chars), the prefix is "I" → response key is "TM"? No — ITM has no 2-char prefix.
  // Actually, ITM is already the stripped version. The JDE alias is IMITM/IBITM/LIITM/COITM,
  // and the response key uses the stripped form: F4101_ITM, F4102_ITM, etc.
  // So for the controlId we need the FULL JDE alias (e.g. F41021.LIITM for F41021).
  // But our test showed F41021.ITM works too! The AIS accepts both forms.
  let lastSeenValue: string | null = null;

  while (moreRecords && allRows.length < maxRows) {
    const body: AisDataRequest = {
      targetType: "table",
      targetName: params.tableName,
      dataServiceType: "BROWSE",
      findOnEntry: "TRUE",
      maxPageSize: String(Math.min(PAGE_SIZE, maxRows - allRows.length)),
      environment: JDE_ENVIRONMENT,
      role: JDE_ROLE,
    };

    // Add keyset condition for pages after the first
    if (lastSeenValue !== null) {
      (body as unknown as Record<string, unknown>).query = {
        condition: [{
          value: [{ content: lastSeenValue, specialValueId: "LITERAL" }],
          controlId,
          operator: "GREATER",
        }],
      };
    }

    const raw = await aisRequest<Record<string, unknown>>(`/${AIS_API_VERSION}/dataservice`, body);

    // AIS returns data under a dynamic key: fs_DATABROWSE_{tableName}
    const browseKey = Object.keys(raw).find(k => k.startsWith("fs_DATABROWSE"));
    if (browseKey && browseKey !== "fs_DATABROWSE") {
      (raw as Record<string, unknown>)["fs_DATABROWSE"] = raw[browseKey];
    }
    const response = raw as unknown as AisDataResponse;
    const gridData = response.fs_DATABROWSE.data.gridData;

    if (gridData.rowset.length === 0) break;

    allRows.push(...gridData.rowset);
    moreRecords = gridData.summary.moreRecords;

    // Update cursor for next page
    const lastRow = gridData.rowset[gridData.rowset.length - 1];
    // Response key for ITM: F4101_ITM, F4102_ITM, F41021_ITM, F4105_ITM
    const cursorKey = `${params.tableName}_${keyAlias}`;
    const newCursor = String(lastRow[cursorKey] ?? "");
    if (newCursor === lastSeenValue) {
      // Safety: avoid infinite loop if cursor doesn't advance
      break;
    }
    lastSeenValue = newCursor;
  }

  // Build a normalized response with all collected rows
  return {
    fs_DATABROWSE: {
      title: `Data Browser - ${params.tableName}`,
      data: {
        gridData: {
          id: 0,
          columns: {},
          rowset: allRows,
          summary: {
            records: allRows.length,
            moreRecords,
          },
        },
      },
    },
  } as AisDataResponse;
}
