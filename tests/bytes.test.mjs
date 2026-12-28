import assert from "node:assert/strict";
import test from "node:test";
import {
  parseInputToBytes,
  bytesToFormatString,
  isValidSeparator,
  parseReportId,
} from "../src/utils/ByteArrayToStringUtils.ts";

test("a pasted HID dump keeps each byte, including a leading zero", () => {
  for (const text of ["000AFF", "00 0a FF", "[0x00, 0XA, 0xff]", "00：0Ａ，ＦＦ", "\\x00\\x0A\\xFF"]) {
    assert.deepEqual(parseInputToBytes(text, "hex"), Uint8Array.of(0, 10, 255), text);
  }
});

test("rejects incomplete bytes, negative values, decimal overflow and garbage without truncating", () => {
  for (const sample of [
    "A",
    "012",
    "FF 1",
    "0x",
    "01 GG",
    "12Z4",
    "01 -02",
    "[]",
    "...",
    "1²",
    "0x123",
  ]) {
    assert.throws(() => parseInputToBytes(sample, "hex"), Error, sample);
  }
  for (const sample of ["256", "000256", "-1", "1.2", "1e2", "12FF", "12345", "1,-2", "1 2 NaN", ",;"]) {
    assert.throws(() => parseInputToBytes(sample, "dec"), Error, sample);
  }
});

test("each supported delimiter and format round-trips all 256 byte values", () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (const format of ["hex", "dec"]) {
    for (const sep of [" ", ",", ":", "|", ";", "-", "\t", "\n", "/", "_", "#", "*", "$"]) {
      assert.equal(isValidSeparator(sep), true);
      assert.deepEqual(parseInputToBytes(bytesToFormatString(bytes, format, sep), format, sep), bytes);
    }
  }
  for (const sep of ["A", "x", "0", "1", "０", "", "abc", ".", "+"])
    assert.equal(isValidSeparator(sep), false);
  assert.deepEqual(parseInputToBytes("０，1\t0255\n3; 05", "dec"), Uint8Array.of(0, 1, 255, 3, 5));
  assert.deepEqual(parseInputToBytes("00-aa:ff|FE", "hex"), Uint8Array.of(0, 170, 255, 254));
  assert.deepEqual(parseInputToBytes("   ", "hex"), new Uint8Array());
});

test("report ID accepts one byte only, with either base or an explicit hex prefix", () => {
  assert.equal(parseReportId("0xF", "hex"), 15);
  assert.equal(parseReportId("FF", "hex"), 255);
  assert.equal(parseReportId("２５５", "dec"), 255);
  assert.equal(parseReportId("00", "hex"), 0);
  for (const input of ["-1", "256", "1a", "1 2", "", "1.5"])
    assert.throws(() => parseReportId(input, "dec"));
  for (const input of ["100", "FF0", "xyz", "0x", "1 2"])
    assert.throws(() => parseReportId(input, "hex"));
});

test("wildcards are whole bytes in response patterns only", async () => {
  const { parsePattern, formatPattern } = await import("../src/utils/ByteArrayToStringUtils.ts");
  assert.deepEqual(parsePattern("0x0a ?? FF", "hex"), [10, null, 255]);
  assert.deepEqual(parsePattern("01??ff", "hex"), [1, null, 255]);
  assert.deepEqual(parsePattern("1-??-255", "dec", "-"), [1, null, 255]);
  assert.equal(formatPattern([10, null, 255], "dec", "|"), "10|??|255");
  assert.throws(() => parsePattern("AA 1?", "hex"));
  assert.throws(() => parseInputToBytes("AA ??", "hex"));
});
