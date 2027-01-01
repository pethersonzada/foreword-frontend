"""Regression checks for the pinned backend progress parser."""
from pathlib import Path
import re

renderer = Path("web/atelier/render.mjs").read_text()
backend_pattern = re.compile(r"AVC_RENDER frames_progress done=[0-9]{1,4} total=[0-9]{1,4} elapsed_ms=[0-9]{1,10} drain_ms=[0-9]{1,10}")
line = re.search(r"console\.log\(`(AVC_RENDER frames_progress[^\n]+)`\)", renderer)
assert line, "Missing production frame progress line"
template = line.group(1)
def interpolate(done=30, total=939, elapsed=1000, drain=0):
    value = template
    for expression, number in [
        ("metrics.length", done), ("frames.length", total),
        ("Math.round(now-begun)", elapsed), ("Math.round(encoderDrainMs)", drain),
    ]:
        value = value.replace("${"+expression+"}", str(number))
    assert "${" not in value, "Unrecognized expression in progress protocol"
    return value
assert backend_pattern.fullmatch(interpolate()), "Backend ignores progress event"
assert backend_pattern.fullmatch(interpolate(done=939,total=939,elapsed=321000,drain=2))
assert backend_pattern.fullmatch(interpolate(done=1,total=939,elapsed=1,drain=0))
assert backend_pattern.fullmatch(interpolate(done=30,total=939,elapsed=15000,drain=0))
assert backend_pattern.fullmatch(interpolate(done=60,total=939,elapsed=29000,drain=1))
assert not backend_pattern.fullmatch(interpolate()+" capture_ms=20")
assert not backend_pattern.fullmatch("AVC_DIAGNOSTIC capture_ms=20 delta_ms=5")
assert backend_pattern.fullmatch(interpolate(done=30,total=2700,elapsed=1600000,drain=100000))
assert not backend_pattern.fullmatch("AVC_RENDER frames_progress done=0 total=939 elapsed_ms=nan drain_ms=0")
assert renderer.count("AVC_RENDER frames_progress done=")==1
print("Backend progress protocol: PASS")
