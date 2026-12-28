# 以浏览器可见的 HID 接口为调试边界

固件联调、数据采集和批量测试均在用户本机的浏览器内完成，使用用户授权的 HID 接口，保留免安装的使用方式。我们接受浏览器对设备和报告的访问限制，设备详情只展示浏览器公开的解析结果，日志也只代表本工具能够观察到的通信。原始 USB 总线抓包和系统驱动层诊断需要另一种权限与部署模式，不纳入当前工具。

相关依据见 [WebHID 的设备集合定义](https://hid.spec.whatwg.org/#hidcollectioninfo-dictionary)和 [Chrome 的 WebHID 使用说明](https://developer.chrome.com/docs/capabilities/hid)。
