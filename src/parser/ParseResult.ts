export interface ErrorDetail {
  /** 1-based line of the offending token. */
  line: number;
  /** 0-based column of the offending token. */
  column: number;
  msg: string;
}

export interface ParseResult {
  pass: boolean;
  errorDetails: ErrorDetail[];
}
