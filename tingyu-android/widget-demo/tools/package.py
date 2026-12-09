"""Build local-only Xiaomi MAML theme packages and the APK's matching web assets."""
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import json
import shutil
import sys
import xml.etree.ElementTree as ET

from PIL import Image, ImageDraw, ImageFont

DEMO = Path(__file__).resolve().parents[1]
DIST = DEMO / "dist"
THEME_STAGE = DEMO.parent / "theme-stage"
PREFIX = "https://cdn.jsdmirror.cn/npm/@fontsource/noto-serif-sc@5.2.9/files/"


def archive(files):
    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=6) as package:
        for name, data in sorted(files.items()):
            package.writestr(name, data)
    return output.getvalue()


def description(widget):
    root = ET.Element("theme")
    fields = {
        "version": "1", "uiVersion": "12", "author": "听屿", "designer": "听屿",
        "title": "听屿歌词舞台 4×2", "description": "小米桌面 Web 歌词舞台独立演示",
    }
    if widget:
        fields.update(resourceType="widgets", typeTag="其他", editable="0", frame="0")
    for key, value in fields.items():
        ET.SubElement(root, key).text = value
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def preview_image():
    # The picker thumbnail is packaging metadata. The live widget uses only the Web renderer.
    image = Image.new("RGB", (948, 440), "#100b08")
    draw = ImageDraw.Draw(image)
    fonts = Path("C:/Windows/Fonts")
    serif = ImageFont.truetype(str(fonts / "simsun.ttc"), 64)
    sans = ImageFont.truetype(str(fonts / "msyh.ttc"), 25)
    draw.text((474, 194), "听屿歌词舞台", fill="#ffefcc", anchor="mm", font=serif)
    draw.text((474, 287), "4 × 2", fill="#efa954", anchor="mm", font=sans)
    png = BytesIO()
    image.save(png, format="PNG")
    return png.getvalue()


def package(output):
    output.mkdir(parents=True, exist_ok=True)
    dist = {p.relative_to(DIST).as_posix(): p.read_bytes() for p in DIST.rglob("*") if p.is_file()}
    dist.pop("module-audit.json")
    for name, data in list(dist.items()):
        if name.endswith(".css"):
            dist[name] = data.decode("utf-8").replace(PREFIX, "../fonts/").encode("utf-8")
    for path in (THEME_STAGE / "fonts").glob("*.woff2"):
        dist["fonts/" + path.name] = path.read_bytes()
    for path in (THEME_STAGE / "licenses").glob("*.txt"):
        dist["licenses/" + path.name] = path.read_bytes()
    catalog = (DEMO / "generated/catalog.json").read_bytes()
    dist["catalog.json"] = catalog
    root = DEMO / "build/android-assets/desktop-widget"
    if root.is_dir():
        shutil.rmtree(root)
    for name, data in dist.items():
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    files = {"web/" + name: data for name, data in dist.items() if name != "control.html"}
    for name in ("host.html", "maml-host.js", "maml-host.css"):
        files["web/" + name] = (DEMO / "maml" / name).read_bytes()
    manifest = (DEMO / "maml/manifest.xml").read_bytes()
    files["manifest.xml"] = manifest
    thumbnail = preview_image()
    variants = [
        ("tingyu-desktop-4x2.mtz", "widget_4x2", True,
         {"preview/widget_4x2.png": thumbnail, "preview/widget_4x2_dark.png": thumbnail}),
        ("tingyu-desktop-4x2-clock-preview.mtz", "clock_2x4", False, {"preview/preview_clock_2x4_0.png": thumbnail}),
    ]
    for name, module, is_widget, previews in variants:
        if not is_widget:
            clock = ET.fromstring(manifest)
            clock.tag = "Clock"
            clock.set("type", "awesome")
            clock.insert(0, ET.Element("Button", name="clock_button", w="0", h="0"))
            files["manifest.xml"] = ET.tostring(clock, encoding="utf-8", xml_declaration=True)
        path = output / name
        path.write_bytes(archive({"description.xml": description(is_widget), module: archive(files), **previews}))
        with ZipFile(path) as mtz:
            assert mtz.testzip() is None
            with ZipFile(BytesIO(mtz.read(module))) as inner:
                assert inner.testzip() is None and inner.read("web/catalog.json") == catalog
                assert ET.fromstring(inner.read("manifest.xml")).tag == ("Widget" if is_widget else "Clock")
    (output / "stage-catalog.json").write_text(json.dumps(json.loads(catalog), ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    package(Path(sys.argv[1]).resolve())
