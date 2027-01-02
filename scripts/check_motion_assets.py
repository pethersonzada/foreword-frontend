#!/usr/bin/env python3
"""Portable release gate for the committed Motion assets (stdlib only)."""
import json, math, re, struct
from pathlib import Path
from xml.etree import ElementTree as ET
P=Path(__file__).resolve().parents[1]
RES=P/"apps/android/app/src/main/res"
NS="{http://schemas.android.com/apk/res/android}"
def xml(p): return ET.parse(p).getroot()
def size(p):
    with p.open("rb") as f: data=f.read(24)
    assert data[:8]==b"\x89PNG\r\n\x1a\n", p
    return struct.unpack(">II",data[16:24])
source=P/"brand/motion.svg"
s=xml(source)
assert s.attrib["viewBox"]=="0 0 108 108"
web_motion=xml(P/"web/public/motion.svg")
assert web_motion.attrib["viewBox"] == s.attrib["viewBox"]
for id in ("background", "primary", "secondary", "motion"):
    assert ET.tostring(web_motion.find(f".//*[@id='{id}']")) == ET.tostring(s.find(f".//*[@id='{id}']"))
paths=[s.find(f".//*[@id='{id}']").attrib["d"] for id in ("primary","secondary")]
for data in paths:
    nums=[float(x) for x in re.findall(r"-?\d+(?:\.\d+)?",data)]
    assert all(math.hypot(x-54,y-54)<=33 for x,y in zip(nums[::2],nums[1::2]))
from generate_foreword_android_assets import xml_assets, DENSITIES
for path, expected in xml_assets().items():
    assert path.read_bytes() == expected, f"Stale Foreword Android XML: {path}"
for density,n in DENSITIES.items():
    for name in ["ic_launcher","ic_launcher_round"]:
        assert size(RES/f"mipmap-{density}/{name}.png")== (n,n)
android_manifest=xml(P/"apps/android/app/src/main/AndroidManifest.xml").find("application")
assert android_manifest.attrib[NS+"icon"]=="@mipmap/ic_launcher"
assert android_manifest.attrib[NS+"roundIcon"]=="@mipmap/ic_launcher_round"
assert not list((RES/"drawable").glob("avc_motion_*.xml")), "Old Android Motion drawables remain"
manifest=json.loads((P/"web/public/manifest.webmanifest").read_text())
assert manifest["short_name"]=="Foreword" and manifest["name"]=="Foreword"
for item in manifest["icons"]:
    n=int(item["sizes"].split("x")[0]); assert size(P/"web/public"/item["src"].lstrip("/"))==(n,n)
print("Foreword: adaptive variants, vector parity, raster sizes and historical Motion geometry PASS")
