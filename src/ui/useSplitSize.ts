import { useCallback, useState } from "react";

export function usePaneBounds() {
  const [bounds, setBounds] = useState({ width: 0, height: 0 });

  const ref = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setBounds({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return { ref, ...bounds };
}

// Keep the user's preference even when the available space temporarily shrinks.
export function useSplitSize(key: string, initial: number) {
  const [size, setSize] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(key));
      if (Number.isFinite(saved) && saved > 0) return saved;
    } catch {
      /* Storage is optional. */
    }
    return initial;
  });

  function update(next: number, commit: boolean) {
    setSize(next);
    if (commit) {
      try {
        localStorage.setItem(key, String(next));
      } catch {
        /* The in-memory size still works. */
      }
    }
  }

  return { size, update, reset: () => update(initial, true) };
}
