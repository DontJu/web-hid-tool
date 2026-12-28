export type Format = "hex" | "dec";

// Fold full-width keyboard input only. NFKC would also turn e.g. ² into a valid byte.
export function normalizeInput(input: string): string {
  return input.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

function tokenize(input: string, format: Format, separator: string) {
  let text = normalizeInput(input).trim();
  if (!text) return [];
  if ((text.startsWith("[") && text.endsWith("]")) || (text.startsWith("{") && text.endsWith("}"))) {
    text = text.slice(1, -1);
  }
  if (separator && separator !== "-") text = text.replaceAll(separator, " ");
  if (format === "hex" || separator === "-") {
    text = text.replace(/(?<=[\da-f?])-(?=[\da-f?])/gi, " ");
  }
  if (format === "hex") text = text.replace(/\\x/gi, " 0x");
  const tokens = text.split(/[\s,;:|、]+/).filter(Boolean);
  if (!tokens.length) throw new Error("Enter at least one byte.");
  return tokens;
}

export function parseInputToBytes(input: string, format: Format, separator = " "): Uint8Array {
  const tokens = tokenize(input, format, separator);
  const bytes: number[] = [];
  for (const [index, token] of tokens.entries()) {
    const position = `Value ${index + 1}`;
    if (format === "dec") {
      if (!/^\d+$/.test(token) || Number(token) > 255) {
        throw new Error(`${position} must be a whole number from 0 to 255.`);
      }
      bytes.push(Number(token));
      continue;
    }
    const hex = token.replace(/^0x/i, "");
    if (!/^[\da-f]+$/i.test(hex)) throw new Error(`${position} is not valid hex.`);
    if (hex.length === 1 && token.length === 3) {
      bytes.push(parseInt(hex, 16));
      continue;
    }
    if (hex.length % 2) throw new Error(`${position} needs another hex digit.`);
    for (let i = 0; i < hex.length; i += 2) {
      bytes.push(parseInt(hex.slice(i, i + 2), 16));
    }
  }
  return Uint8Array.from(bytes);
}

export function parsePattern(input: string, format: Format, separator = " "): (number | null)[] {
  const tokens = tokenize(input, format, separator === "?" ? " " : separator);
  const pattern: (number | null)[] = [];
  for (const token of tokens) {
    if (token === "??") pattern.push(null);
    else if (format === "hex" && token.includes("?")) {
      const hex = token.replace(/^0x/i, "");
      if (!/^(?:[a-f\d]{2}|\?\?)+$/i.test(hex)) throw new Error("Use ?? for one complete byte.");
      for (let i = 0; i < hex.length; i += 2) {
        const byte = hex.slice(i, i + 2);
        pattern.push(byte === "??" ? null : parseInt(byte, 16));
      }
    } else {
      for (const byte of parseInputToBytes(token, format)) pattern.push(byte);
    }
  }
  return pattern;
}

export function formatPattern(pattern: (number | null)[], format: Format, separator = " ") {
  return pattern
    .map((byte) => (byte === null ? "??" : formatByte(byte, format)))
    .join(separator === "?" ? " " : separator);
}

export function isValidSeparator(separator: string): boolean {
  return /^[ \t\n,;:|/_#*$!~^%&=@?-]$/.test(separator);
}

export function formatByte(byte: number, format: Format) {
  return format === "hex" ? byte.toString(16).toUpperCase().padStart(2, "0") : String(byte);
}

export function bytesToFormatString(bytes: Uint8Array, format: Format, separator = " ") {
  return Array.from(bytes, (byte) => formatByte(byte, format)).join(separator);
}

export function parseReportId(input: string, format: Format): number {
  const value = normalizeInput(input).trim();
  if (format === "hex" && /^(?:0x)?[0-9a-f]{1,2}$/i.test(value)) return parseInt(value, 16);
  if (format === "dec" && /^\d+$/.test(value) && Number(value) <= 255) return Number(value);
  throw new Error(format === "hex" ? "Use a report ID from 00 to FF." : "Use a report ID from 0 to 255.");
}
