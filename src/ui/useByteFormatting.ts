import { useEffect, useRef, type FormEvent } from "react";
import { normalizeInput } from "@/utils/ByteArrayToStringUtils";

const pauseMs = 700;

export function useByteFormatting(
  draft: string,
  formatted: string | null,
  composing: boolean,
  setValue: (value: string) => void,
) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const skipPause = useRef(false);

  useEffect(() => {
    const field = ref.current;
    if (!field || !formatted || formatted === draft || composing || skipPause.current) return;
    // Leave trailing delimiters and a single prefixed digit alone until the user finishes.
    const tail = normalizeInput(draft.slice(-3));
    if (!/[0-9a-f\]}]$/i.test(tail) || /^[0\\]x[0-9a-f]$/i.test(tail)) return;

    const timer = window.setTimeout(() => {
      if (
        field !== document.activeElement ||
        field.readOnly ||
        field.value !== draft ||
        field.selectionStart !== draft.length ||
        field.selectionEnd !== draft.length
      )
        return;

      // Replacing just the changed suffix as a browser edit keeps Ctrl/Cmd+Z working.
      let start = 0;
      while (start < draft.length && draft[start] === formatted[start]) start++;
      field.setSelectionRange(start, draft.length);
      const suffix = formatted.slice(start);
      if (!document.execCommand?.("insertText", false, suffix)) {
        field.setRangeText(suffix, start, draft.length, "end");
        setValue(formatted);
      }
    }, pauseMs);
    return () => window.clearTimeout(timer);
  }, [draft, formatted, composing, setValue]);

  function onInput(event: FormEvent<HTMLTextAreaElement>) {
    const action = (event.nativeEvent as InputEvent).inputType;
    skipPause.current = action?.startsWith("history") || action?.startsWith("delete");
  }

  function onBlur() {
    skipPause.current = false;
    if (!composing && formatted && draft !== formatted) setValue(formatted);
  }

  return { ref, onInput, onBlur };
}
