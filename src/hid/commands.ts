export const operations = {
  output: "Output",
  "feature-write": "Write feature",
  "feature-read": "Read feature",
} as const;

export type Operation = keyof typeof operations;
export type BytePattern = (number | null)[];

export interface Command {
  operation: Operation;
  reportId: number;
  data: number[];
  count: number;
  intervalMs: number;
  timeoutMs: number;
  responseId: number | null;
  expected: BytePattern;
}

export function matches(pattern: BytePattern, bytes: Uint8Array) {
  return (
    pattern.length === bytes.length &&
    pattern.every((byte, index) => byte === null || byte === bytes[index])
  );
}
