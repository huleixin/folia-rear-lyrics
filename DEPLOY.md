# 在其他电脑上部署 / 继续开发

本文只讲「换一台机器把项目跑起来」。架构与代码约定见 `AGENTS.md`、`CLAUDE.md`，原生壳的移植记录见 `ANDROID_PORT.md`。

**接手前请先读 [`VERSION-HISTORY.md`](./VERSION-HISTORY.md)**：1.5.325 之前项目没有版本控制，Git 里只有 1 个源码快照，各版本的改动与已排查结论都记在那份文件里。

## 1. 环境要求

| 依赖 | 版本 | 说明 |
|---|---|---|
| Node.js | ≥ 24.0.0 | 见 `package.json` 的 `engines` |
| JDK | 21 | Compose 编译需要 21，系统默认的 JDK 20 会失败 |
| Android SDK | Build-Tools 36.0.0 / Platform 36 | `compileSdk 36`，`minSdk 24` |
| Gradle | 由 `android/gradlew` 自带 | 不需要单独安装 |

`JAVA_HOME` 必须显式指向 JDK 21，否则 Gradle 会用错 JDK：

```bash
# Linux / macOS
export JAVA_HOME=/opt/jdk21        # 换成本机 JDK 21 的实际路径
export ANDROID_HOME=$HOME/Android/Sdk

# Windows (PowerShell)
$env:JAVA_HOME = "C:\Program Files\Java\jdk-21"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
```

## 2. 装依赖

```bash
npm ci
```

`node_modules/` 不入库。如果 `npm ci` 因 lockfile 与 registry 不一致失败，改用 `npm install`。

## 3. 跑 Web 层（可选，用于调界面）

```bash
npm run dev
```

原生壳的界面（顶栏玻璃、底栏、播放器）由 Compose 绘制，改这些必须重新出 APK，Web 热更新看不到效果。

## 4. 出 Release APK

这一步会先构建 Web 产物再打包，**必须整条跑**，不要只跑 `gradlew`：

```bash
npm run cap:sync:android
cd android && ./gradlew assembleRelease --no-daemon
```

产物：`android/app/build/outputs/apk/release/app-release.apk`

Windows 下把最后一步换成 `gradlew.bat assembleRelease`，或直接用 `npm run build:android:release`。

### 4.1 关于 `verifyWebAssetsFresh` 门禁

`assembleRelease` 会校验「入库的 Web 产物是否比源码新」。**只要改过 `package.json`（比如升版本号），这条门禁就会失败**，因为 `assets/public/index.html` 的时间戳落后了。

正确顺序永远是：先 `npm run cap:sync:android`，再 `assembleRelease`。跳过同步会直接报「网页源比入包资源新，APK 会打出旧界面」。

## 5. 签名（重要）

仓库里**不含**签名密钥，`android/keystore.properties` 也被 `.gitignore` 排除。清单见 `android/keystore.properties.example`，复制后填真实值：

```bash
cp android/keystore.properties.example android/keystore.properties
```

然后二选一：

- **沿用原密钥**（这样才能覆盖升级已装的 APK）：把原来机器上的 `.jks` 拷过来，`storeFile` 可以写绝对路径。当前这一版用的证书是 `CN=Tingyu Local`，SHA-256 指纹 `1e3e792b…c4a0cd`。
- **新生成密钥**：`keytool -genkeypair -v -keystore tingyu-release.jks -alias tingyu -keyalg RSA -keysize 2048 -validity 10000`。注意新密钥签名与原版不同，**装不上已装的应用**，必须先卸载。

## 6. 目录中哪些不是源码

以下都是构建产物或本地状态，仓库里没有，重新生成即可：

| 路径 | 生成方式 |
|---|---|
| `node_modules/` | `npm ci` |
| `dist/` | `npm run build:capacitor`（`cap:sync:android` 会触发） |
| `android/app/build/` | Gradle |
| `android/.gradle/` | Gradle |
| `android/app/src/main/assets/public/` | `cap sync android` 从 `dist/` 拷入 |
| `android/capacitor-cordova-android-plugins/` | `cap sync android` |

## 7. CI 流水线文件未入库（有意为之）

`.github/workflows/` 下的 6 个上游流水线（`codemap-sync.yml`、`docker-stack-publish.yml`、`pr-unit-tests.yml`、`triage-issues.yml`、`triage-pr.yml`、`triage-stale.yml`）**没有提交到本仓库**。它们仍在本机磁盘上，只是被 `.git/info/exclude` 排除（本地级忽略，不影响别人 clone）。

原因：GitHub 对 workflow 文件的推送有独立的 `workflow` scope 校验，仅有 `repo` 权限会被 remote 直接拒绝，报错为 `refusing to allow an OAuth App to create or update workflow ... without workflow scope`。这些流水线引用的是上游仓库的 secrets（DeepSeek 接口、通知渠道等），在你自己的私有仓里本来也跑不起来。

想启用 CI 时的做法：先给凭据补 `workflow` 权限（`gh auth refresh -h github.com -s workflow`），再把文件加回来：

```bash
git add -f .github/workflows/
git commit -m "ci: 启用流水线"
```

注意：clone 下来的仓库里没有这些文件，`npm test` 等本地脚本不受影响，但 GitHub Actions 页面会是空的。

## 8. 版本号

发版时同步改两处：`package.json` 的 `version` 与 `androidVersionCode`（后者必须自增，否则 Android 拒绝覆盖安装）。当前为 `1.5.325` / `541`。
