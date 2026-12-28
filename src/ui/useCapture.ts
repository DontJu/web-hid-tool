import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { captureWriter, openCapture, serializeReport } from "@/hid/capture";
import { useShowData } from "@/state/showData";

export function useCapture(device: HIDDevice | null) {
  const [state, setState] = useState<"idle" | "starting" | "recording" | "saving">("idle");
  const [error, setError] = useState("");
  const active = useRef<{ unsubscribe: () => void; finish: () => Promise<void> } | null>(null);
  const current = useRef(device);

  const stop = useCallback(async () => {
    const session = active.current;
    if (!session) return;
    active.current = null;
    session.unsubscribe();
    setState("saving");
    await session.finish();
    setState("idle");
  }, []);

  useLayoutEffect(() => {
    current.current = device;
    return () => {
      current.current = null;
      void stop();
    };
  }, [device, stop]);

  useEffect(() => {
    if (state !== "recording" && state !== "saving") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  async function start() {
    if (state !== "idle" || !device) return;
    const source = useShowData.getState().source;
    setState("starting");
    setError("");
    try {
      const stream = await openCapture();
      if (current.current !== device || useShowData.getState().source !== source) {
        await stream.abort();
        setState("idle");
        return;
      }
      const writer = captureWriter(stream, (reason) => {
        setError("Capture failed · " + reason);
        void stop();
      });
      const unsubscribe = useShowData.subscribe((data, previous) => {
        if (data.source !== source) {
          void stop();
          return;
        }
        if (data.sequence === previous.sequence) return;
        const latest = data.traffic.at(-1);
        if (latest) writer.append(serializeReport(latest, data.source));
      });
      active.current = { unsubscribe, finish: () => writer.finish() };
      setState("recording");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setError("Cannot open the capture file. Check write permission.");
      setState("idle");
    }
  }
  return { state, error, start, stop, dismiss: () => setError("") };
}
