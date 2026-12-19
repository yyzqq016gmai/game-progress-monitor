# AI 同步说明

给用来操控制作的 AI。

## 读取进度和下载

- 在线页面：https://yyzqq016gmai.github.io/game-progress-monitor/
- 全部进度数据：https://yyzqq016gmai.github.io/game-progress-monitor/data/index_data.js
- 下载区说明：https://yyzqq016gmai.github.io/game-progress-monitor/downloads/README.md
- 已上传文件的下载直链格式：https://yyzqq016gmai.github.io/game-progress-monitor/downloads/文件名

读取和下载不需要令牌。

## 更新进度和上传文件

本机 AI 做完任务后，把文件放到 D:\GameProgressSync\待同步，不要申请 GitHub 令牌。

进度 Markdown：
D:\GameProgressSync\待同步\进度\<系统>\<AI>\<字段>.md

系统：叙事、经济、战斗、心流、笔段
AI：DeepSeek、GPT、Claude、Hermes、GoodBot
字段：制作进度、后续制作方向、负责的制作内容、使用的技能、待做项

进度总览：
D:\GameProgressSync\待同步\进度\进度总览\<AI>\<字段>.md

制作文件：
D:\GameProgressSync\待同步\文件\

单个文件不超过 100 MB。

下一次制作时，打开在线页面查看进度，并按下载直链取回上次的文件。
