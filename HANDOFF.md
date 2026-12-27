# 开发交接

本机 main 跟踪仓库 [fengzi5422/PixelLab](https://github.com/fengzi5422/PixelLab) 的 origin/main。上级目录的五个原件保留作校验依据。原版标签 v2.0.0 不含后加的开发工具。继续工作时打开本文件所在目录，先检查 git status -sb 和 git log -3 --oneline，再查 TASKS.md 与 PROGRESS.md。

## 启动

在此目录使用 PowerShell。开发需要 Python 3（命令名 python），npm 快捷命令使用 Node.js 20+。本机已安装依赖，首次克隆或重新解压后用 npm ci --ignore-scripts 安装浏览器测试驱动。日常编辑和启动页面无需装包。

    npm run dev

访问 http://127.0.0.1:8080/ ，按 Ctrl+C 停止。若端口被占用，可用 python -m http.server 8081 --bind 127.0.0.1 --directory dist 。不要清空 dist/。

## 验证与交付

    npm test
    npm run test:browser
    npm run test:stress
    npm run release

第二条会先打包，再启动本机随机端口并顺序运行静态与单文件测试，完成后自动关闭服务。第三条包含大图，可替代第二条。默认使用系统 Chrome，若使用 Edge，先在 PowerShell 执行 $env:BROWSER_CHANNEL='msedge'。无浏览器驱动时按 docs/TESTING.md 手动打开测试页。保留日志可用 npm test *> out/core.log ，先确保 out/ 存在。

在 Git Bash 中分别运行 bash -n install.sh 与 bash -n scripts/switch-release.sh。仅部署 dist/ 或 out/ 中的静态包。打包会刷新 out/ 中同版本的产物，不能将输出目录指定为原件目录。新增文档和工具会改变源码包哈希，详见 DECISIONS.md。当前无待恢复的部署或数据迁移。

## 使用说明维护

README 汇总在线入口、本地运行、操作实例与算法导航。发布包通过 `scripts/release.py` 从清单打包。调整说明时同时核对静态目录、单文件版与下载页的入口。
