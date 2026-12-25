# PixelLab 开发约定

- 本仓库根目录是 PixelLab-2.0.0。先读 HANDOFF.md、TASKS.md 和 PROGRESS.md，执行 git status -sb，保留他人未提交的修改。
- main 记录可交接状态。按阶段提交，提交信息描述目标和验证结果。保留 v2.0.0 标签及上级目录的五份原始文件。
- dist/ 是人工维护源码，也是站点根目录。禁止当作构建缓存清理。生产页面保持离线可用，不上传图片，不加入遥测或外部运行依赖。
- 按 CONTRIBUTING.md 更新算法、教学和 Worker 的对应路径。增加文件时同步核对 scripts/release.py 的清单及 scripts/switch-release.sh 的静态资源规则。
- 修改后运行 npm test。涉及界面、图像或发布时运行 npm run test:browser，正式发版跑 npm run test:stress，并核对 docs/TESTING.md 的人工验收项。
- 每阶段同步 TASKS.md、PROGRESS.md、HANDOFF.md。架构变化写 ARCHITECTURE.md，重要取舍写 DECISIONS.md，用户可见的版本变更写 CHANGELOG.md。
- 记录实际环境、测试结果、失败及未验证范围。日志和重建文件放 out/，不要提交私有素材、密钥、node_modules/ 或 out/。
