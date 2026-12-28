import { normalizeInput, type Format } from "@/utils/ByteArrayToStringUtils";
import { useRef, useState } from "react";
import { useByteFormatting } from "../useByteFormatting";

type Field = "count" | "interval" | "duration";
const names = { count: "Count", interval: "Interval (ms)", duration: "Duration (ms)" };
const keys: Field[] = ["count", "interval", "duration"];
type Timing = Record<Field, string>;

export default function LoopSettings({
  timing,
  onChange,
  expected,
  formatted,
  onExpected,
  format,
  disabled,
  invalid,
  loop,
  reading,
  responseId,
  onResponseId,
  timeout,
  onTimeout,
  idInvalid,
  timeoutInvalid,
}: {
  timing: Timing;
  onChange: (value: Timing) => void;
  expected: string;
  formatted: string | null;
  onExpected: (value: string) => void;
  format: Format;
  disabled: boolean;
  invalid: boolean;
  loop: boolean;
  reading: boolean;
  responseId: string;
  onResponseId: (value: string) => void;
  timeout: string;
  onTimeout: (value: string) => void;
  idInvalid: boolean;
  timeoutInvalid: boolean;
}) {
  const recent = useRef<Field[]>(["count", "interval"]);
  const [composing, setComposing] = useState(false);
  const input = useByteFormatting(expected, formatted, composing, onExpected);
  function update(key: Field, value: string) {
    const next = { ...timing, [key]: value };
    recent.current = [...recent.current.filter((item) => item !== key), key].slice(-2);
    const target = keys.find((item) => !recent.current.includes(item));
    const { count, interval, duration } = next;
    if (
      target &&
      keys.every((field) => field === target || (/^\d+$/.test(next[field]) && +next[field] > 0))
    ) {
      if (target === "duration") next.duration = String(+count * +interval);
      if (target === "count") next.count = String(Math.ceil(+duration / +interval));
      if (target === "interval") next.interval = String(Math.max(1, Math.round(+duration / +count)));
    }
    onChange(next);
  }
  return (
    <fieldset className="loop-settings" data-reading={reading} data-loop={loop} disabled={disabled}>
      {loop &&
        keys.map((key) => (
          <label key={key} className="field">
            {names[key]}
            <input
              name="timing"
              inputMode="numeric"
              value={timing[key]}
              onChange={(e) => update(key, normalizeInput(e.target.value))}
            />
          </label>
        ))}
      {!reading && (
        <label className="field">
          Reply ID
          <input
            name="replyId"
            value={responseId}
            placeholder="Any"
            aria-invalid={idInvalid}
            onChange={(e) => onResponseId(e.target.value)}
          />
        </label>
      )}
      <label className="field">
        Timeout (ms)
        <input
          name="timeout"
          inputMode="numeric"
          value={timeout}
          aria-invalid={timeoutInvalid}
          onChange={(e) => onTimeout(normalizeInput(e.target.value))}
        />
      </label>
      <label className="field expected">
        <span>
          {reading ? "Expected raw data" : "Expected response"}{" "}
          <small>Optional · ?? matches one byte</small>
        </span>
        <textarea
          {...input}
          name="expected"
          rows={1}
          value={expected}
          spellCheck={false}
          aria-label="Expected response"
          aria-invalid={invalid}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          placeholder={format === "hex" ? "01 ?? FF" : "1 ?? 255"}
          onChange={(e) => onExpected(e.target.value)}
        />
      </label>
    </fieldset>
  );
}
