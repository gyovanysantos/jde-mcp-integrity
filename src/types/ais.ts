// ──────────────────────────────────────────────────────────────
// JDE AIS Types — Request and Response shapes for AIS REST API
// ──────────────────────────────────────────────────────────────

/** AIS Data Service request body */
export interface AisDataRequest {
  targetType: "table" | "view";
  targetName: string;
  dataServiceType: "BROWSE";
  returnControlIDs?: string;       // pipe-delimited column aliases; omit for all
  maxPageSize?: string;
  findOnEntry: "TRUE" | "FALSE";
  environment?: string;
  role?: string;
}

/** AIS query filter */
export interface AisQuery {
  autoFind: boolean;
  condition: AisCondition[];
}

export interface AisCondition {
  value: Array<{
    content: string;
    specialValueId: string;
  }>;
  controlId: string;
  operator: AisOperator;
}

export type AisOperator =
  | "EQUAL"
  | "NOT_EQUAL"
  | "LESS"
  | "LESS_EQUAL"
  | "GREATER"
  | "GREATER_EQUAL"
  | "BETWEEN"
  | "LIST"
  | "STR_CONTAIN"
  | "STR_START_WITH"
  | "STR_END_WITH"
  | "STR_BLANK"
  | "STR_NOT_BLANK";

/** AIS Data Service response (normalized — dynamic key mapped to fs_DATABROWSE) */
export interface AisDataResponse {
  fs_DATABROWSE: {
    title: string;
    data: {
      gridData: {
        id: number;
        columns: Record<string, string>;
        rowset: Array<Record<string, unknown>>;
        summary: {
          records: number;
          moreRecords: boolean;
        };
      };
    };
  };
}
