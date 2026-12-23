# Android · 听屿 Pro 本地隔离沙箱

本目录与手机版构建、生产授权、统一后台、正式商品和 Drive 完全分开。仅包含三档统一 Pro 的响应式**本机预览**、带权限的本地管理台、SQLite 合成夹具与测试接口。没有独立舞台 Pro 新售商品：历史舞台试用记录只在兼容夹具内部，用来验旧权益不会被误删或升永久。不能将本目录部署到正式域名，不能为生产 APK 添加沙箱地址或信任根。

| 测试商品 | 金额（分） | 期限 |
| --- | ---: | --- |
| test-pro-month | 390 | 30 天 |
| test-pro-year | 1990 | 365 天 |
| test-pro-lifetime | 3990 | 永久 |

补差按当前沙箱配置的永久档金额计算。旧版本中未编辑的 ¥14.90 / ¥24.90 测试档会随本机账本下次启动升到新预览价，手动改过的行和已有模拟订单、授权不会被覆盖。

## 本机启动（Windows，Node 24；不开公网）

在手机版项目根目录新开一个 PowerShell。先在本地密码管理器生成两份**互不相同的**随机访问密钥，每份至少 32 个英文字母、数字、下划线或减号。不使用生产密钥，不要在脚本、URL、聊天、截图或报告贴出真实值。

~~~powershell
$state = Join-Path 'D:\tingyu\tmp' 'tingyu-pro-sandbox-state'
New-Item -ItemType Directory -Path $state -Force | Out-Null
$env:TINGYU_PRO_FIXTURE_MODE = 'loopback-only'
$env:TINGYU_PRO_FIXTURE_DB = Join-Path $state 'tingyu-pro-sandbox.sqlite'
function Read-LocalSecret([string]$prompt) {
  $protected = Read-Host $prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($protected)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $protected.Dispose() }
}
try {
  $env:TINGYU_PRO_FIXTURE_ADMIN_KEY = Read-LocalSecret '仅沙箱管理员密钥'
  $env:TINGYU_PRO_FIXTURE_TESTER_KEY = Read-LocalSecret '仅沙箱测试者密钥'
  node tools/tingyu-pro-sandbox/service.mjs
} finally {
  foreach ($n in 'ADMIN_KEY','TESTER_KEY','MODE','DB') {
    Remove-Item -LiteralPath "Env:TINGYU_PRO_FIXTURE_$n" -ErrorAction SilentlyContinue
  }
}
~~~

默认只监听 IPv4 **127.0.0.1:8786**。如端口被占，在启动前设当前窗口的 TINGYU_PRO_FIXTURE_PORT 为另一个本机端口，再使用启动行给出的地址。请勿用 localhost 别名、代理、转发、隧道、临时域名或局域网地址；Host、Origin 与身份检查会拒绝其他入口。使用两个隔离浏览器配置（例如常规窗口和隐私窗口）避免管理员与测试者的本机会话相互替换。

- 管理员：[http://127.0.0.1:8786/admin](http://127.0.0.1:8786/admin)。
- 测试者：[http://127.0.0.1:8786/preview](http://127.0.0.1:8786/preview)。
- 数据只能是 fixture-* 或 test-* 合成称呼和设备；客户端真实卡密不适用于这里。持久目录必须是真实目录、名字固定，不得是 junction、符号链接或生产存储；已有数据库没有原配的本机测试恢复密钥时，程序停止而不是偷偷重签或回落生产。
- Windows 本地测试密钥文件由当前本机目录 ACL 保护，只应放在私人可写目录。生产签名私钥、生产管理员凭据、生产订单与正式用户数据都不参与本机启动。Postman 等测试 POST 须显式带当前正确 Origin、同源会话和 CSRF 头，不能用“客户端自报是 beta”取得权限。
- 服务只输出本机网址，不打印测试访问密钥、完整卡密、恢复码、请求体或签名。前端一次性结果显示的卡密可由操作员复制，45 秒清除。用户应把测试凭证当作敏感信息，不发群、不要上传。
- 不复用现有远程 betaShopWorker：其既有链路会联系生产验证器。此沙箱从不连接它，也没有生产回调、发货、核销、支付或通知配置。

## 用管理员和测试者完成联调

1. **目录、配置、回滚**：登录管理员，修改一档的测试金额或排序并保存。刷新后从 SQLite 回读；商品历史可回退任意已存版本，恢复为“仅展示”而非开启支付。映射草稿只接受 fixture-afdian-*；没有真实爱发电商品字段、链接或二维码。
2. **测试卡**：管理员在「测试卡密」生成某期限的测试卡，按实际需要打开“允许测试兑换／解绑／恢复”。测试者在另一个上下文登录，使用合成身份与设备。卡列表筛选、作废仅适用于测试记录，已兑换卡需走对应测试订单退款规则而非直接抹除权益。
3. **模拟订单**：先把对应测试商品设为“开放沙箱发卡”。自定义模拟事件由本地随机回调密钥签名，专用试验字段与真实爱发电协议无关；可分别测试待确认、已付、退款、金额不符和错误签名。重复事件保持编号、状态、合成时间及其他字段一致。收到一次发卡回执后再提交同一事件，只返幂等状态，不再发卡。退款用新事件编号与原订单号，只撤原来源，不改变其他权益。
4. **历史映射与补差**：选真实逻辑对应的**合成**背屏、音效、Hi-Fi、赠送或不确定付款人用例。背屏、音效、Hi-Fi 分别应显示 ¥36.00、¥27.00、¥23.00；音效＋Hi-Fi 实付 ¥29.80 对应 ¥10.10，实付达到当前沙箱永久价时符合已满额，但仅到试算、不发永久卡。仅检验已核实的同一合成付款人，未核实需人工，赠送、Drive、AI、测试与期限权益不算抵扣。预览历史权益仍按来源单独保留。
5. **隔离回退**：“显示测试新方案”“兑换／解绑／恢复”“返回旧权益预览”是三个独立本进程开关。默认测试兑换关闭。设置回退后刷新预览即可验证；只读取合成历史权益，无真实旧商品链接。停止服务（Ctrl+C）立即退出本地入口与会话；不会撤销已保存合成数据。重启目录与恢复票据保持一致，测试开关和会话恢复默认。保留数据库和测试恢复密钥一起备份；需要干净用例时另建独立同名状态子目录，不覆盖旧文件和用户数据。
6. **本地离线凭证练习**：已绑定合成设备可取由本进程签发的短期 Ed25519 回执；Node 校验实现检查独立测试用途、签名、合成用户／设备、时间下限、截止时间及各能力期限。重启不信任旧进程的短期测试回执；真实 Android APK 无此信任根或沙箱接入。本项不是正式防回拨或撤销证明：生产离线继续使用既有权威时间／设备与签名路径，本轮未改。

## 快速回归

~~~powershell
node --test tools/tingyu-pro-sandbox/ledger.test.mjs tools/tingyu-pro-sandbox/service.test.mjs
node --test --test-concurrency=1 tools/tingyu-pro-sandbox/admin.browser.test.mjs tools/tingyu-pro-sandbox/preview.browser.test.mjs
~~~

浏览器测试使用已有 Playwright 与合规安装的本机 Chromium（可用 TINGYU_SANDBOX_TEST_BROWSER 指定路径），私有浏览器上下文、临时端口、随机测试密钥和内存库。HTTP 持久化测试用临时 SQLite，检查重启回读、恢复码幂等和拒绝非本沙箱数据库，不需要生产访问。此处移动预览是响应式网页和实际测试接口联调，不是签名 APK 中的新交易入口。真实付费、爱发电字段与回调、真实用户、生产权限、商店替换和隐私策略变化都未验收，也不在此流程中执行。未来正式切换必须单独确认商品、旧单核验及补差政策、迁移／版本兼容和下架时间。
