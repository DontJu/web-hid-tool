# WebHID 调试器还缺哪些能力？

调研日期为 2026-12-28。下文的“改造前”指调研开始时的工作区，包含当时尚未提交的修改。结论来自规范、实现源码与项目代码，未连接实物设备验证。优先级按缺口对联调结果的影响估计，供选取实现范围时参考。

| 优先级 | 调试问题 | 缺口的影响 |
| --- | --- | --- |
| P0 | 如何读写 Feature？ | 无法完成依赖 Feature 的配置或查询 |
| P0 | 哪条 Input 是命令回复？ | 循环可能误报成功或失败 |
| P1 | 应填哪个 ID，发多少字节？ | 在不同报告类型、嵌套集合间容易算错长度 |
| P1 | 如何复盘收发顺序？ | 复制数据后丢失时间和 ID，也缺少发送记录 |
| P2 | 为何看不到设备或报告？ | 难以区分接口选择、授权、报告保护和传输失败 |

## P0 · 如何读写 Feature 并保留原始字节？

**改造前**　[设备详情](../../src/ui/components/HIDDeviceInfo.tsx)列出了 Feature ID。[发送逻辑](../../src/hid/sendReports.ts)只调用 `sendReport`，[连接服务](../../src/hid/useHidService.ts)只订阅 `inputreport`。这两条路径无法完成 [hidapitester 查询 blink(1) 版本的示例](https://github.com/todbot/hidapitester#examples)中先写 Feature、再读 Feature 的操作。

**规范与实现**　[WebHID 的报告 ID](https://hid.spec.whatwg.org/#hidreportinfo-dictionary)占一个字节。未编号的接口传 0，使用编号时有效值为 1–255。四种操作的数据边界不同。

| 操作 | WebHID 的字节边界 |
| --- | --- |
| [接收 Input](https://hid.spec.whatwg.org/#hiddevice-interface) | 事件的 `reportId` 单列，`data` 明确排除 ID 字节。[Chromium 分离首字节的实现](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/services/device/hid/hid_connection_impl.cc#57) |
| [写 Output](https://hid.spec.whatwg.org/#sendreport-method) | `sendReport(id, data)` 的数据区无需再拼 ID。[Chromium 的封装](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/services/device/hid/hid_connection_impl.cc#91) |
| [写 Feature](https://hid.spec.whatwg.org/#sendfeaturereport-method) | `sendFeatureReport(id, data)` 同样分开传参。[Chromium 的封装](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/services/device/hid/hid_connection_impl.cc#134) |
| [读 Feature](https://hid.spec.whatwg.org/#receivefeaturereport-method) | `receiveFeatureReport(id)` 只传 ID，直接返回承载读取结果的 `DataView`。编号设备的首字节**可能**是 ID，设备也可能在该位置返回其他数据。[Chromium 的返回路径](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/services/device/hid/hid_connection_impl.cc#119) |

[HIDAPI 的写入约定](https://libusb.info/hidapi/group__API.html#gae99a9ddbb5d9b03fddf40fb4a492cbec)和[读取约定](https://libusb.info/hidapi/group__API.html#gaa537a4b3c49d638c6ec9dedc08c44601)在缓冲区首字节给 ID 留位。移植写入示例时，原生缓冲区 `03 AA BB` 对应 WebHID 的 ID `03` 和数据 `AA BB`。这个拆分规则不能套用到 WebHID 的读取结果。

**建议**　让 Feature 读、写可单独执行。读操作记录请求 ID 和实际返回的全部字节，沿用[接收日志](../../src/state/showData.ts)按 `byteOffset` 与 `byteLength` 复制视图的做法。即使首字节等于请求 ID，也保留它。若提供解析视图，仍应能查看原始值。

## P0 · 下一条 Input 能证明命令成功吗？

**改造前**　[`waitForInput`](../../src/hid/sendReports.ts)在写之前订阅，能接住同步到达的输入。但它接受第一条事件，只比较载荷，且把发送间隔用作回复超时。[现有模拟设备](../../tests/console.spec.ts)默认用相同 ID 和数据同步回显，因此无法暴露其他 ID 抢先到达的问题。

**规范与设备实例**　[Chrome 的发送说明](https://developer.chrome.com/docs/capabilities/hid#send-output-reports)只保证发送完成。[输入事件](https://hid.spec.whatwg.org/#hidinputreportevent-interface)包含设备、报告 ID 与数据，没有通用命令关联字段。[Teensy 示例固件](https://github.com/todbot/hidapitester/blob/master/test_hardware/TeensyRawHid/TeensyRawHid.ino#L30-L79)独立定时上报。[Linux Joy-Con 驱动](https://github.com/torvalds/linux/blob/v6.12/drivers/hid/hid-nintendo.c#L49-L86)用 Output `01` 发送子命令，Input `21` 返回子命令结果，Input `30` 上报传感器数据。驱动还会[核对子命令编号](https://github.com/torvalds/linux/blob/v6.12/drivers/hid/hid-nintendo.c#L2587-L2597)。

**建议**　可选填独立的预期 Input ID，区分留空和 `00`。等待期间其他 ID 继续记入日志，不提前结束等待，也不重置超时。保留先订阅再发送的顺序。若同一 ID 复用多个命令，需按设备协议比较数据中的序号或命令字段。发送间隔与等待期限可分别表达。

## P1 · 如何从集合推算报告长度？

**改造前**　[详情表](../../src/ui/components/HIDDeviceInfo.tsx)展示顶层集合及三类 ID，未展开子集合或字段。[发送面板](../../src/ui/components/SendHIDPanel.tsx)与[字节解析器](../../src/utils/ByteArrayToStringUtils.ts)校验输入格式和数值范围，预览只统计实际输入的字节。

**规范与实现**

1. [解析算法](https://hid.spec.whatwg.org/#parse-the-report-descriptor)先按 Input、Output、Feature 分组，再按 ID 查找。[DualSense 驱动](https://github.com/torvalds/linux/blob/v6.12/drivers/hid/hid-playstation.c#L79-L93)的蓝牙 Input 和 Output 共用 `31`，USB 下分别为 `01` 和 `02`。只按 ID 查找会混淆类型。
2. [顶层集合的报告](https://hid.spec.whatwg.org/#hidcollectioninfo-dictionary)已按顺序包含嵌套字段。[Chromium 解析器](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/services/device/hid/hid_collection.cc#83)将字段写入所有祖先集合。遍历 `children` 能显示层次，父子报告的长度不能相加。[USB HID 1.11 §8.4](https://www.usb.org/sites/default/files/hid1_11.pdf#page=67)还规定单份报告不跨顶层集合。
3. [字段定义](https://hid.spec.whatwg.org/#hidreportitem-dictionary)给出每个字段的位宽和字段数。[USB HID 1.11 §8](https://www.usb.org/sites/default/files/hid1_11.pdf#page=65)规定按位紧密排列，常量填充也占空间。对一份完整报告，载荷字节数可按 `ceil(sum(reportSize × reportCount) / 8)` 估算，排除编号前缀。比如 3 个一位开关、5 个填充位和 2 个八位值，共 24 位，即 3 字节。
4. [Chromium 会隐藏部分报告](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/third_party/blink/renderer/modules/hid/hid_device.cc#447)，[写入路径](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/services/device/hid/hid_connection.cc#81)还会检查类型、长度上限、编号模式和保护规则。仅凭页面可见的描述无法保证某次写入成功。

**建议**　按当前接口、报告类型和 ID 提供长度参考，保留所在集合信息。缺少 `items`、字段无效或多个顶层描述存在歧义时标为未知。不要静默补零、截断，或用载荷长度断定 Feature 读取的首字节含义。

## P1 · 如何复盘一次收发？

**改造前**　[日志状态](../../src/state/showData.ts)保留最近 1,000 条 Input，含序号、时间、ID 和字节。[复制日志](../../src/ui/components/HIDReceiveData.tsx)只拼接数据，关闭自动滚动仍会采集。[切换设备](../../src/hid/useHidService.ts)会清空记录。

**依据与建议**　[hidapitester 的读写实例](https://github.com/todbot/hidapitester#examples)同时记录操作和实际长度。考虑在保留纯字节复制的同时，提供带时间、操作、ID、长度、原始字节和结果的导出。发送开始和完成可分开标记，避免[同步回显测试](../../tests/console.spec.ts)中的输入看起来早于发送请求。按 ID 或类型筛选只影响显示。页面日志的可见范围见[项目调试边界](../adr/0001-browser-hid-scope.md)。

## P2 · 为什么设备已授权却看不到预期报告？

**改造前**　[连接服务](../../src/hid/useHidService.ts)枚举已授权设备，首次请求选择返回数组第一个接口，随后可用[设备列表](../../src/ui/components/HIDDeviceSelect.tsx)切换。连接失败时提示较笼统。断开会调用 `close()`。

**规范与排查建议**

- [WebHID 要求安全上下文](https://hid.spec.whatwg.org/#extensions-to-the-navigator-interface)，[申请设备](https://hid.spec.whatwg.org/#requestdevice-method)需要临时用户激活，[权限策略](https://hid.spec.whatwg.org/#permissions-policy)中 `hid` 默认允许自身来源。可区分环境不可用、权限不足和没有已授权设备。
- [Chrome 可能为同一物理设备返回多个接口](https://developer.chrome.com/docs/capabilities/hid#open)。优先核对 Usage Page、Usage 和报告类型。[撤销授权](https://developer.chrome.com/docs/capabilities/hid#revoke-access)会影响同一物理设备的所有 HID 接口，应与普通断开区分。
- [报告限制规则](https://hid.spec.whatwg.org/#blocklist)可匹配类型、ID 和用途。[Chromium 对受保护用途的判断](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/third_party/blink/renderer/modules/hid/hid_device.cc#46)因类型而异，且[多种传输失败都可能返回 NotAllowedError](https://chromium.googlesource.com/chromium/src/+/9e060d8c6a8ef63020f2ca21ba88133baf32cabc/third_party/blink/renderer/modules/hid/hid_device.cc#558)。可记录操作、ID、异常名和原始消息，并提示结合 [Chrome 设备日志](https://developer.chrome.com/docs/capabilities/hid#dev-tips)排查。
- 原生 HIDAPI 提供[主动读取 Input](https://libusb.info/hidapi/group__API.html#ga27ac7d92ea3a8ac58b1d8d865bd0264b)和[获取报告描述符字节](https://libusb.info/hidapi/group__API.html#gaaa8bc561909c1c6b413f1fcdc16333ef)。[WebHID 的公开接口](https://hid.spec.whatwg.org/#hiddevice-interface)提供 Input 事件和解析后的集合。按 ID 过滤事件、导出集合树时宜明确数据来源。
