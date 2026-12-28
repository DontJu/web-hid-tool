import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sendReports, type Reply } from "@/hid/sendReports";
import { useShowData } from "@/state/showData";
import type { Format } from "@/utils/ByteArrayToStringUtils";

import type { Step } from "@/hid/library";

export interface StepResult {
  state: "Pending" | "Running" | "Passed" | "Failed" | "Stopped";
  message?: string;
  reply?: Reply;
}

export function useCommandRunner(device: HIDDevice | null, format: Format) {
  const active = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<"manual" | "queue" | null>(null);
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<StepResult[]>([]);
  const [runDevice, setRunDevice] = useState("");
  const [readback, setReadback] = useState<{ device: HIDDevice; reply: Reply } | null>(null);
  const [feedback, setFeedback] = useState({ device, text: "" });
  const setMessage = (text: string) => setFeedback({ device, text });
  const sending = mode !== null;

  useLayoutEffect(() => () => active.current?.abort(), [device]);
  useEffect(() => {
    if (!sending) return;
    function stop(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.isComposing) active.current?.abort();
    }
    // Stop a run before controls such as the log search consume Escape locally.
    document.addEventListener("keydown", stop, true);
    return () => document.removeEventListener("keydown", stop, true);
  }, [sending]);

  async function execute(steps: Step[], batch: boolean, loop = false) {
    if (!device || !steps.length || active.current) return;
    const run = new AbortController();
    const log = useShowData.getState();
    active.current = run;
    setMode(batch ? "queue" : "manual");
    setMessage("");
    setProgress("");
    if (batch) {
      setRunDevice(device.productName || "HID device");
      setResults(steps.map(() => ({ state: "Pending" })));
    }
    let index = 0;
    function update(step: number, result: StepResult) {
      if (batch) setResults((previous) => previous.map((item, i) => (i === step ? result : item)));
    }
    try {
      for (const step of steps) {
        run.signal.throwIfAborted();
        const { name, command } = step;
        update(index, { state: "Running" });
        const label = batch ? "Step " + (index + 1) + "/" + steps.length : "";
        setProgress(label);
        if (command.operation === "feature-read") setReadback(null);
        let requestSequence = 0;
        const reply = await sendReports({
          command,
          device,
          format,
          signal: run.signal,
          progress: (sent) =>
            setProgress(label || (loop ? sent + " / " + command.count + " reports" : "")),
          record: (entry) => {
            const current = useShowData.getState();
            if (current.source !== log.source) return;
            if (entry.status === "request") requestSequence = current.sequence + 1;
            if (entry.operation === "feature-read" && entry.bytes && !run.signal.aborted) {
              setReadback({ device, reply: { reportId: entry.reportId, bytes: entry.bytes } });
            }
            log.record(entry, requestSequence, batch ? name : undefined, batch ? index + 1 : undefined);
          },
        });
        run.signal.throwIfAborted();
        update(index, { state: "Passed", reply });
        index++;
      }
      const { command } = steps[0];
      if (batch) setMessage("Queue completed · " + steps.length + " steps");
      else if (loop) setMessage("Loop completed · " + command.count + " reports");
      else
        setMessage(
          command.operation === "feature-read"
            ? "Feature read"
            : command.operation === "feature-write"
              ? "Feature written"
              : "Report sent",
        );
    } catch (error) {
      const aborted = run.signal.aborted;
      const message = aborted
        ? (batch ? "Queue" : loop ? "Loop" : "Operation") + " stopped"
        : error instanceof Error
          ? error.message
          : "Operation failed.";
      update(index, { state: aborted ? "Stopped" : "Failed", message });
      setMessage(message);
    } finally {
      run.abort();
      active.current = null;
      setMode(null);
      setProgress("");
    }
  }

  return {
    execute,
    stop: () => active.current?.abort(),
    sending,
    mode,
    progress,
    results,
    runDevice,
    clearResults: () => setResults([]),
    readback: readback?.device === device ? readback.reply : null,
    message: feedback.device === device ? feedback.text : "",
    setMessage,
  };
}
