import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, Square, Unplug, X } from "lucide-react";
import { inspectReports } from "@/hid/descriptors";
import useHidService from "@/hid/useHidService";
import { useCapture } from "./useCapture";
import { formatHex16 } from "@/utils/HexUtils";
import ConsoleSplit from "./components/ConsoleSplit";
import Header, { type Layout } from "./components/Header";
import HIDReceiveData from "./components/HIDReceiveData";
import HIDDeviceInfo from "./components/HIDDeviceInfo";
import HIDDeviceSelect from "./components/HIDDeviceSelect";
import SendHIDPanel, { type EditorHandle } from "./components/SendHIDPanel";

export default function HIDPage() {
  const { devices, device, busy, error, available, connect, disconnect } = useHidService();
  const capture = useCapture(device);
  const [commandSlot, setCommandSlot] = useState<HTMLDivElement | null>(null);
  const editor = useRef<EditorHandle>(null);
  const details = useRef<HTMLDivElement>(null);
  const [reportFilter, setReportFilter] = useState("");
  const reports = useMemo(() => inspectReports(device?.collections ?? []), [device]);
  const [expanded, setExpanded] = useState<"receive" | "send" | null>(null);
  const [layout, setLayout] = useState<Layout>(() => {
    try {
      const saved = localStorage.getItem("hid-layout");
      if (saved === "rows" || saved === "columns") return saved;
    } catch {
      /* Storage is optional. */
    }
    return "auto";
  });
  function changeLayout(next: Layout) {
    setExpanded(null);
    setLayout(next);
    try {
      localStorage.setItem("hid-layout", next);
    } catch {
      /* Keep this session's preference. */
    }
  }
  useEffect(() => {
    function restore(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.isComposing &&
        !document.querySelector("dialog[open], :popover-open")
      ) {
        setExpanded(null);
      }
    }
    document.addEventListener("keydown", restore);
    return () => document.removeEventListener("keydown", restore);
  }, []);
  const name = busy ? "Connecting…" : device ? device.productName || "HID device" : "No device connected";
  return (
    <>
      <Header layout={layout} onLayout={changeLayout} commandSlot={setCommandSlot}>
        <section className="device-row" aria-label="Device connection">
          <div className="device-title" data-connected={!!device}>
            <span className="status-dot" aria-hidden="true" />
            <h1 title={name}>{name}</h1>
            {device && (
              <>
                <span className="device-meta">
                  VID {formatHex16(device.vendorId)} · PID {formatHex16(device.productId)}
                </span>
                <button className="details-trigger" popoverTarget="device-info">
                  Details <ChevronDown />
                </button>
              </>
            )}
          </div>
          <div className="device-actions">
            {expanded === "send" && capture.state === "recording" && (
              <button
                className="btn active-stop"
                aria-label="Stop capture"
                title="Stop capture and save file"
                onClick={() => void capture.stop()}
              >
                <Square />
                <span>Stop capture</span>
              </button>
            )}
            <HIDDeviceSelect
              devices={devices}
              disabled={!available || busy}
              connected={!!device}
              onSelect={(choice) => void connect(choice)}
            />
            {device ? (
              <button className="btn" onClick={disconnect} disabled={busy}>
                <Unplug />
                Disconnect
              </button>
            ) : (
              <button
                className="btn primary"
                onClick={() => void connect()}
                disabled={!available || busy}
              >
                <Plus />
                {busy ? "Connecting…" : "Connect device"}
              </button>
            )}
          </div>
        </section>
      </Header>
      {device && (
        <div
          popover="auto"
          className="device-inspector"
          id="device-info"
          ref={details}
          role="region"
          aria-label="Device details"
          onToggle={(event) => {
            if (event.newState === "closed") setReportFilter("");
            else event.currentTarget.scrollTop = 0;
          }}
        >
          <div className="panel-head">
            <div>
              <h2>{name}</h2>
              <span className="device-meta">
                VID {formatHex16(device.vendorId)} · PID {formatHex16(device.productId)}
              </span>
            </div>
            <input
              className="find-report"
              type="search"
              aria-label="Find report"
              placeholder="Find ID, type or usage"
              value={reportFilter}
              onChange={(e) => setReportFilter(e.target.value)}
            />
            <button
              className="icon-button"
              aria-label="Close details"
              onClick={() => details.current?.hidePopover()}
            >
              <X />
            </button>
          </div>
          <HIDDeviceInfo
            device={device}
            reports={reports}
            filter={reportFilter}
            onSelect={(target) => {
              editor.current?.select(target);
              details.current?.hidePopover();
              if (expanded === "receive") setExpanded(null);
            }}
          />
        </div>
      )}
      <main className="shell" data-expanded={expanded} data-layout={layout}>
        {(!available || error) && (
          <p className="device-error" role="alert">
            {available ? error : "WebHID is unavailable. Use Chrome or Edge on HTTPS or localhost."}
          </p>
        )}
        <ConsoleSplit>
          <HIDReceiveData
            device={device}
            capture={capture}
            expanded={expanded === "receive"}
            onExpand={() => setExpanded(expanded ? null : "receive")}
          />
          <SendHIDPanel
            ref={editor}
            commandSlot={commandSlot}
            onReveal={expanded === "receive" ? () => setExpanded(null) : undefined}
            reports={reports}
            device={busy ? null : device}
            expanded={expanded === "send"}
            onExpand={() => setExpanded(expanded ? null : "send")}
          />
        </ConsoleSplit>
      </main>
    </>
  );
}
