# 系统架构

## 从页面到像素

1. dist/index.html 按顺序加载普通延迟脚本，共享页面作用域。app.js 连接界面和文档操作，start.js 调用 examples() 初始化样图。
2. tools.js 定义参数和教学信息。state.js 保存操作栈、当前位置及预览，撤销和重做引用已安装的栈。每张图的原图、草稿和历史随页面关闭而消失。
3. engine.js 负责解码、尺寸推导、像素处理、直方图和编码。计算线程加载 frequency.js、vision.js、graphics.js。页面和 Worker 共享算法实现，修改时需验证两条路径。
4. batch.js 处理批量操作，flow.js 与 recipe.js 支持流程复用。导出包含有效预览，多图以 ZIP 下载。模板、课程记录与笔记使用浏览器本地存储。

## 实验与教学

| 入口 | 主要文件及边界 |
| --- | --- |
| 像素与卷积 | lesson.js、kernel.js 对照实际取样和标准样例 |
| 频域与视觉 | spectrum.js 展示 FFT，vision-ui.js 读取分析结果 |
| 几何和比较 | graphics-ui.js 编辑变换，compare.js 与 compare-ui.js 负责误差和差异图 |
| 三维 | scene.js 处理几何，render3d.js 提供 WebGL 与软件路径，scene-ui.js 将渲染图送回工作台 |
| 课程 | courses.js、course-lab.js、academy.js 组织练习、验证与报告 |

## 交付边界

仅公开 dist/。scripts/release.py 按清单生成静态 ZIP、源码 ZIP、内嵌资源和 Worker 的离线 HTML、手册及校验清单。tests/core.test.cjs 在 Node 上下文加载产品代码，tests/browser.js 在同源 iframe 中验证真实页面、计算线程和下载内容。完整模块约定见 CONTRIBUTING.md。
