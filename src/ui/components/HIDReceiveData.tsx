import { memo, useCallback, useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowDownLeft,
  ArrowDownToLine,
  Check,
  Copy,
  Trash2,
  ChevronDown,
  Download,
  ListFilter,
  Circle,
  Square,
  X,
} from "lucide-react";
import { useShowData, type TrafficEntry } from "@/state/showData";
import { canCapture, logName, serializeReport } from "@/hid/capture";
import type { useCapture } from "../useCapture";
import { downloadText } from "@/utils/files";
import { operations } from "@/hid/commands";
import { hexId } from "@/hid/descriptors";
import { bytesToFormatString, formatByte, type Format } from "@/utils/ByteArrayToStringUtils";
import { Expand, FormatSwitch, Separator, Toggle, type ExpandProps } from "./Controls";

const LogRow = memo(function LogRow({
  report,
  format,
  separator,
  copy,
  showTraffic,
  filterById,
}: {
  report: TrafficEntry;
  showTraffic: boolean;
  format: Format;
  separator: string;
  copy: (text: string) => Promise<void>;
  filterById: (id: string) => void;
}) {
  const { time, reportId, bytes } = report;
  const [opened, setOpened] = useState(false);
  const id = formatByte(reportId, format);
  const line = bytes && bytesToFormatString(bytes, format, separator);
  const input = report.operation === "input";
  return (
    <div className="log-line" data-status={report.status}>
      <time title={new Date(time).toISOString()}>
        {new Date(time).toTimeString().slice(0, 8)}.{String(time % 1000).padStart(3, "0")}
      </time>
      <button
        className="row-id"
        aria-label={"Filter by ID " + id}
        title={"Filter by ID " + id}
        onClick={() => filterById(id)}
      >
        {id}
      </button>
      {showTraffic &&
        (input ? (
          <span className="trace-kind">Input</span>
        ) : (
          <button
            className="trace-kind"
            aria-expanded={opened}
            onClick={() => setOpened(!opened)}
            title="Operation details"
          >
            <span>
              {report.status === "request"
                ? operations[report.operation]
                : report.status === "ok"
                  ? "OK"
                  : report.status === "error"
                    ? "Error"
                    : "Stopped"}
            </span>
            <small>#{report.requestSequence}</small>
            <ChevronDown />
          </button>
        ))}
      <div className="log-content">
        {line !== undefined && <code>{line || "∅"}</code>}
        {!input && (
          <div className="trace-meta">
            {report.name && (
              <span>
                Step {report.step} · {report.name}
              </span>
            )}
            {report.responseId !== undefined && report.operation !== "feature-read" && (
              <span>Reply {hexId(report.responseId)}</span>
            )}
            {report.elapsedMs !== undefined && <span>{report.elapsedMs} ms</span>}
            {report.detail && (
              <span className="trace-error">
                {report.errorName && report.errorName !== "Error" ? report.errorName + " · " : ""}
                {report.detail}
              </span>
            )}
            {line === undefined && report.status === "request" && <span>Request</span>}
          </div>
        )}
      </div>
      <span className="log-size">{bytes ? bytes.length : "—"}</span>
      {line !== undefined && (
        <button
          className="icon-button copy-row"
          title="Copy data"
          aria-label="Copy data"
          onClick={() => void copy(line)}
        >
          <Copy />
        </button>
      )}
      {showTraffic && !input && opened && (
        <div className="trace-details">
          <span>
            {operations[report.operation]} · {report.status}
          </span>
          <span>Report {hexId(reportId)}</span>
          <span>Iteration {report.iteration}</span>
          {report.timeoutMs !== undefined && <span>Timeout {report.timeoutMs} ms</span>}
          {report.expectedId != null && <span>Reply ID {hexId(report.expectedId)}</span>}
          {report.expected && (
            <span>
              Expect{" "}
              {report.expected.map((n) => (n === null ? "??" : formatByte(n, format))).join(separator)}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

export default function HIDReceiveData({
  device,
  capture,
  ...props
}: ExpandProps & { device: HIDDevice | null; capture: ReturnType<typeof useCapture> }) {
  const { reports: inputs, traffic, source, clear } = useShowData();
  const [showTraffic, setShowTraffic] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [idFilter, setIdFilter] = useState("");
  const [kind, setKind] = useState("");
  const [query, setQuery] = useState("");
  const recording = capture.state === "recording";
  const [format, setFormat] = useState<Format>("hex");
  const [separator, setSeparator] = useState(" ");
  const [follow, setFollow] = useState(true);
  const [notice, setNotice] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const filter = useRef<HTMLInputElement>(null);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const filterById = useCallback((id: string) => {
    setFiltering(true);
    setIdFilter(id);
  }, []);
  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.isComposing ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !log.current?.getClientRects().length ||
        document.querySelector("dialog[open], :popover-open") ||
        (event.target instanceof Element &&
          event.target.closest("textarea,input,select,[contenteditable]"))
      )
        return;
      event.preventDefault();
      setFiltering(true);
      requestAnimationFrame(() => filter.current?.select());
    }
    document.addEventListener("keydown", openSearch);
    return () => document.removeEventListener("keydown", openSearch);
  }, []);
  const reports = useMemo(() => {
    const rows = showTraffic ? traffic : inputs;
    if (!filtering) return rows;
    const pattern = query.toUpperCase().replace(/0X|[\s,:|-]/g, "");
    const number = idFilter.trim();
    const filterId = number
      ? Number(/^0x/i.test(number) || format === "dec" ? number : "0x" + number)
      : null;
    return rows.filter((entry) => {
      if (filterId !== null && filterId !== entry.reportId) return false;
      if (
        showTraffic &&
        kind &&
        (kind === "failures" ? entry.status !== "error" : kind !== entry.operation)
      )
        return false;
      if (!pattern) return true;
      if (!entry.bytes) return false;
      const hex = bytesToFormatString(entry.bytes, "hex", "");
      for (let i = 0; i <= hex.length - pattern.length; i += 2)
        if (hex.startsWith(pattern, i)) return true;
      return false;
    });
  }, [filtering, idFilter, kind, query, format, traffic, inputs, showTraffic]);

  useEffect(() => {
    if (follow && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [reports, follow, format, separator]);

  useEffect(() => {
    const element = log.current;
    if (!element || !follow) return;
    const observer = new ResizeObserver(() => {
      element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [follow]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2000);
    return () => clearTimeout(timer);
  }, [notice]);

  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Copied");
    } catch {
      setNotice("Clipboard unavailable");
    }
  }, []);

  return (
    <section
      id="receive-panel"
      className="panel receiver"
      aria-label="Receive log"
      data-traffic={showTraffic}
    >
      <div className="panel-head">
        <h2>
          <ArrowDownLeft size={20} />
          <span className="operation-picker">
            <select
              aria-label="Log view"
              value={showTraffic ? "traffic" : "input"}
              onChange={(e) => {
                setShowTraffic(e.target.value === "traffic");
                setKind("");
              }}
            >
              <option value="input">Receive log</option>
              <option value="traffic">All traffic</option>
            </select>
            <ChevronDown size={14} />
          </span>
          <span
            className="count"
            title={showTraffic ? "Latest 2,000 entries" : "Latest 1,000 input reports"}
          >
            {reports.length}
            {filtering && reports.length !== (showTraffic ? traffic : inputs).length
              ? " / " + (showTraffic ? traffic : inputs).length
              : ""}
          </span>
        </h2>
        <div className="settings">
          <span>Separator</span>
          <Separator scope="Receive" format={format} value={separator} onChange={setSeparator} />
        </div>
        <FormatSwitch
          label="Receive format"
          value={format}
          onChange={(next) => {
            if (next === "dec" && !separator) setSeparator(" ");
            if (idFilter.trim()) {
              const number = Number(
                format === "hex" && !/^0x/i.test(idFilter.trim())
                  ? "0x" + idFilter.trim()
                  : idFilter.trim(),
              );
              if (Number.isInteger(number) && number >= 0 && number <= 255)
                setIdFilter(formatByte(number, next));
            }
            setFormat(next);
          }}
        />
        <button
          className="icon-button"
          ref={filterTrigger}
          title="Filter log  /"
          aria-label="Filter log"
          aria-pressed={filtering}
          onClick={() => {
            setFiltering(!filtering);
            if (!filtering) requestAnimationFrame(() => filter.current?.focus());
          }}
        >
          <ListFilter />
        </button>
        <Expand {...props} name="receive log" />
      </div>
      {filtering && (
        <div
          className="log-filter"
          onKeyDown={(event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.stopPropagation();
              setFiltering(false);
              filterTrigger.current?.focus();
            }
          }}
        >
          {showTraffic && (
            <select aria-label="Filter operation" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All operations</option>
              <option value="input">Input</option>
              {Object.entries(operations).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
              <option value="failures">Errors only</option>
            </select>
          )}
          <input
            aria-label="Filter report ID"
            value={idFilter}
            placeholder={format === "hex" ? "ID (hex)" : "ID (dec)"}
            onChange={(e) => setIdFilter(e.target.value)}
          />
          <input
            ref={filter}
            aria-label="Filter hex bytes"
            value={query}
            placeholder="Hex bytes"
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            className="icon-button"
            aria-label="Reset filters"
            title="Reset filters"
            onClick={() => {
              setQuery("");
              setIdFilter("");
              setKind("");
            }}
          >
            <X />
          </button>
        </div>
      )}
      {capture.error && (
        <p className="capture-error" role="alert">
          {capture.error}
          <button className="icon-button" aria-label="Dismiss error" onClick={capture.dismiss}>
            <X />
          </button>
        </p>
      )}
      <div className="log-frame">
        <div className="log-head">
          <span>Time</span>
          <span>ID</span>
          {showTraffic && <span>Operation</span>}
          <span>Data</span>
          <span className="log-size">Bytes</span>
        </div>
        <div
          className="log-lines"
          ref={log}
          tabIndex={0}
          aria-label="Received reports"
          onWheel={(e) => {
            if (e.deltaY < 0 && e.currentTarget.scrollTop > 0) setFollow(false);
          }}
          onKeyDown={(e) => {
            if (["PageUp", "Home", "ArrowUp"].includes(e.key) && e.currentTarget.scrollTop > 0)
              setFollow(false);
          }}
        >
          {reports.length ? (
            reports.map((report) => (
              <LogRow
                key={report.sequence}
                report={report}
                filterById={filterById}
                showTraffic={showTraffic}
                format={format}
                separator={separator}
                copy={copy}
              />
            ))
          ) : (
            <div className="log-empty">
              <strong>{filtering ? "No matching reports" : "Waiting for data"}</strong>
              <p>
                {filtering
                  ? "Adjust or reset the filters."
                  : showTraffic
                    ? "Requests, replies and results will appear here."
                    : device
                      ? "Incoming reports will appear here."
                      : "Connect a device to receive reports."}
              </p>
            </div>
          )}
        </div>
      </div>
      {capture.state !== "idle" && (
        <div className="capture-status" role="status">
          {recording
            ? "Recording all traffic · Stop capture to finalize the file"
            : capture.state === "saving"
              ? "Saving capture…"
              : "Choose a local file…"}
          {recording && <button onClick={() => void capture.stop()}>Finish</button>}
        </div>
      )}
      <div className="panel-foot">
        {!follow && reports.length > 0 ? (
          <button
            className="resume-follow text-action"
            onClick={() => setFollow(true)}
            title="Resume auto-scroll"
          >
            <ArrowDownToLine />
            Latest
          </button>
        ) : (
          <Toggle checked={follow} onChange={setFollow} label="Auto-scroll" />
        )}
        <div className="actions">
          <button
            className="icon-button record-button labelled-action"
            data-recording={recording}
            aria-label={recording ? "Stop capture" : "Start capture"}
            title={
              !canCapture
                ? "File streaming unavailable. Export a snapshot instead."
                : recording
                  ? "Stop capture and save file"
                  : "Record all new traffic to a local JSONL file"
            }
            disabled={!recording && (!canCapture || !device || capture.state !== "idle")}
            onClick={() => void (recording ? capture.stop() : capture.start())}
          >
            {recording ? <Square /> : <Circle />}
            <span>{recording ? "Stop capture" : "Record"}</span>
          </button>
          <button
            className="icon-button labelled-action"
            title="Export visible rows to JSONL"
            aria-label="Export log"
            disabled={!reports.length}
            onClick={() =>
              downloadText(
                logName(),
                reports.map((row) => serializeReport(row, source)).join(""),
                "application/x-ndjson",
              )
            }
          >
            <Download />
            <span>Export</span>
          </button>
          <button
            className="text-action clear-log"
            title="Clear input and traffic history"
            aria-label="Clear"
            onClick={clear}
            disabled={!traffic.length}
          >
            <Trash2 />
            <span>Clear</span>
          </button>
          <button
            className="btn"
            disabled={!reports.length}
            onClick={() => {
              void copy(
                reports
                  .filter((r) => r.bytes)
                  .map((r) => bytesToFormatString(r.bytes!, format, separator))
                  .join("\n"),
              );
            }}
          >
            {notice === "Copied" ? <Check /> : <Copy />}
            {notice || "Copy log"}
          </button>
        </div>
      </div>
    </section>
  );
}
