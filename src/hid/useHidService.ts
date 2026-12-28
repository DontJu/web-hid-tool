import { useShowData } from "@/state/showData";
import { useCallback, useEffect, useRef, useState } from "react";

export default function useHidService() {
  const [devices, setDevices] = useState<HIDDevice[]>([]);
  const [device, setDevice] = useState<HIDDevice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<HIDDevice | null>(null);
  const closing = useRef<Promise<void> | null>(null);
  const available = !!navigator.hid;

  const refresh = useCallback(() => {
    if (!available) return;
    return navigator.hid
      .getDevices()
      .then(setDevices)
      .catch(() => {
        setError("Could not load devices. Check this site's permissions.");
      });
  }, [available]);

  const disconnect = useCallback(() => {
    const previous = active.current;
    if (!previous) return;
    active.current = null;
    previous.removeEventListener("inputreport", useShowData.getState().append);
    setDevice(null);
    if (previous.opened) {
      closing.current = previous.close().catch(() => {
        if (!active.current) setError("The device could not be closed.");
      });
    }
  }, []);

  useEffect(() => {
    if (!available) return;
    void refresh();
    const unplug = (event: HIDConnectionEvent) => {
      if (event.device === active.current) {
        disconnect();
        setError("Device disconnected. Reconnect it to continue.");
      }
      void refresh();
    };
    navigator.hid.addEventListener("connect", refresh);
    navigator.hid.addEventListener("disconnect", unplug);
    return () => {
      navigator.hid.removeEventListener("connect", refresh);
      navigator.hid.removeEventListener("disconnect", unplug);
      disconnect();
    };
  }, [available, disconnect, refresh]);

  async function connect(chosen?: HIDDevice) {
    if (busy || !available) return;
    setBusy(true);
    setError("");
    try {
      const next = chosen ?? (await navigator.hid.requestDevice({ filters: [] }))[0];
      if (!chosen) void refresh();
      if (!next || next === active.current) return;
      // opened can remain true while a previous close() is still in progress.
      await closing.current;
      if (!next.opened) await next.open();
      disconnect();
      const log = useShowData.getState();
      log.begin(next);
      next.addEventListener("inputreport", log.append);
      active.current = next;
      setDevice(next);
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "NotFoundError")) {
        setError("Could not connect. Check permissions and close other apps using the device.");
      }
    } finally {
      setBusy(false);
    }
  }

  return { devices, device, busy, error, available, connect, disconnect };
}
