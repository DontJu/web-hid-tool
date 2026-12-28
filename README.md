# Simple Web HID Tool

A simple graphical HID debugger for the browser. Use it to inspect and send HID reports without extra native apps.

---

## English

This project is a **graphical HID debugger** built to make it easy for **Mac users** to debug HID devices in the browser. On macOS, native HID tooling can be limited; this web-based tool uses the [WebHID API](https://developer.mozilla.org/en-US/docs/Web/API/WebHID_API) so you can connect to devices, view device info and report descriptors, receive input reports, and send output reports—all from a single page.

We hope every Mac user can use it to develop and debug HID applications more easily.

**Features:**

- Select and connect to HID devices (with browser permission)
- View device info (product name, Vendor ID, Product ID, usage pages, report IDs)
- View and copy the latest 1,000 input reports. Expand the log for long messages.
- Enter hex or decimal bytes. Paste `000AFF`, `00 0A FF`, or `[0x00, 0x0A, 0xFF]` in Hex mode.
- Send from the editor with Cmd/Ctrl + Enter. Set an optional expected response for loops. Esc stops a running loop.
- Choose Output, Read feature or Write feature in the send panel. Details lists IDs in hex and decimal, payload sizes and field definitions. Size warnings leave the payload unchanged.
- Turn on Check to filter replies by input ID and match bytes with `??` wildcards. Timeout and loop interval are independent.
- Select All traffic to inspect requests and results. Export filtered rows as JSONL, or use the circle button to record new traffic to a local file. Finish recording before closing the tab.
- Open Commands with the bookmark button. Save named commands locally, arrange a queue and run it explicitly. The first error stops the run. JSON import and export include the queue.

**Tests** — With Node.js 24 and Chrome installed, run `pnpm test`. Run `pnpm test:unit` for parsing or `pnpm test:e2e` for browser tests against the production build. The browser tests use simulated WebHID devices and never send data to connected hardware.

**Run locally:** `pnpm install` then `pnpm dev`.  
**Demo:** [https://web-hid-tool.vercel.app/](https://web-hid-tool.vercel.app/)

---

## 中文

本项目是一个**图形化 HID 调试器**，主要为 **Mac 用户**在浏览器中方便地调试 HID 设备而写。在 macOS 上，系统自带的 HID 调试手段往往有限；本工具基于 [WebHID API](https://developer.mozilla.org/zh-CN/docs/Web/API/WebHID_API)，可以在同一页面完成设备选择与连接、查看设备信息与报表描述、接收输入报表以及发送输出报表。

希望所有 Mac 用户都能借助它更顺畅地开发和调试 HID 应用。

**功能概览：**

- 选择并连接 HID 设备（需浏览器授权）
- 查看设备信息（产品名、Vendor ID、Product ID、Usage Page、Report ID 等）
- 显示并复制最近 1,000 条输入报告。长报文自动换行，可放大日志查看。切换设备前请复制需要保留的记录。
- 支持十六进制和十进制。Hex 模式可直接粘贴 `000AFF`、`00 0A FF` 或 `[0x00, 0x0A, 0xFF]`，报告 ID 单独填写。
- 在编辑框按 Cmd/Ctrl + Enter 发送。循环发送时可指定预期回复，按 Esc 停止循环。
- 在 Details 查看集合、字段、十六进制和十进制 ID 及载荷长度。支持 Output 写入、Feature 读取和写入，长度提示不修改发送内容。
- 开启 Check 后指定回复 ID、预期字节和超时。用 `??` 匹配一个字节，循环间隔和回复超时分别设置。
- 切换到 All traffic 复盘请求、输入报告和操作结果。下载按钮导出筛选后的 JSONL，圆形录制按钮把新产生的全部通信写入本地文件。关闭页面前先结束采集。
- 打开书签按钮 Commands，在本机保存命令、编排队列并手动运行。首次失败即停止，命令库和顺序可通过 JSON 导入导出。

[联调示例和文件格式](docs/debugging.md) · [调研与依据](docs/research/webhid-debugger.md) · [术语表](GLOSSARY.md) · [调试边界](docs/adr/0001-browser-hid-scope.md) · [回复判定](docs/adr/0002-report-identity-and-replies.md)

**测试**　安装 Node.js 24 和 Chrome 后，运行 `pnpm test`。可用 `pnpm test:unit` 单独测试字节解析，用 `pnpm test:e2e` 验证生产构建。浏览器测试使用模拟 WebHID 设备，不向真实硬件发送数据。

**本地运行：** 执行 `pnpm install` 后运行 `pnpm dev`。  
**在线演示：** [https://web-hid-tool.vercel.app/](https://web-hid-tool.vercel.app/)
