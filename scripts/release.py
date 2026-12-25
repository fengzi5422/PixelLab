#!/usr/bin/env python3
"""Build reproducible release artifacts from an explicit source allowlist."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "dist"
VERSION = (ROOT / "VERSION").read_text().strip()
PREFIX = f"PixelLab-{VERSION}"
DOCUMENTS = ["README.md", "LICENSE", "VERSION", "CONTRIBUTING.md", "CHANGELOG.md",
             "AGENTS.md", "TASKS.md", "PROGRESS.md", "HANDOFF.md", "ARCHITECTURE.md",
             "DECISIONS.md", ".gitattributes", "package.json", "package-lock.json",
             "scripts/check-browser.cjs",
             "nginx.conf.example", "install.sh", ".gitignore",
             "docs/GUIDE.html", "docs/DEPLOY.md", "docs/FLOWS.md", "docs/FREQUENCY.md", "docs/VISION.md", "docs/GRAPHICS.md", "docs/COMPARISON.md", "docs/3D.md", "docs/LEARNING.md", "docs/TESTING.md", "scripts/release.py",
             "scripts/switch-release.sh", "tests/index.html", "tests/core.test.cjs",
             "tests/browser.js"]
SAMPLES = ["lake", "demo0", "demo1", "demo2", "demo3"]


def b64(data):
    return base64.b64encode(data).decode("ascii")


def offline_page(html, scripts):
    """Use the hosted scripts verbatim, including the Worker and the testable engine."""
    logo = "data:image/svg+xml;base64," + b64((PUBLIC / "assets/mark.svg").read_bytes())
    html = html.replace("assets/mark.svg", logo)
    html = html.replace('<link rel="stylesheet" href="style.css">',
                        "<style>\n" + (PUBLIC / "style.css").read_text(encoding="utf8") + "</style>")
    html = re.sub(r'<script defer src="[\w.-]+"></script>\s*', '', html)
    samples = {k: b64((PUBLIC / f"assets/{k}.jpg").read_bytes()) for k in SAMPLES}
    parts = ['<script id="embeddedAssets" type="application/json">' +
             json.dumps(samples, separators=(',', ':')) + '</script>']
    hashes = []
    for name in scripts:
        code = (PUBLIC / name).read_text(encoding="utf8")
        if "</script" in code.lower():
            raise ValueError(f"Cannot safely embed {name}")
        digest = b64(hashlib.sha256(code.encode()).digest())
        hashes.append(f"'sha256-{digest}'")
        parts.append(f'<script id="inline-{Path(name).stem}">{code}</script>')
    policy = ("default-src 'none'; connect-src 'none'; worker-src blob:; "
              "img-src blob: data:; style-src 'unsafe-inline'; base-uri 'none'; "
              "form-action 'none'; script-src " + " ".join(hashes))
    html = re.sub(r'(<meta http-equiv="Content-Security-Policy" content=")[^"]+',
                  lambda m: m[1] + policy, html)
    # Finish the outer document before inserting JavaScript. The report
    # template inside academy.js also contains closing body/html tags.
    notice = (ROOT / "LICENSE").read_text(encoding="utf8")
    if html.count("</body>") != 1 or html.count("</html>") != 1:
        raise ValueError("Expected a single document in index.html")
    html = html.replace("</html>", "<!--\n" + notice + "-->\n</html>")
    html = html.replace("</body>", "\n".join(parts) + "\n</body>")
    for part in parts:
        if html.count(part) != 1:
            raise ValueError("Inline source changed during assembly")
    return html.encode("utf8")


def archive(path, files):
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as out:
        for name, src in sorted(files.items()):
            if src.is_symlink() or not src.is_file() or ROOT not in src.resolve().parents:
                raise ValueError(f"Missing or unexpected release input {src}")
            entry = zipfile.ZipInfo(name, date_time=(2026, 12, 25, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (0o100755 if src.suffix in {".sh", ".py"} else 0o100644) << 16
            data = src.read_bytes()
            if src.suffix not in {".jpg", ".png"}:
                data = data.replace(b"\r\n", b"\n")
            out.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(path) as check:
        if check.testzip() or set(check.namelist()) != set(files):
            raise RuntimeError("Archive read-back failed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "out")
    dest = parser.parse_args().out.resolve()
    dest.mkdir(exist_ok=True, parents=True)
    if not re.fullmatch(r"\d+\.\d+\.\d+", VERSION):
        raise ValueError("Invalid VERSION")
    html = (PUBLIC / "index.html").read_text(encoding="utf8")
    scripts = re.findall(r'<script defer src="([\w.-]+)"></script>', html)
    if not {"engine.js", "frequency.js", "spectrum.js", "vision.js", "vision-ui.js", "graphics.js", "graphics-ui.js", "compare.js", "compare-ui.js", "scene.js", "render3d.js", "scene-ui.js", "courses.js", "course-lab.js", "academy.js", "studio.js", "app.js", "start.js"}.issubset(scripts):
        raise ValueError("Entry scripts not found")
    if (PUBLIC / "LICENSE.txt").read_text() != (ROOT / "LICENSE").read_text():
        raise ValueError("Update dist/LICENSE.txt to match LICENSE")
    names = ["index.html", "style.css", "assets/mark.svg", "LICENSE.txt", *scripts,
             *(f"assets/{k}.jpg" for k in SAMPLES)]
    if len(names) != len(set(names)):
        raise ValueError("Duplicate script or asset in release")
    actual = {f.relative_to(PUBLIC).as_posix() for f in PUBLIC.rglob("*") if f.is_file()}
    if actual != set(names):
        raise ValueError(f"Review static file list: {sorted(actual ^ set(names))}")
    public = {name: PUBLIC / name for name in names}
    source = {PREFIX + "/" + name: ROOT / name for name in DOCUMENTS}
    source.update({PREFIX + "/dist/" + name: file for name, file in public.items()})
    site_path = dest / f"{PREFIX}-static.zip"
    source_path = dest / f"{PREFIX}-source.zip"
    single_path = dest / f"{PREFIX}-offline.html"
    archive(site_path, public)
    archive(source_path, source)
    single_path.write_bytes(offline_page(html, scripts))
    guide_path = dest / f"{PREFIX}-guide.html"
    guide_path.write_bytes((ROOT / "docs/GUIDE.html").read_text(encoding="utf8").encode("utf8"))
    artifacts = [site_path, source_path, single_path, guide_path]
    manifest = "".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n"
                       for p in artifacts)
    (dest / f"{PREFIX}-SHA256SUMS.txt").write_bytes(manifest.encode("ascii"))
    print(manifest, end="")


if __name__ == "__main__":
    main()
