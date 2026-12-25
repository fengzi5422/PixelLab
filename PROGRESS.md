# 进度日志

## 2026-12-25 · P0 初始化

已完成。原始提交 6cc2876，标签 v2.0.0。原件四项 SHA256 校验通过。修改开发配置前，使用原版脚本重建的四项产物和校验清单均与上级目录一致。

| 本机基线 | 结果 |
| --- | --- |
| Node.js 22.19.0 核心测试 | 57 通过，0 失败，0 跳过 |
| Git Bash 语法检查 | install.sh、scripts/switch-release.sh 均通过，未运行安装 |
| Chrome 159.0.8154.113 静态版 | 58/58，包含大图 |
| 同一 Chrome 单文件版 | 58/58，包含大图，使用本机 HTTP |
| 工具链 | Windows，Git 2.54.0.windows.1，Python 3.13.13，npm 10.9.3 |

Git Bash 在沙箱内启动失败，改在沙箱外运行 bash -n 复核成功。首轮浏览器输出见本机 out/browser.log，核心与复测日志见 out/core.log、out/stress.log。日志随 out/ 清理，不纳入版本控制。未执行移动端真机、文件协议下载或线上部署验收。

## 2026-12-25 · GitHub 托管

已将 main（首次推送 d3206ac）与 v2.0.0（6cc2876）推送至私有仓库 fengzi5422/PixelLab。通过 git ls-remote 核验分支与标签，默认分支为 main。此次仅更新交接记录，未修改产品或重跑功能测试。
