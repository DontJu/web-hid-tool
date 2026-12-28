import { hexId, type ReportInfo } from "@/hid/descriptors";
import type { Operation } from "@/hid/commands";
import { formatHex16 } from "@/utils/HexUtils";

export interface ReportTarget {
  action: Operation | "input";
  id: number;
}

function usageLabel(usage: number) {
  return formatHex16(usage >>> 16) + " / " + formatHex16(usage & 0xffff);
}

function Fields({ report }: { report: ReportInfo }) {
  if (!report.items.length) return <span className="muted">Unknown</span>;
  return (
    <details className="report-fields">
      <summary>
        {report.items.length} {report.items.length === 1 ? "item" : "items"}
      </summary>
      {report.items.map((item, index) => {
        const usages =
          item.isRange && item.usageMinimum !== undefined && item.usageMaximum !== undefined
            ? usageLabel(item.usageMinimum) + " – " + usageLabel(item.usageMaximum)
            : item.usages?.map(usageLabel).join(", ");
        return (
          <div key={index}>
            <strong>
              #{index + 1} · {item.reportSize ?? "?"} bits × {item.reportCount ?? "?"}
            </strong>
            <span>
              {item.isConstant ? "Constant" : item.isArray ? "Array" : "Variable"}
              {item.isAbsolute === undefined ? "" : item.isAbsolute ? " · Absolute" : " · Relative"}
            </span>
            {usages && <span>Usage {usages}</span>}
            {item.logicalMinimum !== undefined && (
              <span>
                Range {item.logicalMinimum} – {item.logicalMaximum ?? "?"}
              </span>
            )}
            {item.unitSystem && item.unitSystem !== "none" && <span>Unit {item.unitSystem}</span>}
          </div>
        );
      })}
    </details>
  );
}

export default function HIDDeviceInfo({
  device,
  reports,
  onSelect,
  filter,
}: {
  device: HIDDevice;
  reports: ReportInfo[];
  filter: string;
  onSelect: (target: ReportTarget) => void;
}) {
  const query = filter.trim().toLowerCase();
  const visible = reports
    .map((report, index) => ({ report, index }))
    .filter(({ report: { kind, id, path } }) =>
      [
        kind,
        String(id),
        hexId(id),
        ...path.flatMap((c) => [formatHex16(c.usagePage ?? 0), formatHex16(c.usage ?? 0)]),
      ].some((text) => text.toLowerCase().includes(query)),
    );
  return (
    <div className="device-info">
      <table>
        <thead>
          <tr>
            <th>Usage page / Usage · Type</th>
            <th>Report</th>
            <th>Hex ID</th>
            <th>Dec ID</th>
            <th>Payload</th>
            <th>Fields</th>
            <th>Use in editor</th>
          </tr>
        </thead>
        <tbody>
          {visible.map(({ report, index }) => {
            const { kind, id, path, length } = report;
            const select = (action: ReportTarget["action"]) => onSelect({ action, id });
            return (
              <tr key={index}>
                <td>
                  {path.map((c, i) => (
                    <div key={i}>
                      {i > 0 ? "↳ " : ""}
                      {formatHex16(c.usagePage ?? 0)} / {formatHex16(c.usage ?? 0)} · {c.type ?? "—"}
                    </div>
                  ))}
                </td>
                <td className="kind">{kind}</td>
                <td>{hexId(id)}</td>
                <td>{id}</td>
                <td>
                  {length === null ? "Unknown" : length + " B"}
                  {path.length > 1 ? " (subset)" : ""}
                </td>
                <td>
                  <Fields report={report} />
                </td>
                <td>
                  {kind === "feature" ? (
                    <>
                      <button className="text-action" onClick={() => select("feature-read")}>
                        Use read
                      </button>
                      <button className="text-action" onClick={() => select("feature-write")}>
                        Use write
                      </button>
                    </>
                  ) : (
                    <button className="text-action" onClick={() => select(kind)}>
                      {kind === "input" ? "Use reply ID" : "Use output"}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
          {!reports.length &&
            device.collections.map((c, i) => (
              <tr key={i}>
                <td>
                  {formatHex16(c.usagePage ?? 0)} / {formatHex16(c.usage ?? 0)} · {c.type ?? "—"}
                </td>
                <td colSpan={6}>No reports exposed</td>
              </tr>
            ))}
        </tbody>
      </table>
      {reports.length > 0 && !visible.length && <p>No matching reports.</p>}
      {!device.collections.length && <p>No report descriptors available.</p>}
      <p className="muted">
        Lengths exclude the ID. Nested rows are part of their parent. Selecting a report fills the editor
        without sending.
      </p>
    </div>
  );
}
