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
  columns?: string[];        // JDE aliases (e.g. ["IBMCU","IBLITM"]); omit to return all
  maxRows?: number;
}

export async function queryTable(
  params: DataServiceParams
): Promise<AisDataResponse> {
  const body: AisDataRequest = {
    targetType: "table",
    targetName: params.tableName,
    dataServiceType: "BROWSE",
    findOnEntry: "TRUE",
    maxPageSize: String(params.maxRows ?? DEFAULT_MAX_PAGE_SIZE),
    environment: JDE_ENVIRONMENT,
    role: JDE_ROLE,
  };

  if (params.columns && params.columns.length > 0) {
    body.returnControlIDs = params.columns.join("|");
  }

  const raw = await aisRequest<Record<string, unknown>>(`/${AIS_API_VERSION}/dataservice`, body);

  // AIS returns data under a dynamic key: fs_DATABROWSE_{tableName}
  // (e.g. fs_DATABROWSE_F4102, fs_DATABROWSE_F41021).
  // Normalize it to fs_DATABROWSE so all callers can access it consistently.
  const browseKey = Object.keys(raw).find(k => k.startsWith("fs_DATABROWSE"));
  if (browseKey && browseKey !== "fs_DATABROWSE") {
    (raw as Record<string, unknown>)["fs_DATABROWSE"] = raw[browseKey];
  }
  return raw as unknown as AisDataResponse;
}
