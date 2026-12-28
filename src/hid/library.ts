import { operations, type Command } from "./commands.ts";

export interface Step {
  name: string;
  command: Command;
}

export interface Library {
  version: 1;
  commands: Step[];
  queue: string[];
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function byte(value: unknown) {
  return integer(value, 0, 255);
}

function validCommand(value: unknown): value is Command {
  if (!object(value)) return false;
  return (
    typeof value.operation === "string" &&
    Object.hasOwn(operations, value.operation) &&
    byte(value.reportId) &&
    Array.isArray(value.data) &&
    value.data.every(byte) &&
    integer(value.count, 1, Number.MAX_SAFE_INTEGER) &&
    integer(value.intervalMs, value.count === 1 ? 0 : 1, 2147483647) &&
    integer(value.timeoutMs, 1, 2147483647) &&
    (value.responseId === null || byte(value.responseId)) &&
    Array.isArray(value.expected) &&
    value.expected.every((b) => b === null || byte(b)) &&
    (value.operation !== "feature-read" || (!value.data.length && value.responseId === null))
  );
}

export function parseLibrary(text: string): Library {
  const file: unknown = JSON.parse(text);
  if (
    !object(file) ||
    file.version !== 1 ||
    !Array.isArray(file.commands) ||
    !Array.isArray(file.queue)
  ) {
    throw new Error("Select a version 1 HID command library.");
  }
  const names = new Set<string>();
  const commands: Step[] = file.commands.map((item: unknown, index: number) => {
    if (
      !object(item) ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      !validCommand(item.command)
    ) {
      throw new Error("Invalid command at position " + (index + 1) + ".");
    }
    const name = item.name.trim();
    if (names.has(name)) throw new Error("Duplicate command name: " + name);
    names.add(name);
    return { name, command: item.command };
  });
  if (!file.queue.every((name) => typeof name === "string" && names.has(name))) {
    throw new Error("The queue references an unknown command.");
  }
  return { version: 1, commands, queue: file.queue };
}
