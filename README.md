# GameProgressMonitor · 纳萨力克北境总工程知识库

- **在线访问（GitHub Pages）**：https://yyzqq016gmai.github.io/game-progress-monitor/
- **大文件下载（>100 MB，最大 2 GB）**：https://github.com/yyzqq016gmai/game-progress-monitor/releases

## 核心能力

1. **5 系统 × 5 AI × 5 字段知识树**：涵盖 `叙事 / 经济 / 战斗 / 心流 / 笔段` × `DeepSeek / GPT / Claude / Hermes / GoodBot` × `制作进度 / 后续制作方向 / 负责的制作内容 / 使用的技能 / 待做项`，以及 `总工程/进度总览`。
2. **文件直链下载区（`downloads/`）**：≤ 100 MB 的文件上传到 `downloads/` 后自动生成固定 HTTPS 下载直链；> 100 MB 的大文件请发布到 GitHub Releases。
3. **网页端 / 外网 AI 令牌直传**：支持通过 GitHub Contents API 直接提交 Markdown 进度文档或上传文件到 `downloads/`，并支持浏览器本地「上传密码」加密保管 Fine-grained PAT（Web Crypto PBKDF2 + AES-GCM）。
4. **GitHub Actions 自动重建索引并部署**：每次 `main` 分支有新提交，自动运行 `python3 tools/build_index.py` 并更新 GitHub Pages（约 1 分钟内生效）。
