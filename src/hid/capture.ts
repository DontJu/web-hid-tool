import type { TrafficEntry } from "@/state/showData";

export type DeviceInfo = Pick<HIDDevice, "productName" | "vendorId" | "productId">;

export function deviceInfo(device: HIDDevice): DeviceInfo {
  return { productName: device.productName, vendorId: device.vendorId, productId: device.productId };
}

export function serializeReport(entry: TrafficEntry, device: DeviceInfo | null) {
  return (
    JSON.stringify({
      ...entry,
      time: new Date(entry.time).toISOString(),
      device,
      length: entry.bytes?.length,
      bytes: entry.bytes && Array.from(entry.bytes),
    }) + "\n"
  );
}

export function logName() {
  return "hid-" + new Date().toISOString().replace(/[:.]/g, "-") + ".jsonl";
}

type SavePicker = (opts: { suggestedName: string }) => Promise<FileSystemFileHandle>;
const files: Window & { showSaveFilePicker?: SavePicker } = window;
export const canCapture = typeof files.showSaveFilePicker === "function";

export async function openCapture() {
  if (!files.showSaveFilePicker) throw new Error("File capture unavailable.");
  const handle = await files.showSaveFilePicker({ suggestedName: logName() });
  return handle.createWritable();
}

// Batches avoid one filesystem call per input event. Never retain an unbounded
// backlog if the destination slows down or runs out of space.
export function captureWriter(
  stream: FileSystemWritableFileStream,
  onFailure: (message: string) => void,
) {
  let buffer = "";
  let backlog = 0;
  let failed = false;
  let pending = Promise.resolve();
  const timer = setInterval(flush, 200);
  function fail(reason: unknown) {
    if (failed) return;
    failed = true;
    clearInterval(timer);
    buffer = "";
    onFailure(reason instanceof Error ? reason.message : "File write failed");
  }
  function flush() {
    if (!buffer || failed) return;
    const text = buffer;
    buffer = "";
    pending = pending
      .then(async () => {
        if (!failed) await stream.write(text);
        backlog -= text.length;
      })
      .catch(fail);
  }
  return {
    append(line: string) {
      if (failed) return;
      if (backlog + line.length > 4 * 1024 * 1024) {
        fail(new Error("Disk too slow. Capture incomplete."));
        return;
      }
      backlog += line.length;
      buffer += line;
      if (buffer.length >= 65536) flush();
    },
    async finish() {
      clearInterval(timer);
      flush();
      await pending;
      try {
        await stream.close();
      } catch (error) {
        fail(error);
      }
    },
  };
}
