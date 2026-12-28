import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, Maximize2, Minimize2, X } from "lucide-react";
import { isValidSeparator, type Format } from "@/utils/ByteArrayToStringUtils";

export interface ExpandProps {
  expanded: boolean;
  onExpand: () => void;
}

export function CopyBytes({ label, value }: { label: string; value?: string }) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(""), 1700);
    return () => clearTimeout(timer);
  }, [status]);
  async function copy() {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Clipboard unavailable");
    }
  }
  return (
    <button
      className="icon-button copy-bytes"
      disabled={!value}
      aria-label={label}
      title={status || label}
      onClick={() => void copy()}
    >
      {status === "Copied" ? <Check /> : status ? <X /> : <Copy />}
      <span className="sr-only" role="status">
        {status}
      </span>
    </button>
  );
}

export function Expand({ expanded, onExpand, name }: ExpandProps & { name: string }) {
  const label = expanded ? "Restore layout" : "Expand " + name;
  return (
    <button className="icon-button" title={label} aria-label={label} onClick={onExpand}>
      {expanded ? <Minimize2 /> : <Maximize2 />}
    </button>
  );
}

export function FormatSwitch({
  value,
  onChange,
  disabled,
  label,
}: {
  value: Format;
  onChange: (format: Format) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="segments">
      {(["hex", "dec"] as const).map((format) => (
        <button
          key={format}
          aria-pressed={format === value}
          disabled={disabled}
          onClick={() => onChange(format)}
        >
          {format === "hex" ? "Hex" : "Dec"}
        </button>
      ))}
    </div>
  );
}

const choices = [
  [" ", "Space", "␣"],
  [",", "Comma"],
  [":", "Colon"],
  ["-", "Dash"],
  ["|", "Pipe"],
  [";", "Semicolon"],
  ["\t", "Tab", "⇥"],
  ["\n", "New line", "↵"],
];

export function Separator({
  value,
  onChange,
  disabled,
  scope,
  format,
}: {
  value: string;
  onChange: (separator: string) => void;
  disabled?: boolean;
  scope: string;
  format: Format;
}) {
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState("");
  const choice = choices.find(([symbol]) => symbol === value);
  const glyph = custom ? "…" : (choice?.[2] ?? choice?.[0] ?? "∅");
  return (
    <div className="separator">
      <div className="select-wrap" title={"Separator · " + (custom ? "Custom" : (choice?.[1] ?? "None"))}>
        <span className="separator-glyph" aria-hidden="true">
          {glyph}
        </span>
        <select
          aria-label={scope + " separator"}
          disabled={disabled}
          value={custom ? "custom" : value}
          onChange={(event) => {
            const next = event.target.value;
            setCustom(next === "custom");
            if (next === "custom") {
              const initial = value.trim() || "/";
              setDraft(initial);
              onChange(initial);
            } else onChange(next);
          }}
        >
          {choices.map(([symbol, name, glyph = symbol]) => (
            <option key={name} value={symbol}>
              {glyph + " " + name}
            </option>
          ))}
          {format === "hex" && <option value="">None</option>}
          <option value="custom">Custom</option>
        </select>
        <ChevronDown size={15} />
      </div>
      {custom && (
        <input
          className="custom-separator"
          aria-label={scope + " custom separator"}
          disabled={disabled}
          value={draft}
          aria-invalid={!isValidSeparator(draft)}
          maxLength={1}
          title="One separator, e.g. / or #"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const char = e.target.value;
            setDraft(char);
            if (isValidSeparator(char)) onChange(char);
          }}
          onBlur={() => setDraft(value)}
        />
      )}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      className="toggle"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-track" />
      {label}
    </button>
  );
}
