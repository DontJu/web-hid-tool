import test from "node:test";
import assert from "node:assert/strict";
import { parseLibrary } from "../src/hid/library.ts";

const command = {
  operation: "output",
  reportId: 0,
  data: [0, 255],
  count: 2,
  intervalMs: 50,
  timeoutMs: 100,
  responseId: 0,
  expected: [0, null],
};
const library = { version: 1, commands: [{ name: "Startup", command }], queue: ["Startup", "Startup"] };

test("versioned library round-trips ordered repeats and wildcards", () => {
  assert.deepEqual(parseLibrary(JSON.stringify(library)), library);
});
test("reject invalid command files atomically, including broken queue references", () => {
  for (const invalid of [
    { version: 2 },
    { queue: ["Missing"] },
    { commands: library.commands.concat(library.commands) },
    ...[
      { count: 0 },
      { reportId: 256 },
      { data: [1.5] },
      { expected: ["??"] },
      { operation: "unknown" },
      { operation: "feature-read" },
      { intervalMs: -1 },
      { timeoutMs: 0 },
      { responseId: 300 },
    ].map((change) => ({ commands: [{ name: "Startup", command: { ...command, ...change } }] })),
  ])
    assert.throws(() => parseLibrary(JSON.stringify({ ...library, ...invalid })));
});
