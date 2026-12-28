# 期末自测（本地 / GitHub Pages 离线 PWA）

纯静态期末刷题工具，内置 4 门课程（新媒体 207 题、服务器 152 题、JavaScript 62 题、Python 64 题，共 485 题）与考前速查抽屉，支持桌面与手机端离线使用。

## 部署到 GitHub Pages（3 步）

1. 在 GitHub 新建一个 **Public** 仓库（例如 `final-exam-quiz`）。
2. 在本目录打开终端推送代码：
   ```bash
   git init
   git add .
   git commit -m "init final exam quiz"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
3. 打开仓库 **Settings -> Pages**，在 **Build and deployment** 下选择 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)`，保存等待约 1 分钟即可通过 `https://<你的用户名>.github.io/<仓库名>/` 访问。

## 手机端安装（离线可用）

- **Android（Chrome / Edge）**：打开网址，点击浏览器右上角菜单 ->「安装应用」或「添加到主屏幕」。
- **iOS（Safari）**：打开网址，点击底部分享按钮 ->「添加到主屏幕」。
- 首次加载完成后，断网或不开代理也可直接离线刷题；换设备时使用顶部「导出 / 导入」同步进度 JSON。

## Contributors

- **KrisXD233** — 题库整理、需求规划与产品体验验收
- **Antigravity** — 题库解析、前端刷题引擎、PWA 离线化与手机端适配

