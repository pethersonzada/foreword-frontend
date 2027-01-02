#!/usr/bin/env python3
"""Generate Android icons from the existing Foreword web identity (Python + Pillow)."""
from pathlib import Path
from xml.etree import ElementTree as ET
import argparse
import io
import math
import re

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "apps/android/app/src/main/res"
SOURCE = ROOT / "web/public/icons/foreword-dark.svg"
SVG = "{http://www.w3.org/2000/svg}"
ANDROID = "http://schemas.android.com/apk/res/android"
DENSITIES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}


def identity():
    svg = ET.parse(SOURCE).getroot()
    assert svg.attrib["viewBox"] == "0 0 100 100"
    bg = svg.find(SVG + "rect").attrib["fill"]
    mark = svg.find(SVG + "path").attrib
    # This checked-in mark has two closed polygons with M/H/V/Z and implicit L commands.
    tokens = re.findall(r"[MHVLZ]|-?\d+(?:\.\d+)?", mark["d"])
    assert "".join(tokens) == re.sub(r"[\s,]+", "", mark["d"])
    polygons, points, pos, command = [], [], (0., 0.), None
    i = 0
    while i < len(tokens):
        if tokens[i].isalpha():
            command = tokens[i]; i += 1
        if command == "Z":
            assert len(points) >= 3
            polygons.append(points); points = []; command = None
            continue
        assert command in ("M", "L", "H", "V")
        if command in ("M", "L"):
            pos = float(tokens[i]), float(tokens[i+1]); i += 2
            command = "L"
        elif command == "H":
            pos = float(tokens[i]), pos[1]; i += 1
        else:
            pos = pos[0], float(tokens[i]); i += 1
        points.append(pos)
    assert not points and len(polygons) == 2
    assert all(math.hypot((x-50)*1.08, (y-50)*1.08) <= 33 for p in polygons for x,y in p)
    return bg, mark["fill"], mark["d"], polygons


def vector(color, path, background=None):
    # A 100-unit source is scaled to the 108dp adaptive canvas. Use the same
    # 72-unit crop for the legacy launcher and the mark inside the application.
    viewport = 72 if background else 108
    body = f'<path android:fillColor="{background}" android:pathData="M0 0 H72 V72 H0 Z"/>' if background else ""
    offset = -18 if background else 0
    body += f'<group android:scaleX="1.08" android:scaleY="1.08" android:translateX="{offset}" android:translateY="{offset}"><path android:fillColor="{color}" android:pathData="{path}"/></group>'
    return f'<vector xmlns:android="{ANDROID}" android:width="{48 if background else 108}dp" android:height="{48 if background else 108}dp" android:viewportWidth="{viewport}" android:viewportHeight="{viewport}">{body}</vector>\n'


def xml_assets():
    bg, fg, path, _ = identity()
    out = {
        "drawable/foreword_background.xml": f'<shape xmlns:android="{ANDROID}"><solid android:color="{bg}"/></shape>\n',
        "drawable/foreword_foreground.xml": vector(fg, path),
        "drawable/foreword_monochrome.xml": vector("#FFFFFFFF", path),
        "drawable/avc_launcher.xml": vector(fg, path, bg),
        "drawable/avc_splash.xml": f'<layer-list xmlns:android="{ANDROID}"><item android:drawable="@drawable/foreword_background"/><item android:width="108dp" android:height="108dp" android:gravity="center" android:drawable="@drawable/foreword_foreground"/></layer-list>\n',
        "values-v31/motion_theme.xml": f'<resources><style name="Theme.AVC" parent="android:style/Theme.Material.Light.NoActionBar"><item name="android:windowBackground">{bg}</item><item name="android:windowSplashScreenBackground">{bg}</item><item name="android:windowSplashScreenAnimatedIcon">@drawable/foreword_foreground</item></style></resources>\n',
    }
    for api in (26, 33):
        body = '<background android:drawable="@drawable/foreword_background"/><foreground android:drawable="@drawable/foreword_foreground"/>'
        if api == 33:
            body += '<monochrome android:drawable="@drawable/foreword_monochrome"/>'
        for name in ("ic_launcher", "ic_launcher_round"):
            out[f"mipmap-anydpi-v{api}/{name}.xml"] = f'<adaptive-icon xmlns:android="{ANDROID}">{body}</adaptive-icon>\n'
    return {RES / name: value.encode() for name, value in out.items()}


def png_assets():
    from PIL import Image, ImageDraw
    bg, fg, _, polygons = identity()
    out = {}
    for density, size in DENSITIES.items():
        n = size * 4
        for name, rounded in (("ic_launcher", False), ("ic_launcher_round", True)):
            im = Image.new("RGBA", (n, n), bg)
            draw = ImageDraw.Draw(im)
            for polygon in polygons:
                draw.polygon([((x*1.08-18)*n/72, (y*1.08-18)*n/72) for x,y in polygon], fill=fg)
            if rounded:
                alpha = Image.new("L", (n, n))
                ImageDraw.Draw(alpha).ellipse((0, 0, n-1, n-1), fill=255)
                im.putalpha(alpha)
            buf = io.BytesIO()
            im.resize((size, size), Image.Resampling.LANCZOS).save(buf, format="PNG", optimize=True)
            out[RES / f"mipmap-{density}/{name}.png"] = buf.getvalue()
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    files = xml_assets() | png_assets()
    for path, data in files.items():
        if args.check:
            assert path.read_bytes() == data, f"Stale asset: {path}"
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(f"{len(files)} Foreword Android assets {'verified' if args.check else 'generated'}")
