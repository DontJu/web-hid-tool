import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectReports, describeCommand } from "../src/hid/descriptors.ts";

const field = (reportSize, reportCount) => ({ reportSize, reportCount });
const group = {
  usagePage: 0xff00,
  usage: 1,
  outputReports: [
    { reportId: 26, items: [field(3, 2), { ...field(2, 1), isConstant: true }, field(7, 1)] },
  ],
  children: [{ usagePage: 1, usage: 2, outputReports: [{ reportId: 26, items: [field(7, 1)] }] }],
  featureReports: [{ reportId: 26, items: [field(8, 4)] }],
  inputReports: [{ reportId: 0, items: [] }],
};
test("nested fields are displayed but not counted twice, including constant bits", () => {
  const reports = inspectReports([group]);
  assert.equal(reports.length, 4);
  const info = describeCommand(reports, { operation: "output", reportId: 26, data: [1, 2] });
  assert.equal(info.length, 2);
  assert.equal(info.warning, "");
  assert.equal(
    describeCommand(reports, { operation: "feature-write", reportId: 26, data: [1] }).length,
    4,
  );
  assert.match(
    describeCommand(reports, { operation: "feature-write", reportId: 26, data: [1] }).warning,
    /4 bytes/,
  );
});

test("unavailable and ambiguous sizes stay unknown; only writes check payload lengths", () => {
  const unknown = inspectReports([{ outputReports: [{ reportId: 0, items: [field(1, 1), {}] }] }]);
  const command = { operation: "output", reportId: 0, data: [] };
  assert.equal(describeCommand(unknown, command).length, null);
  const reports = inspectReports([group, group]);
  assert.equal(describeCommand(reports, { ...command, reportId: 26 }).length, null);
  assert.match(describeCommand(reports, command).warning, /0x00/);
  assert.equal(
    describeCommand(inspectReports([group]), { ...command, operation: "feature-read", reportId: 26 })
      .warning,
    "",
  );
});

test("reply checks use input definitions even when an output shares the ID", () => {
  const reports = inspectReports([{ ...group, inputReports: [{ reportId: 26, items: [field(8, 3)] }] }]);
  const command = {
    operation: "output",
    reportId: 26,
    data: [1, 2],
    expected: [null, 255],
    responseId: 26,
  };
  assert.match(describeCommand(reports, command).warning, /Reply.*3 bytes/);
  assert.match(describeCommand(reports, { ...command, responseId: 7 }).warning, /input.*0x07/);
  assert.equal(describeCommand(reports, { ...command, responseId: null }).warning, "");
});
