# 04 · APK 打包与核验清单

## 1. 本机工具链（已就位）

| 工具 | 版本 / 路径 | 用途 |
| --- | --- | --- |
| JDK | 17.0.21.1+2，`C:\dev\jdk\jdk-17.0.21.1+2` | 编译 Java、运行打包工具 |
| Android SDK | `C:\dev\android-sdk` | 编译平台与构建工具 |
| 编译平台 | `platforms\android-34` | compileSdk / targetSdk 34 |
| 构建工具 | `build-tools\33.0.1`、`34.0.0` | aapt / d8 / apksigner |
| Gradle | 8.2.1（wrapper 缓存） | 自动化构建 |
| AGP | 8.1.4 | Android Gradle 插件 |

> 验证环境：`java -version`、`aapt dump badging` 可用；Gradle 未单独配 PATH，通过缓存分发包的 `gradle.bat` 调用。

## 2. WebView 壳工程结构

```
SkiSafariApp/
├── settings.gradle            # 仓库源、根工程名、include ':app'
├── build.gradle              # AGP 版本声明（8.1.4，apply false）
├── gradle.properties          # JVM 内存、AndroidX、非传递 R 类
├── local.properties           # sdk.dir=C:\dev\android-sdk
└── app/
    ├── build.gradle           # namespace / applicationId / minSdk / targetSdk / 版本号
    └── src/main/
        ├── AndroidManifest.xml
        ├── assets/index.html # 游戏单文件（内嵌全部 CSS/JS）
        ├── java/com/doubao/skisafari/MainActivity.java
        └── res/values/strings.xml
```

### 2.1 关键配置（`app/build.gradle`）

```gradle
plugins { id 'com.android.application' }

android {
    namespace 'com.doubao.skisafari'
    compileSdk 34

    defaultConfig {
        applicationId "com.doubao.skisafari"
        minSdk 22
        targetSdk 34
        versionCode 1
        versionName "1.0"
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}
```

### 2.2 屏幕方向

`AndroidManifest.xml` 中主活动设置：

```xml
android:screenOrientation="landscape"
android:configChanges="orientation|screenSize|keyboardHidden|smallestScreenSize|screenLayout"
```

跑酷为横屏；`configChanges` 避免旋转 / 尺寸变化时重建页面。

### 2.3 MainActivity 要点

- 开启 `JavaScriptEnabled`、`DomStorageEnabled`、`DatabaseEnabled`。
- 允许文件访问 `setAllowFileAccess(true)`，加载 `file:///android_asset/index.html`。
- 返回键优先 WebView 后退，无后退历史再交回系统。
- `onDestroy` 销毁 WebView 释放资源。

## 3. 编译命令（PowerShell）

```powershell
$env:JAVA_HOME = 'C:\dev\jdk\jdk-17.0.21.1+2'
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$gradle = 'C:\Users\Administrator\.gradle\wrapper\dists\gradle-8.2.1-all\d8pvvlun5bx6sdtwqhf8y9z4b\gradle-8.2.1\bin\gradle.bat'

Set-Location 'C:\dev\SkiSafariApp'
& $gradle clean assembleDebug --no-daemon --stacktrace
```

产物：`app\build\outputs\apk\debug\app-debug.apk`。

> 脚本文件建议保存为 `.ps1`，执行用：
> `powershell -NoProfile -ExecutionPolicy Bypass -File 构建脚本.ps1`
> 注意：PowerShell 5.1 读取**无 BOM 的 UTF-8 脚本**会把中文路径 / 中文文案读成乱码；脚本内若必须出现中文，保存时带 UTF-8 BOM，或改用纯英文路径 + 代码方式拼接中文。

## 4. 产物核验清单

打包后逐项核验：

- [ ] APK 可解压，条目完整（`classes.dex`、`classes2.dex`、`assets/index.html`、`AndroidManifest.xml`、`resources.arsc`、签名文件）
- [ ] 解出 `assets/index.html`，包含游戏关键标记（如 `terrainY` / 主循环函数）
- [ ] HTML 内 **无任何 `http://` / `https://` 外链**，离线可跑
- [ ] `aapt dump badging` 包名、版本号、标签、minSdk / targetSdk 正确
- [ ] 屏幕方向为横屏，应用名显示正确
- [ ] 真机安装后：触摸跳跃正常、横屏无黑边、返回键行为正确、无控制台报错
- [ ] 清除应用数据后重进，最高分仍按预期行为（原型存 localStorage，随应用数据清除）

### 4.1 解压核验（PowerShell 示例）

```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
$apk = '路径\app-debug.apk'
$zip = [System.IO.Compression.ZipFile]::OpenRead($apk)
$zip.Entries | ForEach-Object { $_.FullName }
$entry = $zip.Entries | Where-Object { $_.FullName -eq 'assets/index.html' }
$reader = New-Object System.IO.StreamReader($entry.Open())
$html = $reader.ReadToEnd()
$reader.Close(); $zip.Dispose()
# 检查关键标记与外链数量
```

### 4.2 读取 badging

```powershell
$aapt = 'C:\dev\android-sdk\build-tools\34.0.0\aapt.exe'
& $aapt dump badging $apk | Select-String 'package:|application-label:|sdkVersion:|targetSdkVersion:'
```

## 5. 版本号管理

| 字段 | 规则 |
| --- | --- |
| `versionCode` | 整数，每次提审 / 发版递增 |
| `versionName` | 展示版本，如 `1.0`、`1.1`；debug 包自动带 `-debug` 后缀 |
| 导出文件名 | 用英文文件名，如 `SkiSafari-v1.0.apk`，避免中文文件名在下载 / 安装链路出问题 |

## 6. 调试包与正式包

- 当前产物为 **debug 证书**签名，仅用于自测，不能直接上架。
- 正式上架需生成自有 release keystore：

```powershell
keytool -genkeypair -v -keystore skisafari-release.jks `
  -keyalg RSA -keysize 2048 -validity 36500 `
  -alias skisafari
```

- 在 `app/build.gradle` 配置 `signingConfigs`，`release` 构建类型引用该签名。
- **keystore 文件与密码必须备份**；丢失后无法给已上架应用推送更新。

## 7. 常见坑

- **相对路径裂图 / 裂资源**：原型素材全部内联，不写死 `file:///` 绝对路径；后续加贴图时同样走本地 `assets` 或内联。
- **WebView 音频自动播放**：首次触摸后再初始化 / 恢复 `AudioContext`，不要在 `onCreate` 直接播放。
- **物理返回键**：不要直接退出 App，先回退游戏内状态（菜单 / 结算）。
- **刘海屏 / 手势条**：用 `env(safe-area-inset-*)` 留安全区，避免按钮被遮挡。
- **明文流量**：单机游戏关闭明文 HTTP，不申请无关权限。
- **脚本中文乱码**：PS 5.1 下优先让脚本只含英文，中文路径由 Write 工具直接落盘，不在脚本里拼中文。
- **低版本 WebView**：minSdk 22 起需在 Android 8/9 机型实测 CSS 与 JS 特性，不只看最新模拟器。

## 8. 发布前材料预留

- 应用图标（自适应前景 / 背景分层）、启动页
- 游戏截图、宣传文案、简介
- 隐私政策链接、用户协议
- 若含广告 / 内购：对应 SDK 接入与合规说明；纯免费单机也按商店要求准备软著等材料
