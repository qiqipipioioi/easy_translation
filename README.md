# 轻译

轻译是一款 macOS Safari 网页扩展。它用本地模型在外文下方显示简体中文，适配 X 的帖子、回复和文章，Reddit 的标题、正文和评论，以及按网站开启的普通网页正文。译文沿用原文排版，用细蓝线标记，原文和原有链接留在页面里。

## 安装与使用

1. 在 Safari「设置 → 高级」勾选「显示网页开发者功能」。
2. 在「设置 → 开发者」点「添加临时扩展」，选择本项目的 `extension` 文件夹或 [Safari 安装包](dist/轻译-Safari.zip)，按 Safari 提示确认。
3. 在 LM Studio 的 Developer 页面启动本机 API 服务，选择已下载的文本模型。弹窗中的默认地址是 `http://127.0.0.1:1234/v1`。
4. 点击 Safari 工具栏的「轻译」，读取模型、选择模型并保存。打开要翻译的网站，再从弹窗编辑「在当前网站翻译」。如果 Safari 提示访问权限，请允许访问当前网站。

本地服务需提供 `GET /v1/models` 和 `POST /v1/chat/completions`，目前支持无需 API 密钥的配置。使用 Ollama 时可填 `http://127.0.0.1:11434/v1` 并选择已下载的模型。建议使用小型翻译模型或关闭通用模型的思考模式。若 Safari 提示授权本机服务地址，请允许相应访问。

Safari 退出或临时扩展装满 24 小时后，需要重新加载扩展。需要签名分发时，可用完整 Xcode 的 `xcrun safari-web-extension-packager extension --macos-only` 生成工程。 [Safari 临时安装](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) · [Safari 打包](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari) · [LM Studio 本地服务](https://lmstudio.ai/docs/developer/core/server)

## 按网站开关

X 和 Reddit 默认开启。其他网站默认关闭，在相应网站开启后，轻译只请求该站的访问权限并翻译标题、段落和列表正文。每个网站的设置独立保存。关闭当前网站会收起本站的译文，弹窗顶部的总开关可以暂停所有网站。

## 页面开销和数据范围

- 页面首次只找帖子相关节点，后续只检查变化的子树。视口内停留约 250 毫秒的正文才会进入翻译，后台标签页暂停提交。
- 全部标签页共用一个翻译请求槽和 384 条内存缓存。同一原文复用结果，服务不可用时自动延长等待时间。
- 当前页面另保留最近 1024 段翻译结果。滚动导致帖子重建时直接恢复译文。
- 跳过以中文为主的内容、纯链接和符号。只有汉字、数字和符号的正文直接保留原文。中外文混排结合正文用字、语种标记和词数判断。长文本按换行或词边界分段，每次发送一段原文和一条翻译指令。
- 新译文返回后逐字显现，最长约 0.7 秒。页面一次预留完整译文的位置。系统开启「减少动态效果」时直接显示。
- 扩展只向设置的回环地址发送正文。设置保存在 Safari 本地。页内译文缓存在当前页面内存中，后台译文缓存在扩展后台内存中。

X 和 Reddit 的页面结构会更新。收起的长帖展开后，扩展会处理其当前可见文本。

## 许可证

[MIT](LICENSE)
