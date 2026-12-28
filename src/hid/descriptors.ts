import type { Command } from "./commands.ts";
import { formatByte } from "../utils/ByteArrayToStringUtils.ts";

export type ReportKind = "input" | "output" | "feature";

export interface ReportInfo {
  kind: ReportKind;
  id: number;
  path: HIDCollectionInfo[];
  items: HIDReportItem[];
  length: number | null;
}

function bitLength(item: HIDReportItem) {
  const { reportSize, reportCount } = item;
  return reportSize && reportCount && reportSize > 0 && reportCount > 0 ? reportSize * reportCount : NaN;
}

export function inspectReports(collections: HIDCollectionInfo[]) {
  const reports: ReportInfo[] = [];
  function visit(collection: HIDCollectionInfo, parents: HIDCollectionInfo[]) {
    const path = [...parents, collection];
    for (const kind of ["input", "output", "feature"] as const) {
      for (const report of collection[`${kind}Reports`] ?? []) {
        const items = report.items ?? [];
        const bits = items.reduce((sum, item) => sum + bitLength(item), 0);
        reports.push({
          kind,
          id: report.reportId ?? 0,
          path,
          items,
          length: bits > 0 && Number.isSafeInteger(bits) ? Math.ceil(bits / 8) : null,
        });
      }
    }
    for (const child of collection.children ?? []) visit(child, path);
  }
  for (const collection of collections) visit(collection, []);
  return reports;
}

export function hexId(id: number) {
  return "0x" + formatByte(id, "hex");
}

function describeReport(reports: ReportInfo[], kind: ReportKind, reportId: number, size: number | null) {
  // Top-level reports already include nested items. Never concatenate collections.
  const definitions = reports.filter((r) => r.kind === kind && r.id === reportId && r.path.length === 1);
  const length = definitions.length === 1 ? definitions[0].length : null;
  let warning = "";
  if (!definitions.length && reports.length) {
    warning = "No top-level " + kind + " report " + hexId(reportId) + " in the descriptor.";
  } else if (definitions.length > 1) {
    warning = "Multiple definitions for " + kind + " " + hexId(reportId) + ". Length unknown.";
  } else if (size !== null && length !== null && size !== length) {
    warning = "Expected " + length + (length === 1 ? " byte" : " bytes") + ", entered " + size + ".";
  }
  return { length, warning };
}

type ReportSelection = Pick<Command, "operation" | "reportId" | "responseId" | "expected"> & {
  data: ArrayLike<number>;
};

export function describeCommand(reports: ReportInfo[], command: ReportSelection) {
  const { operation, reportId, data, responseId, expected } = command;
  const request = describeReport(
    reports,
    operation === "output" ? "output" : "feature",
    reportId,
    operation === "feature-read" ? null : data.length,
  );
  if (operation === "feature-read" || responseId == null) return request;
  const reply = describeReport(reports, "input", responseId, expected?.length || null);
  return {
    length: request.length,
    warning: [request.warning, reply.warning && "Reply · " + reply.warning].filter(Boolean).join(" "),
  };
}
