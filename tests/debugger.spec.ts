import { test, expect, type Page } from "@playwright/test";

declare global {
  interface Window {
    sim: { calls: number[][]; rows: string[]; closed: boolean; mode: string };
  }
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const input = (page: Page) => page.getByLabel("Input", { exact: true });
const op = (page: Page) => page.getByLabel("Report operation");
const id = (page: Page) => page.getByLabel("Report ID", { exact: true });
const calls = (page: Page) => page.evaluate(() => window.sim.calls);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const sim = (window.sim = {
      calls: [] as number[][],
      rows: [] as string[],
      closed: false as boolean,
      mode: "echo",
    });
    const reply = (reportId: number, ...values: number[]) => {
      const data = new DataView(Uint8Array.of(255, ...values, 254).buffer, 1, values.length);
      device.dispatchEvent(Object.assign(new Event("inputreport"), { reportId, data }));
    };
    const device = Object.assign(new EventTarget(), {
      productName: "Debug board",
      vendorId: 1234,
      productId: 2,
      opened: false,
      async open() {
        this.opened = true;
      },
      async close() {
        this.opened = false;
      },
      collections: [
        {
          usagePage: 0xff01,
          usage: 2,
          type: 1,
          outputReports: [
            { reportId: 26, items: [{ reportSize: 8, reportCount: 2, usages: [0xff010002] }] },
          ],
          inputReports: [{ reportId: 7, items: [{ reportSize: 8, reportCount: 2 }] }],
          featureReports: [{ reportId: 5, items: [{ reportSize: 8, reportCount: 3 }] }],
          children: [
            {
              usagePage: 9,
              usage: 3,
              outputReports: [{ reportId: 26, items: [{ reportSize: 8, reportCount: 1 }] }],
            },
          ],
        },
      ],
      async sendReport(reportId: number, bytes: Uint8Array) {
        sim.calls.push([0, reportId, ...bytes]);
        reply(3, 0x77);
        if (sim.mode === "silent") return;
        if (sim.mode === "wrong") reply(7, 0, 0);
        reply(7, 0xaa, 0x44);
      },
      async sendFeatureReport(reportId: number, bytes: Uint8Array) {
        sim.calls.push([1, reportId, ...bytes]);
      },
      async receiveFeatureReport(reportId: number) {
        sim.calls.push([2, reportId]);
        return new DataView(Uint8Array.of(255, reportId, 10, 20, 0, 254).buffer, 1, 4);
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
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async () => ({
        async createWritable() {
          return {
            async write(row: string) {
              if (sim.mode === "disk-error") throw Error("Disk full");
              sim.rows.push(row);
            },
            async close() {
              sim.closed = true;
            },
          };
        },
      }),
    });
  });
  await page.goto("/");
  await button(page, "Connect device").click();
  await expect(page.getByRole("heading", { name: "Debug board" })).toBeVisible();
});

test("descriptor selection shows both ID bases and sends the actual bytes despite a length warning", async ({
  page,
}) => {
  await button(page, "Details").click();
  const row = page.getByRole("row").filter({ hasText: "0x1A" }).first();
  await expect(row.getByRole("cell", { name: "26", exact: true })).toBeVisible();
  await expect(row.getByText("2 B", { exact: true })).toBeVisible();
  await row.getByText("1 item").click();
  await expect(row.getByText(/8 bits × 2/)).toBeVisible();
  await row.getByRole("button", { name: "Use output" }).click();
  await expect(id(page)).toHaveValue("1A");
  await input(page).fill("FE");
  await input(page).blur();
  await expect(page.getByText(/Expected 2 bytes/)).toBeVisible();
  expect(await calls(page)).toEqual([]);
  await button(page, "Send").click();
  await expect.poll(() => calls(page)).toEqual([[0, 26, 254]]);
});

test("Feature write and raw read do not inject or strip the report ID", async ({ page }) => {
  await button(page, "Details").click();
  await button(page, "Use write").click();
  await input(page).fill("01 02 03");
  await button(page, "Write feature").click();
  await op(page).selectOption("feature-read");
  await button(page, "Read feature").click();
  await expect(page.getByLabel("Raw feature data")).toHaveText("05 0A 14 00");
  await op(page).selectOption("output");
  await expect(input(page)).toHaveValue("01 02 03");
  expect(await calls(page)).toEqual([
    [1, 5, 1, 2, 3],
    [2, 5],
  ]);
});

test("reply ID filters heartbeats without hiding them, first matching ID is decisive", async ({
  page,
}) => {
  await button(page, "Details").click();
  await button(page, "Use reply ID").click();
  await expect(page.getByLabel("Reply ID", { exact: true })).toHaveValue("07");
  await page.getByLabel("Expected response", { exact: true }).fill("AA ??");
  await input(page).fill("01 02");
  await button(page, "Send").click();
  await expect(page.getByText("Report sent", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Received reports").locator("code")).toHaveText(["77", "AA 44"]);
  await page.evaluate(() => {
    window.sim.mode = "wrong";
  });
  await button(page, "Send").click();
  await expect(page.getByText(/Response mismatch/)).toBeVisible();
});

test("traffic filters and exports include requests, results, exact device bytes and timestamps", async ({
  page,
}) => {
  await page.getByLabel("Log view").selectOption("traffic");
  await button(page, "Start capture").click();
  await expect(button(page, "Stop capture")).toBeVisible();
  await id(page).fill("1A");
  await input(page).fill("00 12");
  await button(page, "Send").click();
  await expect(page.getByText("Report sent", { exact: true })).toBeVisible();
  await button(page, "Stop capture").click();
  await expect.poll(() => page.evaluate(() => window.sim.closed)).toBe(true);
  const rows = await page.evaluate(() =>
    window.sim.rows
      .join("")
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row)),
  );
  expect(rows.map((row) => row.status)).toEqual(["request", "received", "received", "ok"]);
  expect(rows[0]).toMatchObject({
    operation: "output",
    reportId: 26,
    bytes: [0, 18],
    device: { vendorId: 1234 },
  });
  expect(rows[1].bytes).toEqual([119]);
  expect(Date.parse(rows[0].time)).toBeGreaterThan(0);
  await button(page, "Filter log").click();
  await page.getByLabel("Filter report ID").fill("07");
  await expect(page.getByLabel("Received reports").locator("code")).toHaveText(["AA 44"]);
  const download = page.waitForEvent("download");
  await button(page, "Export log").click();
  const file = await download;
  const text = await (await import("node:fs/promises")).readFile(await file.path(), "utf8");
  expect(JSON.parse(text)).toMatchObject({ reportId: 7, bytes: [170, 68] });
});

test("commands persist, reload as bytes, round-trip JSON, and the queue stops at its first error", async ({
  page,
}) => {
  await id(page).fill("1a");
  await input(page).fill("01 02");
  await button(page, "Commands").click();
  await page.getByLabel("Command name").fill("Ping");
  await button(page, "Save command").click();
  await button(page, "Queue Ping").click();
  await button(page, "Close commands").click();
  await page.getByRole("switch", { name: "Check" }).click();
  await page.getByLabel("Reply ID", { exact: true }).fill("07");
  await page.getByLabel("Expected response", { exact: true }).fill("99 ??");
  await button(page, "Commands").click();
  await page.getByLabel("Command name").fill("Verify");
  await button(page, "Save command").click();
  await button(page, "Queue Verify").click();
  await button(page, "Queue Ping").click();
  const download = page.waitForEvent("download");
  await button(page, "Export commands").click();
  const path = await (await download).path();
  await page.reload();
  await button(page, "Connect device").click();
  await button(page, "Commands").click();
  await button(page, "Load Ping").click();
  await expect(input(page)).toHaveValue("01 02");
  await expect(id(page)).toHaveValue("1A");
  await button(page, "Commands").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=file]").setInputFiles(path);
  await button(page, "Replace library").click();
  expect(await calls(page)).toEqual([]);
  await button(page, "Run queue").click();
  await expect(dialog.getByText("Passed", { exact: true })).toHaveCount(1);
  await expect(dialog.getByText("Failed", { exact: true })).toHaveCount(1);
  await expect(dialog.getByText("Not run", { exact: true })).toHaveCount(1);
  expect(await calls(page)).toEqual([
    [0, 26, 1, 2],
    [0, 26, 1, 2],
  ]);
});

test("a raw feature mismatch leaves the returned bytes available for diagnosis", async ({ page }) => {
  await op(page).selectOption("feature-read");
  await id(page).fill("05");
  await page.getByRole("switch", { name: "Check" }).click();
  await page.getByLabel("Expected response", { exact: true }).fill("00 00");
  await button(page, "Read feature").click();
  await expect(page.getByText(/Response mismatch/)).toBeVisible();
  await expect(page.getByLabel("Raw feature data")).toHaveText("05 0A 14 00", { timeout: 1000 });
});

test("continuous recording includes input events past both memory limits, even with a filter", async ({
  page,
}) => {
  await button(page, "Filter log").click();
  await page.getByLabel("Filter report ID").fill("01");
  await button(page, "Start capture").click();
  await expect(button(page, "Stop capture")).toBeVisible();
  await page.evaluate(async () => {
    const [device] = await navigator.hid.getDevices();
    for (let i = 0; i < 2010; i++) {
      device.dispatchEvent(
        Object.assign(new Event("inputreport"), {
          data: new DataView(Uint8Array.of(i % 256).buffer),
          reportId: 2,
        }),
      );
    }
  });
  await button(page, "Disconnect").click();
  await expect.poll(() => page.evaluate(() => window.sim.closed)).toBe(true);
  const stats = await page.evaluate(() => {
    const lines = window.sim.rows.join("").trim().split("\n");
    return [lines.length, JSON.parse(lines[0]).bytes, JSON.parse(lines[lines.length - 1]).bytes];
  });
  expect(stats).toEqual([2010, [0], [217]]);
});

test("write failure ends capture and reports the failure rather than claiming success", async ({
  page,
}) => {
  await page.evaluate(() => {
    window.sim.mode = "disk-error";
  });
  await button(page, "Start capture").click();
  await expect(button(page, "Stop capture")).toBeVisible();
  await button(page, "Send").click();
  await expect(page.getByRole("alert")).toContainText("Disk full");
  await expect(button(page, "Start capture")).toBeEnabled();
});

test("an invalid command import preserves local commands and never runs anything", async ({ page }) => {
  await button(page, "Commands").click();
  await page.getByLabel("Command name").fill("Keep me");
  await button(page, "Save command").click();
  await page
    .getByRole("dialog")
    .locator("input[type=file]")
    .setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from('{"version":1,"commands":[],"queue":["missing"]}'),
    });
  await expect(page.getByRole("alert")).toContainText("unknown command");
  await expect(button(page, "Load Keep me")).toBeVisible();
  await expect(button(page, "Run queue")).toBeDisabled();
  expect(await calls(page)).toEqual([]);
});

test("switching devices stops a running queue without replaying its next command", async ({ page }) => {
  await page.evaluate(async () => {
    const [first] = await navigator.hid.getDevices();
    const next = Object.assign(new EventTarget(), {
      productName: "Second board",
      vendorId: 4321,
      productId: 3,
      collections: [],
      opened: false,
      async open() {
        this.opened = true;
      },
      async close() {
        this.opened = false;
      },
      async sendReport(id: number) {
        window.sim.calls.push([3, id]);
      },
    });
    Object.assign(navigator.hid, {
      async getDevices() {
        return [first, next];
      },
    });
    navigator.hid.dispatchEvent(Object.assign(new Event("connect"), { device: next }));
    window.sim.mode = "silent";
  });
  await page.getByRole("switch", { name: "Check" }).click();
  await page.getByLabel("Reply ID", { exact: true }).fill("07");
  await page.getByLabel("Timeout (ms)").fill("3000");
  await input(page).fill("aa");
  await button(page, "Commands").click();
  await page.getByLabel("Command name").fill("Probe");
  await button(page, "Save command").click();
  await button(page, "Queue Probe").click();
  await button(page, "Queue Probe").click();
  await button(page, "Run queue").click();
  await expect.poll(() => calls(page)).toEqual([[0, 0, 170]]);
  await button(page, "Close commands").click();
  await page.getByRole("combobox", { name: "Select device" }).fill("Second");
  await page.getByRole("option", { name: /Second board/ }).click();
  await expect(page.getByRole("heading", { name: "Second board" })).toBeVisible();
  await expect(button(page, "Send")).toBeEnabled();
  await button(page, "Commands").click();
  await expect(page.getByRole("dialog").getByText("Stopped", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Not run", { exact: true })).toBeVisible();
  expect(await calls(page)).toEqual([[0, 0, 170]]);
});

test("reconnect waits for the previous close to settle", async ({ page }) => {
  await page.evaluate(async () => {
    const [device] = await navigator.hid.getDevices();
    Object.assign(device, {
      async close() {
        await new Promise((resolve) => setTimeout(resolve, 250));
        Object.assign(device, { opened: false });
        window.sim.closed = true;
      },
    });
  });
  await button(page, "Disconnect").click();
  await button(page, "Connect device").click();
  await expect(page.getByRole("heading", { name: "Debug board" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.sim.closed)).toBe(true);
  expect(await page.evaluate(async () => (await navigator.hid.getDevices())[0].opened)).toBe(true);
});

test("the editor splitter still tracks the panel after switching out of Feature read", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const preview = page.getByRole("region", { name: "Preview" });
  const grip = page.getByRole("separator", { name: "Resize preview" });
  await grip.press("ArrowUp");
  await expect(preview).toHaveCSS("height", "120px");
  await op(page).selectOption("feature-read");
  await expect(page.getByLabel("Raw feature data")).toBeVisible();
  await page.waitForTimeout(100);
  await op(page).selectOption("output");
  await expect(preview).toHaveCSS("height", "120px", { timeout: 900 });
  await grip.press("ArrowDown");
  await expect(preview).toHaveCSS("height", "100px");
});

test("a mixed queue respects reordering, repeated steps and successful raw reads", async ({ page }) => {
  await button(page, "Commands").click();
  const base = { count: 1, intervalMs: 0, timeoutMs: 1000, responseId: null, expected: [] };
  const file = {
    version: 1,
    commands: [
      { name: "Write", command: { ...base, operation: "feature-write", reportId: 5, data: [1, 2, 3] } },
      {
        name: "Read",
        command: {
          ...base,
          operation: "feature-read",
          reportId: 5,
          data: [],
          expected: [5, 10, null, 0],
        },
      },
    ],
    queue: ["Read", "Write", "Read"],
  };
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=file]").setInputFiles({
    name: "mixed.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await button(page, "Replace library").click();
  await button(page, "Move step 2 up").click();
  expect(await calls(page)).toEqual([]);
  await button(page, "Run queue").click();
  await expect(dialog.getByText("Passed", { exact: true })).toHaveCount(3);
  expect(await calls(page)).toEqual([
    [1, 5, 1, 2, 3],
    [2, 5],
    [2, 5],
  ]);
});

test("device details float above the workspace and the layout menu preserves the draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const grid = page.locator(".console-grid");
  const log = page.getByLabel("Received reports");
  const layout = page.getByLabel("Panel layout");
  const bar = page.getByRole("separator", { name: "Resize receive and send" });
  await input(page).fill("AA BB");
  const start = await grid.boundingBox();
  await button(page, "Details").click();
  await expect(page.getByRole("region", { name: "Device details" })).toBeVisible();
  expect(await grid.boundingBox()).toEqual(start);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Device details" })).toBeHidden();
  await layout.selectOption("columns");
  await expect(bar).toHaveAttribute("aria-orientation", "vertical");
  await layout.selectOption("rows");
  await expect(bar).toHaveAttribute("aria-orientation", "horizontal");
  await expect(input(page)).toHaveValue("AA BB");
  await button(page, "Filter log").click();
  await page.getByRole("switch", { name: "Loop" }).click();
  expect(await log.evaluate((e) => e.clientHeight)).toBeGreaterThan(160);
  expect(await input(page).evaluate((e) => e.clientHeight)).toBeGreaterThanOrEqual(90);
  await page.reload();
  await expect(layout).toHaveValue("rows");
});

test("log ID filter and keyboard controls work without hijacking the byte editor", async ({ page }) => {
  await input(page).fill("AA BB");
  await button(page, "Send").click();
  await page.getByRole("button", { name: "Filter by ID 07", exact: true }).click();
  await expect(page.getByLabel("Filter report ID")).toHaveValue("07");
  await expect(page.getByLabel("Received reports").locator("code")).toHaveText(["AA 44"]);
  await button(page, "Reset filters").click();
  await expect(page.getByLabel("Received reports").locator("code")).toHaveCount(2);
  await page.keyboard.press("/");
  await expect(page.getByLabel("Filter hex bytes")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Filter hex bytes")).toBeHidden();
  await input(page).focus();
  await input(page).press("ControlOrMeta+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input(page)).toHaveValue("AA BB");
});

test("mobile command search and queue review do not run a command until requested", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await input(page).fill("01 02");
  await button(page, "Commands").click();
  for (const name of ["Read battery", "Set mode", "Query status"]) {
    await page.getByLabel("Command name").fill(name);
    await button(page, "Save command").click();
  }
  await page.getByLabel("Search commands").fill("mode");
  await expect(button(page, "Load Read battery")).not.toBeVisible();
  await button(page, "Queue Set mode").click();
  await button(page, "Review queue").click();
  await expect(page.getByRole("region", { name: "Command queue" })).toBeVisible();
  expect(await calls(page)).toEqual([]);
  await button(page, "Run queue").click();
  await expect(page.getByText("Passed", { exact: true })).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
});

test("reply settings fold away without changing the active check or the payload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await id(page).fill("1A");
  await input(page).fill("01 02");
  await page.getByRole("switch", { name: "Check" }).click();
  await page.getByLabel("Reply ID", { exact: true }).fill("07");
  await page.getByLabel("Expected response", { exact: true }).fill("AA ??");
  await button(page, "Collapse settings").click();
  await expect(page.getByLabel("Reply ID", { exact: true })).toBeHidden();
  await expect(page.getByRole("switch", { name: "Check" })).toHaveAttribute("aria-checked", "true");
  await page.evaluate(() => {
    window.sim.mode = "wrong";
  });
  await button(page, "Send").click();
  await expect(page.getByText(/Response mismatch/)).toBeVisible();
  await button(page, "Expand settings").click();
  await expect(page.getByLabel("Reply ID", { exact: true })).toHaveValue("07");
  await expect(input(page)).toHaveValue("01 02");
});

test("capture and run controls stay reachable when their panel is hidden", async ({ page }) => {
  await button(page, "Start capture").click();
  await expect(button(page, "Stop capture")).toBeVisible();
  await button(page, "Expand send report").click();
  await expect(button(page, "Stop capture")).toBeVisible();
  await button(page, "Stop capture").click();
  await expect.poll(() => page.evaluate(() => window.sim.closed)).toBe(true);
  await button(page, "Restore layout").click();
  await input(page).fill("01 02");
  await page.getByRole("switch", { name: "Loop" }).click();
  await page.getByLabel("Interval (ms)").fill("1000");
  await button(page, "Start loop").click();
  await button(page, "Expand receive log").click();
  await button(page, "Stop").click();
  await button(page, "Restore layout").click();
  await expect(page.getByText("Loop stopped")).toBeVisible();
  expect(await calls(page)).toHaveLength(1);
});

test("on a 390px phone, filter, loop controls and send button fit without page scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Filter log").click();
  await page.getByRole("switch", { name: "Loop" }).click();
  await expect(button(page, "Start loop")).toBeInViewport({ ratio: 1, timeout: 800 });
  await expect(page.getByLabel("Expected response", { exact: true })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  expect(await page.evaluate(() => document.body.scrollHeight)).toBeLessThanOrEqual(844);
});

test("device details are searchable and readable on a phone without panning sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Details").click();
  const details = page.getByRole("region", { name: "Device details" });
  await page.getByLabel("Find report").fill("feature");
  await expect(details.getByRole("button", { name: "Use read" })).toBeVisible();
  await expect(details.getByRole("button", { name: "Use output" })).toHaveCount(0);
  await expect(details.getByRole("button", { name: "Use write" })).toBeInViewport();
  await button(page, "Use read").click();
  await button(page, "Read feature").click();
  await expect(page.getByLabel("Raw feature data")).toHaveText("05 0A 14 00");
  await button(page, "Details").click();
  await expect(page.getByLabel("Find report")).toHaveValue("");
});

test("preview and raw feature data have copy actions without sending a new report", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await input(page).fill("0102ff");
  await button(page, "Copy preview").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toEqual("01 02 FF");
  expect(await calls(page)).toEqual([]);
  await op(page).selectOption("feature-read");
  await id(page).fill("05");
  await button(page, "Read feature").click();
  await button(page, "Copy feature data").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toEqual("05 0A 14 00");
  expect(await calls(page)).toEqual([[2, 5]]);
});

test("viewing earlier traffic pauses following and the latest button resumes it", async ({ page }) => {
  await page.evaluate(async () => {
    const [device] = await navigator.hid.getDevices();
    for (let i = 0; i < 100; i++) {
      const data = new DataView(Uint8Array.of(i).buffer);
      device.dispatchEvent(Object.assign(new Event("inputreport"), { data, reportId: 1 }));
    }
  });
  const log = page.getByLabel("Received reports");
  await expect(log.locator("code").last()).toBeInViewport();
  await log.hover();
  await page.mouse.wheel(0, -440);
  await expect(button(page, "Latest")).toBeVisible();
  await expect(log.locator("code").last()).not.toBeInViewport();
  await button(page, "Latest").click();
  await expect(log.locator("code").last()).toBeInViewport();
});

test("Escape still stops a loop when the log filter has focus", async ({ page }) => {
  await input(page).fill("ff");
  await page.getByRole("switch", { name: "Loop" }).click();
  await page.getByLabel("Interval (ms)").fill("2000");
  await button(page, "Start loop").click();
  await button(page, "Filter log").click();
  const search = page.getByLabel("Filter hex bytes");
  await expect(search).toBeFocused();
  await search.press("Escape");
  await expect(page.getByText("Loop stopped")).toBeVisible({ timeout: 700 });
  expect(await calls(page)).toHaveLength(1);
});
