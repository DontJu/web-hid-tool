import { test } from "node:test";
import assert from "node:assert/strict";
import { sendReports } from "../src/hid/sendReports.ts";

function report(device, reportId, ...data) {
  const bytes = Uint8Array.of(255, ...data, 255);
  device.dispatchEvent(
    Object.assign(new Event("inputreport"), {
      reportId,
      data: new DataView(bytes.buffer, 1, data.length),
    }),
  );
}

function run(device, overrides = {}, signal = new AbortController().signal) {
  return sendReports({
    device,
    signal,
    progress: () => {},
    format: "hex",
    command: {
      operation: "output",
      reportId: 1,
      data: [42],
      count: 1,
      intervalMs: 5,
      timeoutMs: 80,
      responseId: 0,
      expected: [10, null],
      ...overrides,
    },
  });
}

test("a heartbeat is ignored, ID zero is selected and one wildcard matches exactly one byte", async () => {
  const device = new EventTarget();
  device.sendReport = async (id, bytes) => {
    assert.equal(id, 1);
    assert.deepEqual([...bytes], [42]);
    report(device, 3, 255);
    report(device, 0, 10, 99);
  };
  const result = await run(device);
  assert.deepEqual([...result.bytes], [10, 99]);
  assert.equal(result.reportId, 0);
});

test("the first matching ID decides, no second attempt or retry after a mismatch", async () => {
  let tries = 0;
  const device = new EventTarget();
  device.sendReport = async () => {
    tries++;
    report(device, 0, 10);
    report(device, 0, 10, 99);
  };
  await assert.rejects(run(device, { count: 3 }), /mismatch/);
  assert.equal(tries, 1);
});

test("unrelated reports never satisfy a reply and a blank ID keeps first-report semantics", async () => {
  const device = new EventTarget();
  device.sendReport = async () => report(device, 7, 10, 99);
  await assert.rejects(run(device, { timeoutMs: 25 }), /No response/);
  assert.equal((await run(device, { responseId: null })).reportId, 7);
});

test("a slow reply can arrive after the send interval but before the independent timeout", async () => {
  const device = new EventTarget();
  device.sendReport = async () => {
    setTimeout(() => report(device, 0, 10, 60), 20);
  };
  await run(device, { intervalMs: 1, timeoutMs: 500 });
});

test("feature writes separate ID and data, feature reads keep the raw view even if it begins with the ID", async () => {
  const device = new EventTarget();
  device.sendFeatureReport = async (id, data) => {
    assert.equal(id, 1);
    assert.deepEqual([...data], [42]);
  };
  await run(device, { operation: "feature-write", responseId: null, expected: [] });
  device.receiveFeatureReport = async (id) => new DataView(Uint8Array.of(9, id, 42, 9).buffer, 1, 2);
  const reply = await run(device, {
    operation: "feature-read",
    responseId: null,
    expected: [1, null],
    data: [],
  });
  assert.deepEqual([...reply.bytes], [1, 42]);
});

test("stop interrupts a pending write and prevents a second write until it settles", async () => {
  const device = new EventTarget();
  const controller = new AbortController();
  let finish;
  device.sendReport = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const result = run(device, { timeoutMs: 2000 }, controller.signal);
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
  await assert.rejects(run(device), /still pending/);
  finish();
});
