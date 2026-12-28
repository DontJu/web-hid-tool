import { expect, test, type Page } from "@playwright/test";

async function launch(page: Page) {
  await page.addInitScript(() => {
    const device = new EventTarget();
    const sent: number[][] = [];
    const control = { sent, reply: "echo" };
    Object.assign(window, { control });
    Object.assign(device, {
      vendorId: 0x1234,
      productId: 0x5678,
      productName: "Test keyboard",
      opened: false,
      collections: [{ usagePage: 1, usage: 6, outputReports: [{ reportId: 26 }] }],
      async open() {
        Object.assign(device, { opened: true });
      },
      async close() {
        Object.assign(device, { opened: false });
      },
      async sendReport(id: number, data: Uint8Array) {
        sent.push([id, ...data]);
        if (control.reply === "silent") return;
        const event = Object.assign(new Event("inputreport"), {
          reportId: id,
          data: new DataView(data.buffer, data.byteOffset, data.byteLength),
        });
        device.dispatchEvent(event);
      },
    });
    Object.defineProperty(navigator, "hid", {
      value: Object.assign(new EventTarget(), {
        async getDevices() {
          return [device];
        },
        async requestDevice() {
          return [device];
        },
      }),
    });
  });
  await page.goto("/");
}

declare global {
  interface Window {
    control: { sent: number[][]; reply: string };
  }
}

const sent = (page: Page) => page.evaluate(() => window.control.sent);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const editor = (page: Page) => page.getByLabel("Input", { exact: true });
async function connect(page: Page) {
  await launch(page);
  await button(page, "Connect device").click();
  await expect(page.getByRole("heading", { name: "Test keyboard" })).toBeVisible();
}

test("pasted arrays and keyboard send preserve the exact HID report", async ({ page }) => {
  await connect(page);
  await page.getByLabel("Report ID", { exact: true }).fill("0x1a");
  await editor(page).fill("[0x00, 0x0A, 0xFF]");
  await editor(page).press("Control+Enter");
  await expect.poll(() => sent(page)).toEqual([[26, 0, 10, 255]]);
  await expect(page.getByText("00 0A FF", { exact: true }).last()).toBeVisible();
});

test("loop checks synchronous replies and handles a mismatch, timeout and manual stop", async ({
  page,
}) => {
  await connect(page);
  await editor(page).fill("0102ff");
  await page.getByRole("switch", { name: "Loop" }).click();
  await page.getByLabel("Count", { exact: true }).fill("2");
  await page.getByLabel("Interval (ms)").fill("100");
  const expected = page.getByLabel("Expected response", { exact: true });
  await expected.fill("0x01,0x02,0xff");
  const start = button(page, "Start loop");
  await start.click();
  await expect(page.getByText("Loop completed · 2 reports")).toBeVisible();
  expect(await sent(page)).toEqual([
    [0, 1, 2, 255],
    [0, 1, 2, 255],
  ]);
  await expected.fill("02");
  await start.click();
  await expect(page.getByText(/Response mismatch/)).toBeVisible();
  await page.evaluate(() => {
    window.control.reply = "silent";
  });
  await start.click();
  await expect(page.getByText(/No response/)).toBeVisible();
  await page.getByLabel("Interval (ms)").fill("1500");
  await start.click();
  await button(page, "Stop").click();
  await expect(page.getByText(/Loop stopped/)).toBeVisible();
  expect(await sent(page)).toHaveLength(5);
});

const formatButton = (page: Page, scope: string, name: string) =>
  page.getByRole("group", { name: scope + " format" }).getByRole("button", { name });

test("hex editing preserves the caret, selection replacement and browser undo", async ({ page }) => {
  await launch(page);
  const field = editor(page);
  await field.pressSequentially("aabbCC");
  await expect(page.getByText("AA BB CC", { exact: true })).toBeVisible();
  await button(page, "Format").click();
  await expect(field).toHaveValue("AA BB CC");
  await field.evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(3, 3));
  await field.press("Backspace");
  await expect(field).toHaveValue("AABB CC");
  expect(await field.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(2);
  await field.press("ControlOrMeta+z");
  await expect(field).toHaveValue("AA BB CC");
  await field.evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(3, 5));
  await field.pressSequentially("ff");
  await expect(field).toHaveValue("AA ff CC");
  expect(await field.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(5);
  await field.press("Delete");
  await expect(field).toHaveValue("AA ffCC");
});

test("format and separator changes keep ID, payload, and expected bytes in sync", async ({ page }) => {
  await connect(page);
  await page.getByLabel("Report ID", { exact: true }).fill("F");
  await editor(page).fill("0x00,0x0A,0xFF");
  await page.getByRole("switch", { name: "Loop" }).click();
  const expected = page.getByLabel("Expected response", { exact: true });
  await expected.fill("000aff");
  await formatButton(page, "Send", "Dec").click();
  await expect(editor(page)).toHaveValue("0 10 255");
  await expect(expected).toHaveValue("0 10 255");
  await expect(page.getByLabel("Report ID", { exact: true })).toHaveValue("15");
  await page.getByLabel("Send separator").selectOption("custom");
  await page.getByLabel("Send custom separator").fill("/");
  await expect(expected).toHaveValue("0/10/255");
  await formatButton(page, "Send", "Hex").click();
  await expect(editor(page)).toHaveValue("00/0A/FF");
  await page.getByLabel("Count", { exact: true }).fill("1");
  await button(page, "Start loop").click();
  await expect.poll(() => sent(page)).toEqual([[15, 0, 10, 255]]);
});

test("invalid or partial input is kept intact, cannot send and cannot be reinterpreted", async ({
  page,
}) => {
  await connect(page);
  await editor(page).fill("00 FF A");
  await formatButton(page, "Send", "Dec").click();
  await expect(editor(page)).toHaveValue("00 FF A");
  await expect(button(page, "Send")).toBeDisabled();
  await editor(page).fill("00ff");
  await formatButton(page, "Send", "Dec").click();
  for (const invalid of ["256", "3A", "-1", "10.1", "1e3", "1 2 B"]) {
    await editor(page).fill(invalid);
    await editor(page).press("Control+Enter");
    await expect(button(page, "Send")).toBeDisabled();
    await expect(editor(page)).toHaveValue(invalid);
  }
  await editor(page).fill("12 34");
  await page.getByLabel("Report ID", { exact: true }).fill("999");
  await expect(button(page, "Send")).toBeDisabled();
  expect(await sent(page)).toEqual([]);
});

test("typing an ID replaces the initial value, and IME confirmation does not send", async ({ page }) => {
  await connect(page);
  const id = page.getByLabel("Report ID", { exact: true });
  await id.click();
  await id.pressSequentially("2a");
  await expect(id).toHaveValue("2a");
  await editor(page).focus();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.imeSetComposition", { text: "００ ＡＦ", selectionStart: 5, selectionEnd: 5 });
  await expect(button(page, "Send")).toBeDisabled();
  await client.send("Input.insertText", { text: "００，ＡＦ" });
  await expect(editor(page)).toHaveValue("００，ＡＦ");
  expect(await sent(page)).toEqual([]);
  await editor(page).press("Meta+Enter");
  await expect.poll(() => sent(page)).toEqual([[42, 0, 175]]);
});

test("tall screens stack full-width panels, short ones give the left log more space", async ({
  page,
}) => {
  await launch(page);
  for (const [width, height] of [
    [1440, 960],
    [1280, 720],
    [390, 844],
    [320, 640],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    const log = await page.getByRole("region", { name: "Receive log" }).boundingBox();
    const send = await page.getByRole("region", { name: "Send report" }).boundingBox();
    if (!log || !send) throw new Error("Both panels must be visible");
    if (width >= 860 && height < 850) {
      expect(log.x + log.width).toBeLessThan(send.x);
      expect(log.width).toBeGreaterThan(send.width);
    } else {
      expect(log.y + log.height).toBeLessThan(send.y);
      expect(log.width).toBeGreaterThan(width * 0.9);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("long reports wrap inside the log and expanding either panel preserves the draft", async ({
  page,
}) => {
  await connect(page);
  const data = "00 11 22 FF ".repeat(128).trim();
  await editor(page).fill(data);
  await button(page, "Send").click();
  const line = page.getByRole("region", { name: "Receive log" }).locator("code").first();
  await expect(line).toHaveText(data);
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
    [375, 760],
  ]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(
      await line.evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientHeight > 40),
    ).toBeTruthy();
    await button(page, "Expand receive log").click();
    await expect(editor(page)).not.toBeVisible();
    await expect(line).toHaveText(data);
    await page.keyboard.press("Escape");
    await button(page, "Expand send report").click();
    await expect(editor(page)).toHaveValue(data);
    await button(page, "Restore layout").click();
  }
  await formatButton(page, "Receive", "Dec").click();
  await expect(line).toHaveText("0 17 34 255 ".repeat(128).trim());
  await button(page, "Clear").click();
  await expect(page.getByText("Waiting for data")).toBeVisible();
});

test("clipboard paste replaces a selection, multiline input can be copied back", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await connect(page);
  await editor(page).fill("01 02 FF");
  await editor(page).evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(3, 5));
  await page.evaluate(() => navigator.clipboard.writeText("0xAA,\n0xBB"));
  await button(page, "Paste").click();
  await expect(editor(page)).toHaveValue("01 0xAA,\n0xBB FF");
  await button(page, "Send").click();
  await button(page, "Copy log").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("01 AA BB FF");
  await button(page, "Clear data").click();
  await editor(page).press("ControlOrMeta+v");
  await expect(editor(page)).toHaveValue("01 AA BB FF");
});

test("filter authorized devices, inspect reports, receive before sending and disconnect", async ({
  page,
}) => {
  await launch(page);
  const select = page.getByRole("combobox", { name: "Select device" });
  await select.fill("1234");
  await page.getByRole("option", { name: /Test keyboard/ }).click();
  await button(page, "Details").click();
  await expect(page.getByRole("cell", { name: "26", exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const [device] = await navigator.hid.getDevices();
    const view = new DataView(Uint8Array.of(0xff, 3, 9, 0xff).buffer, 1, 2);
    device.dispatchEvent(Object.assign(new Event("inputreport"), { data: view, reportId: 7 }));
  });
  await expect(page.getByText("03 09", { exact: true })).toBeVisible();
  expect(await sent(page)).toEqual([]);
  await button(page, "Disconnect").click();
  await expect(button(page, "Send")).toBeDisabled();
  await expect(button(page, "Connect device")).toBeEnabled();
});

test("a burst of large reports stays in a scrollable log and leaves Send on screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await connect(page);
  await page.evaluate(async () => {
    const [device] = await navigator.hid.getDevices();
    for (let reportId = 0; reportId < 100; reportId++) {
      const data = new DataView(new Uint8Array(128).fill(reportId).buffer);
      device.dispatchEvent(Object.assign(new Event("inputreport"), { data, reportId }));
    }
  });
  const log = page.getByLabel("Received reports");
  await expect(log.locator("code")).toHaveCount(100);
  await expect(log.locator("code").last()).toBeInViewport();
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [900, 682],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(button(page, "Send")).toBeInViewport({ ratio: 1, timeout: 1000 });
    expect(await log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  }
  await button(page, "Expand receive log").click();
  await expect(button(page, "Restore layout")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(683);
});

test("disconnect aborts an active loop without changing the formatted report", async ({ page }) => {
  await connect(page);
  await editor(page).fill("0x42");
  await page.getByRole("switch", { name: "Loop" }).click();
  await expect(editor(page)).toHaveValue("42");
  await page.getByLabel("Interval (ms)").fill("500");
  await button(page, "Start loop").click();
  await expect.poll(() => sent(page)).toEqual([[0, 66]]);
  await page.evaluate(async () => {
    const [device] = await navigator.hid.getDevices();
    navigator.hid.dispatchEvent(Object.assign(new Event("disconnect"), { device }));
  });
  await expect(page.getByRole("alert")).toContainText("disconnected");
  await expect(button(page, "Start loop")).toBeDisabled();
  await expect(editor(page)).toHaveValue("42");
  await page.waitForTimeout(550);
  expect(await sent(page)).toEqual([[0, 66]]);
});

test("the input guide, keyboard dialog and theme are keyboard accessible", async ({ page }) => {
  await launch(page);
  await button(page, "Input guide").click();
  await expect(page.getByRole("dialog")).toContainText("0xFF");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(page, "Keyboard shortcuts").click();
  await expect(page.getByRole("dialog")).toContainText("Enter");
  await button(page, "Close").click();
  await button(page, "Use dark theme").click();
  await page.reload();
  await expect(button(page, "Use light theme")).toBeVisible();
});

test("timing recalculates the third field and rejects an invalid interval", async ({ page }) => {
  await connect(page);
  await page.getByRole("switch", { name: "Loop" }).click();
  const count = page.getByLabel("Count", { exact: true });
  const interval = page.getByLabel("Interval (ms)");
  const duration = page.getByLabel("Duration (ms)");
  await count.fill("4");
  await interval.fill("２００");
  await expect(duration).toHaveValue("800");
  await duration.fill("1000");
  await expect(count).toHaveValue("5");
  await count.fill("10");
  await expect(interval).toHaveValue("100");
  for (const value of ["0", "", "-1", "10.5", "abc", "2147483648"]) {
    await interval.fill(value);
    await expect(button(page, "Start loop")).toBeDisabled();
  }
});

test("no WebHID and denied access both leave the editor usable", async ({ page }) => {
  await page.addInitScript(() => {
    if (location.search === "?unsupported") {
      Reflect.deleteProperty(Navigator.prototype, "hid");
      return;
    }
    const denied = () => Promise.reject(new DOMException("No permission", "NotAllowedError"));
    Object.defineProperty(navigator, "hid", {
      value: Object.assign(new EventTarget(), { getDevices: denied, requestDevice: denied }),
    });
  });
  await page.goto("/?unsupported");
  await expect(button(page, "Connect device")).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("unavailable");
  await editor(page).fill("FF");
  await page.goto("/");
  await button(page, "Connect device").click();
  await expect(page.getByRole("alert")).toContainText("permissions");
  await expect(editor(page)).toBeEditable();
});

test("finishing compact hex input groups complete bytes but leaves incomplete text untouched", async ({
  page,
}) => {
  await launch(page);
  await editor(page).fill("000Aff");
  await editor(page).press("Tab");
  await expect(editor(page)).toHaveValue("00 0A FF");
  await editor(page).fill("000Af");
  await editor(page).press("Tab");
  await expect(editor(page)).toHaveValue("000Af");
  await expect(page.getByText(/needs another hex digit/)).toBeVisible();
});

test("Escape stops a loop even while the receive log is expanded", async ({ page }) => {
  await connect(page);
  await editor(page).fill("ff");
  await page.getByRole("switch", { name: "Loop" }).click();
  await page.getByLabel("Interval (ms)").fill("1000");
  await button(page, "Start loop").click();
  await button(page, "Expand receive log").click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Loop stopped")).toBeVisible({ timeout: 750 });
  expect(await sent(page)).toEqual([[0, 255]]);
});

test("compact hex can be copied without delimiters and never merges decimal bytes", async ({ page }) => {
  await connect(page);
  await editor(page).fill("01 02 FF");
  await page.getByLabel("Send separator").selectOption({ label: "None" });
  await expect(editor(page)).toHaveValue("0102FF");
  await formatButton(page, "Send", "Dec").click();
  await expect(editor(page)).toHaveValue("1 2 255");
  await button(page, "Send").click();
  await page.getByLabel("Receive separator").selectOption({ label: "None" });
  await expect(page.getByRole("region", { name: "Receive log" }).locator("code")).toHaveText("0102FF");
  await formatButton(page, "Receive", "Dec").click();
  await expect(page.getByRole("region", { name: "Receive log" }).locator("code")).toHaveText("1 2 255");
});

test("typing a partial byte keeps the last preview until blur, without moving the editor", async ({
  page,
}) => {
  await connect(page);
  const input = editor(page);
  const preview = page.getByRole("region", { name: "Preview" });
  const send = button(page, "Send");
  await input.focus();
  await page.evaluate(() => document.fonts.ready);
  const bounds = () => Promise.all([input.boundingBox(), preview.boundingBox(), send.boundingBox()]);
  const original = await bounds();
  await input.pressSequentially("01");
  await expect(preview).toHaveText("01");
  await input.press("f");
  await expect(page.getByText(/needs another hex digit/)).toHaveCount(0);
  await expect(input).toHaveAttribute("aria-invalid", "false");
  await expect(preview).toHaveText("01");
  await expect(send).toBeDisabled();
  await input.press("Control+Enter");
  expect(await sent(page)).toEqual([]);
  expect(await bounds()).toEqual(original);
  await input.press("Tab");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/needs another hex digit/)).toBeVisible();
  expect(await bounds()).toEqual(original);
  await input.focus();
  await expect(page.getByText(/needs another hex digit/)).toHaveCount(0);
  await input.press("End");
  await input.press("f");
  await expect(preview).toHaveText("01 FF");
  await expect(send).toBeEnabled();
  await input.blur();
  await expect(preview).toHaveText("01 FF");
  expect(await bounds()).toEqual(original);
});

test("the full preview stays in its own scroll area for formatted data and clears with Input", async ({
  page,
}) => {
  await launch(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const preview = page.getByRole("region", { name: "Preview" });
  const data = "01 02 03 FF ".repeat(128).trim();
  const height = await preview.evaluate((el) => el.clientHeight);
  await editor(page).fill(data);
  await expect(preview).toHaveText(data);
  expect(await preview.evaluate((el) => el.clientHeight)).toBe(height);
  expect(await preview.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await button(page, "Clear data").click();
  await expect(preview).toHaveText("—");
  await editor(page).fill("G");
  await expect(preview).toHaveText("—");
  await editor(page).blur();
  await expect(preview).toContainText("not valid hex");
});

test("decimal, ID and loop errors wait for blur and never enable invalid sends", async ({ page }) => {
  await connect(page);
  const preview = page.getByRole("region", { name: "Preview" });
  await formatButton(page, "Send", "Dec").click();
  await editor(page).fill("1 255");
  await editor(page).fill("1 256");
  await expect(preview).toHaveText("1 255");
  await expect(button(page, "Send")).toBeDisabled();
  await editor(page).blur();
  await expect(preview).toContainText("whole number");
  await editor(page).fill("1 2");
  const id = page.getByLabel("Report ID", { exact: true });
  await id.fill("256");
  await expect(id).toHaveAttribute("aria-invalid", "false");
  await expect(button(page, "Send")).toBeDisabled();
  await id.blur();
  await expect(id).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/Use a report ID/)).toBeVisible();
  await id.fill("1");
  await page.getByRole("switch", { name: "Loop" }).click();
  const expected = page.getByLabel("Expected response", { exact: true });
  await expected.fill("bad");
  await expect(expected).toHaveAttribute("aria-invalid", "false");
  await expect(button(page, "Start loop")).toBeDisabled();
  await expected.blur();
  await expect(expected).toHaveAttribute("aria-invalid", "true");
  await expected.fill("1 2");
  const interval = page.getByLabel("Interval (ms)");
  await interval.fill("");
  await expect(page.getByText(/Enter a positive count/)).toHaveCount(0);
  await interval.blur();
  await expect(page.getByText(/Enter a positive count/)).toBeVisible();
  await expect(preview).toHaveText("1 2");
  expect(await sent(page)).toEqual([]);
});

test("mixed grouped and continuous hex formats after a pause and on blur", async ({ page }) => {
  await launch(page);
  const field = editor(page);
  const prefix = "01 02 01 00 22 98 82 73 66 47 83 84 85 9A 81 72 37 18 34 54 ";
  const original = prefix + "2512312333444aa4";
  const grouped = prefix + "25 12 31 23 33 44 4A A4";
  await field.fill(original);
  await expect(field).toHaveValue(grouped, { timeout: 2000 });
  await expect(field).toBeFocused();
  await field.pressSequentially("1b");
  await field.blur();
  await expect(field).toHaveValue(grouped + " 1B");
  await field.fill("01 02 03ffe");
  await field.blur();
  await expect(field).toHaveValue("01 02 03ffe");
});

test("preview height can be dragged, remembered, adjusted by keyboard and reset", async ({ page }) => {
  await launch(page);
  const preview = page.getByRole("region", { name: "Preview" });
  const grip = page.getByRole("separator", { name: "Resize preview" });
  const height = () => preview.evaluate((el) => el.clientHeight);
  const initial = await height();
  expect(initial).toBeGreaterThanOrEqual(80);
  await editor(page).fill("01 02 03 FF ".repeat(128).trim());
  const bounds = await grip.boundingBox();
  if (!bounds) throw new Error("Preview grip must be visible");
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 75, { steps: 6 });
  await page.mouse.up();
  expect(await height()).toBe(initial + 75);
  await page.reload();
  expect(await height()).toBe(initial + 75);
  await grip.press("ArrowDown");
  expect(await height()).toBe(initial + 55);
  await grip.dblclick();
  expect(await height()).toBe(initial);
});

test("both separator lists show their symbols and apply the selected delimiter", async ({ page }) => {
  await connect(page);
  for (const scope of ["Send", "Receive"]) {
    const select = page.getByLabel(scope + " separator", { exact: true });
    for (const [separator, glyph] of [
      [" ", "␣"],
      [",", ","],
      [":", ":"],
      ["-", "-"],
      ["|", "|"],
      [";", ";"],
      ["\t", "⇥"],
      ["\n", "↵"],
    ]) {
      await select.selectOption({ value: separator });
      await expect(select.locator("option:checked")).toContainText(glyph);
    }
    await select.selectOption({ value: "|" });
  }
  await editor(page).fill("00 0aff");
  await expect(editor(page)).toHaveValue("00|0A|FF");
  await button(page, "Send").click();
  await expect(page.getByRole("region", { name: "Receive log" }).locator("code")).toHaveText("00|0A|FF");
});

test("idle formatting respects undo, an in-progress selection, and the middle of a report", async ({
  page,
}) => {
  await launch(page);
  const field = editor(page);
  await field.pressSequentially("00ff");
  await expect(field).toHaveValue("00 FF");
  await field.press("ControlOrMeta+z");
  await expect(field).toHaveValue("00ff");
  await page.waitForTimeout(900);
  await expect(field).toHaveValue("00ff");
  await field.fill("11223344");
  await field.evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(1, 5));
  await page.waitForTimeout(900);
  await expect(field).toHaveValue("11223344");
  await field.evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(4, 4));
  await field.pressSequentially("55");
  await page.waitForTimeout(900);
  await expect(field).toHaveValue("1122553344");
  expect(await field.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(6);
  await field.blur();
  await expect(field).toHaveValue("11 22 55 33 44");
});

test("idle formatting waits for IME confirmation and a second prefixed digit", async ({ page }) => {
  await launch(page);
  const field = editor(page);
  await field.focus();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.imeSetComposition", { text: "０１０２", selectionStart: 4, selectionEnd: 4 });
  await page.waitForTimeout(900);
  await expect(field).toHaveValue("０１０２");
  await client.send("Input.insertText", { text: "０１０２" });
  await expect(field).toHaveValue("01 02");
  await field.fill("0x0");
  await page.waitForTimeout(900);
  await expect(field).toHaveValue("0x0");
  await field.press("1");
  await expect(field).toHaveValue("01");
});

test("decimal delimiters survive a pause and loop responses use the chosen separator", async ({
  page,
}) => {
  await launch(page);
  const field = editor(page);
  await formatButton(page, "Send", "Dec").click();
  await field.fill("1 2 ");
  await page.waitForTimeout(900);
  await expect(field).toHaveValue("1 2 ");
  await field.pressSequentially("255");
  await formatButton(page, "Send", "Hex").click();
  await page.getByLabel("Send separator").selectOption({ value: ":" });
  await page.getByRole("switch", { name: "Loop" }).click();
  const expected = page.getByLabel("Expected response", { exact: true });
  await expected.fill("01 02af00");
  await expect(expected).toHaveValue("01:02:AF:00");
  await expect(field).toHaveValue("01:02:FF");
});

const panels = (page: Page) =>
  Promise.all(
    ["Receive log", "Send report"].map((name) => page.getByRole("region", { name }).boundingBox()),
  );

async function dragBar(page: Page, name: string, dx: number, dy: number) {
  const bar = page.getByRole("separator", { name });
  await bar.scrollIntoViewIfNeeded();
  const bounds = await bar.boundingBox();
  if (!bounds) throw new Error("Missing divider: " + name);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

test("resizing Preview only redistributes space inside Send, including at both limits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await launch(page);
  await page.evaluate(() => document.fonts.ready);
  const inner = page.getByRole("separator", { name: "Resize preview" });
  const preview = page.getByRole("region", { name: "Preview" });
  const original = await panels(page);
  const size = (el: HTMLElement | SVGElement) => el.clientHeight;
  const initialInput = await editor(page).evaluate(size);
  const initialPreview = await preview.evaluate(size);
  await dragBar(page, "Resize preview", 0, -30);
  expect(await panels(page)).toEqual(original);
  expect(await preview.evaluate(size)).toBe(initialPreview + 30);
  expect(await editor(page).evaluate(size)).toBe(initialInput - 30);
  for (const key of ["End", "Home"]) {
    await inner.press(key);
    expect(await panels(page)).toEqual(original);
    expect(await editor(page).evaluate(size)).toBeGreaterThanOrEqual(40);
    expect(await preview.evaluate(size)).toBeGreaterThanOrEqual(40);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test("Receive and Send share a draggable divider with independent stacked and side-by-side positions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await launch(page);
  const divider = page.getByRole("separator", { name: "Resize receive and send" });
  const receive = page.getByRole("region", { name: "Receive log" });
  const sender = page.getByRole("region", { name: "Send report" });
  const size = (axis: "width" | "height") =>
    Promise.all(
      [receive, sender].map((panel) =>
        panel.evaluate((el, key) => el.getBoundingClientRect()[key], axis),
      ),
    );
  await expect(divider).toHaveAttribute("aria-orientation", "horizontal");
  const stacked = await size("height");
  await dragBar(page, "Resize receive and send", 0, -70);
  const taller = await size("height");
  expect(taller[0]).toBeCloseTo(stacked[0] - 70, 1);
  expect(taller[1]).toBeCloseTo(stacked[1] + 70, 1);
  await dragBar(page, "Resize preview", 0, -60);
  expect(await size("height")).toEqual(taller);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(divider).toHaveAttribute("aria-orientation", "vertical");
  const side = await size("width");
  await dragBar(page, "Resize receive and send", -90, 0);
  const wider = await size("width");
  expect(wider[0]).toBeCloseTo(side[0] - 90, 1);
  expect(wider[1]).toBeCloseTo(side[1] + 90, 1);
  const before = await panels(page);
  await page.getByRole("separator", { name: "Resize preview" }).press("End");
  expect(await panels(page)).toEqual(before);
  await page.reload();
  await expect.poll(() => size("width")).toEqual(wider);
  await divider.press("ArrowRight");
  expect((await size("width"))[0]).toBeCloseTo(wider[0] + 20, 1);
  await divider.dblclick();
  expect(await size("width")).toEqual(side);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect.poll(() => size("height")).toEqual(taller);
  await button(page, "Expand send report").click();
  await expect(divider).toBeHidden();
  await button(page, "Restore layout").click();
  await expect.poll(() => size("height")).toEqual(taller);
  await divider.press("Enter");
  expect(await size("height")).toEqual(stacked);
});

test("panel limits keep the whole workspace in use and leave only the data scrollable", async ({
  page,
}) => {
  await launch(page);
  const bar = page.getByRole("separator", { name: "Resize receive and send" });
  const workspace = page.locator(".console-grid");
  for (const [width, height] of [
    [1440, 900],
    [860, 720],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    const stacked = width < 860 || height >= 850;
    await expect(bar).toHaveAttribute("aria-orientation", stacked ? "horizontal" : "vertical");
    for (const key of ["Enter", "Home", "End"]) {
      await bar.press(key);
      const [recv, send] = await panels(page);
      const available = await workspace.boundingBox();
      const gap = await bar.boundingBox();
      if (!recv || !send || !available || !gap) throw new Error("Missing panel");
      const axis = stacked ? "height" : "width";
      expect(recv[axis] + send[axis] + gap[axis]).toBeCloseTo(available[axis], 1);
      for (const name of ["Receive log", "Send report"]) {
        const panel = page.getByRole("region", { name });
        await expect
          .poll(
            () =>
              panel.evaluate((el) =>
                Math.max(el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight),
              ),
            { timeout: 500 },
          )
          .toBe(0);
      }
    }
  }
});
