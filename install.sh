#!/usr/bin/env bash
# Install into a dedicated Nginx virtual host. Run on the target Linux server.
set -euo pipefail
cd -- "$(dirname -- "$0")"
host=${1:-}
if [[ ! "$host" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ || "$host" == *..* || ${#host} -gt 253 ]]; then
  echo '请在命令后面提供服务器公网 IPv4 地址或域名，不含协议或路径。' >&2
  exit 2
fi
for file in index.html engine.js frequency.js vision.js vision-ui.js graphics.js graphics-ui.js compare.js compare-ui.js scene.js render3d.js scene-ui.js courses.js course-lab.js academy.js studio.js; do
  [[ -r "dist/$file" ]] || { echo "找不到 dist/$file，请检查站点文件。" >&2; exit 1; }
done
if (( EUID != 0 )); then echo "请使用 sudo bash install.sh $host 运行。"; exit 1; fi
root=/var/www/pixellab
conf=/etc/nginx/conf.d/pixellab.conf
if [[ -e "$conf" || -L "$conf" || -e "$root" || -L "$root" ]]; then
  echo '已有同名站点或目录，已停止以免覆盖。请按 README 手动更新。' >&2; exit 1
fi
if [[ -d /www/server/panel || -d /www/server/nginx ]]; then
  echo '检测到服务器面板。请在面板建立纯静态站点并上传 dist 内的文件。'; exit 1
fi
command -v systemctl >/dev/null || { echo '此脚本需要 systemd。可使用已有静态站点。'; exit 1; }
if ! command -v nginx >/dev/null || ! command -v curl >/dev/null; then
  if command -v apt-get >/dev/null; then
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends nginx curl
  elif command -v dnf >/dev/null; then dnf install -y nginx; command -v curl >/dev/null || dnf install -y curl
  elif command -v yum >/dev/null; then yum install -y nginx; command -v curl >/dev/null || yum install -y curl
  else echo '请先安装 Nginx 和 curl。'; exit 1; fi
fi
nginx -t
[[ -d /etc/nginx/conf.d ]] || { echo '未找到标准的 Nginx 配置目录。请参照 README 手动部署。'; exit 1; }
bash scripts/switch-release.sh "$root" install
if command -v restorecon >/dev/null; then restorecon -R "$root" || true; fi
rollback(){
  echo '验证未通过，停用本次新增配置。保留静态文件以供排查。' >&2
  mv "$conf" "$conf.disabled-$(date +%s)"
  nginx -t && systemctl reload nginx || true
}
sed "s/PIXELLAB_HOST/$host/g" nginx.conf.example > "$conf"
trap rollback ERR
nginx -t
systemctl enable nginx
if systemctl is-active --quiet nginx; then systemctl reload nginx; else systemctl start nginx; fi
sleep 1
curl --noproxy '*' -fsS --max-time 6 -H "Host: $host" http://127.0.0.1/ | cmp -s dist/index.html -
for file in engine.js frequency.js vision.js vision-ui.js graphics.js graphics-ui.js compare.js compare-ui.js scene.js render3d.js scene-ui.js courses.js course-lab.js academy.js studio.js; do
  curl --noproxy '*' -fsS --max-time 6 -H "Host: $host" "http://127.0.0.1/$file" | cmp -s "dist/$file" -
done
trap - ERR
echo "服务器本机验证成功。请从外网检查 http://$host/ 并为正式域名配置 HTTPS。"

