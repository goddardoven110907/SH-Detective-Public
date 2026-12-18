# 精读小侦探 SH-Detective

一个给小学低年级孩子用的**强制精读**训练网页 app：完全离线、单文件、不需要安装、不需要账号。

**在线试玩**：<https://goddardoven110907.github.io/SH-Detective-Public/>（GitHub Pages；本地/离线玩法见下方「快速开始」）。

## 它怎么逼孩子真读

五步链必须走完，每一步都是硬门槛：

1. **通读**：按钮 25 秒后才解锁（按钮上方实时倒计时；手机上完成按钮在底部常驻），不给扫读机会。
2. **精读**：逐字按顺序点读，点一个亮一个，跳字会提示。
3. **细节题**：4 道题，答对 75% 才放行。
4. **摘抄**：至少选中 2 句，**每句都要挑一个理由**，还要在原文里点一句「这就是我的依据」，才允许带走宝藏。
5. **誊抄领星**：抄到纸质本上之后回来领星。

另有：家长中心（整本 TXT 导入 → 自动分课、自动选精读段、自动挖空出题）、宝藏本（摘抄本可听读）、拼音注音（可关）、FSRS 复习排程、等级图鉴、句子排排队小游戏。

## 快速开始

```
python build.py          # 生成 dist/sh-detective.html
```

用浏览器打开 `dist/sh-detective.html` 即可。要放到 iPad 上用，把这个文件传到设备，用 Safari 打开；或在局域网起一个静态服务器。

只有构建需要 Python 3；运行产物零依赖（拼音库与 FSRS 库都已内联）。

## 导入自己的书

家长中心 → 导入整本 TXT。首行可以写成 `书名|作者|版本`（元数据，不会进正文），其余按章节标题自动分课。

## 内置读物与许可

代码与内置的 12 篇原创短故事：**MIT License**（见 LICENSE）。

书库只放许可明确的读物，每本的原许可如下；再分发时请保留这些署名：

| 书 | 许可 | 署名 |
|---|---|---|
| StoryWeaver 中文分级读物（50 篇） | CC-BY 4.0 | Pratham Books / StoryWeaver |
| 伊索寓言（林纾原本·简体） | 公有领域 | 林纾、陈家麟 1902 年译本 |
| 儿童童话故事集（Cloze-RC·人工卷） | CC-BY-SA 4.0 | Cloze-RC 项目 |
| 儿童童话故事集（Cloze-RC·网络卷） | CC-BY-SA 4.0 | Cloze-RC 项目 |

完整第三方声明、来源链接与许可文本见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

**不要**把自己的版权书加进 `ALLOW_BOOKS`——这个仓库是公开的。

## 设计约束（改代码前先读）

- 完全离线单文件，不装新依赖（拼音与 FSRS 都已内联）。
- 平板与旧 iPad Safari 要能跑：不用 lookbehind 断言、不用可选链之类的老引擎不认的语法。
- `src/app.js` 是 ES5 风格（var / function），没有构建工具。
- 孩子进度存在 localStorage（约 5 MB 上限），导入前会预估体积并拦截。
- 数据格式只加字段不改语义，老进度不能坏。

## 目录

```
src/app.js        全部逻辑（ES5）
src/style.css     样式
src/index.html    壳
build.py          内联打包 + 自检 + 冒烟
tools/smoke_page.js  DOM 垫片冒烟测试
THIRD-PARTY-NOTICES.md 第三方读物与组件许可/署名
books/            白名单内的 4 本读物
assets/data/stories.json  12 篇内置短故事
assets/vendor/    拼音库、FSRS 库
```
