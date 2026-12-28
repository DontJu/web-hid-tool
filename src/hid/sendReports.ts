import { bytesToFormatString, type Format } from "../utils/ByteArrayToStringUtils.ts";
import { matches, type Command, type Operation } from "./commands.ts";

export interface Reply {
  reportId: number;
  bytes: Uint8Array;
}

export interface OperationRecord {
  operation: Operation;
  reportId: number;
  iteration: number;
  status: "request" | "ok" | "error" | "stopped";
  bytes?: Uint8Array;
  expected?: Command["expected"];
  expectedId?: number | null;
  timeoutMs?: number;
  errorName?: string;
  responseId?: number;
  elapsedMs?: number;
  detail?: string;
}

interface SendOptions {
  device: HIDDevice;
  command: Command;
  format: Format;
  signal: AbortSignal;
  progress: (sent: number) => void;
  record?: (entry: OperationRecord) => void;
}

export function copyView(view: DataView) {
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice();
}

// A browser operation cannot be cancelled after dispatch. Never overlap a new
// write with one still in flight, even after the user stops waiting.
const pending = new WeakSet<HIDDevice>();
async function transfer(device: HIDDevice, command: Command): Promise<Reply | undefined> {
  if (pending.has(device)) throw new Error("The previous device operation is still pending.");
  const { operation, reportId, data } = command;
  pending.add(device);
  try {
    if (operation === "feature-read") {
      const view = await device.receiveFeatureReport(reportId);
      return { reportId, bytes: copyView(view) };
    }
    if (operation === "feature-write") await device.sendFeatureReport(reportId, Uint8Array.from(data));
    else await device.sendReport(reportId, Uint8Array.from(data));
  } finally {
    pending.delete(device);
  }
}

function waitInterval(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

async function execute(options: SendOptions, iteration: number, start: number) {
  const { device, signal, command, record, format } = options;
  const { reportId, operation, expected, responseId, timeoutMs } = command;
  const reading = operation === "feature-read";
  const wait = !reading && (responseId !== null || expected.length > 0);
  const base = { operation, reportId, iteration };
  let candidate: Reply | undefined;
  let receive: ((event: HIDInputReportEvent) => void) | undefined;
  let timeout: ReturnType<typeof setTimeout>;
  let abort: () => void;
  const deadline = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    timeout = setTimeout(
      () =>
        reject(
          new Error(
            wait && !candidate
              ? "No response to report " + iteration + "."
              : "Device operation timed out.",
          ),
        ),
      timeoutMs,
    );
  });
  // Subscribe before writing. An unrelated ID never consumes or extends the wait.
  const input = wait
    ? new Promise<Reply>((resolve) => {
        receive = (event) => {
          if (candidate || (responseId !== null && responseId !== event.reportId)) return;
          candidate = { reportId: event.reportId, bytes: copyView(event.data) };
          resolve(candidate);
        };
        device.addEventListener("inputreport", receive);
      })
    : undefined;

  const result = (): Omit<OperationRecord, "status"> => ({
    ...base,
    elapsedMs: Math.round((performance.now() - start) * 10) / 10,
    responseId: candidate?.reportId,
    bytes: candidate?.bytes,
  });
  try {
    record?.({
      ...base,
      status: "request",
      bytes: reading ? undefined : Uint8Array.from(command.data),
      timeoutMs,
      expectedId: responseId,
      expected: expected.length ? expected : undefined,
    });
    const [feature, reply] = await Promise.race([
      Promise.all([transfer(device, command), input]),
      deadline,
    ]);
    signal.throwIfAborted();
    candidate = feature ?? reply;
    if (candidate && expected.length && !matches(expected, candidate.bytes)) {
      throw new Error(
        "Response mismatch at report " + iteration + " · " + bytesToFormatString(candidate.bytes, format),
      );
    }
    record?.({ ...result(), status: "ok" });
    return candidate;
  } catch (error) {
    record?.({
      ...result(),
      status: signal.aborted ? "stopped" : "error",
      errorName: error instanceof Error ? error.name : undefined,
      detail: signal.aborted ? "Stopped" : error instanceof Error ? error.message : "Operation failed.",
    });
    throw error;
  } finally {
    clearTimeout(timeout!);
    signal.removeEventListener("abort", abort!);
    if (receive) device.removeEventListener("inputreport", receive);
  }
}

export async function sendReports(options: SendOptions) {
  const { command, signal, progress } = options;
  let reply: Reply | undefined;
  for (let index = 1; index <= command.count; index++) {
    signal.throwIfAborted();
    const start = performance.now();
    reply = await execute(options, index, start);
    progress(index);
    signal.throwIfAborted();
    const remaining = command.intervalMs - (performance.now() - start);
    if (index < command.count && remaining > 0) await waitInterval(remaining, signal);
  }
  return reply;
}
