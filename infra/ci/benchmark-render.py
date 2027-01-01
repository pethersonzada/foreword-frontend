"""Replay a verified synthetic CI storyboard with real Kokoro, Atelier and media validation."""
import hashlib
import json
import os
import subprocess
import re
from pathlib import Path
import shutil
import sys
import time

assert os.environ.get("GITHUB_ACTIONS")=="true"
sys.path.insert(0,os.environ["AVC_BACKEND_CHECKOUT"])
from pipeline_diagnostics import DiagnosticRenderer
from render_worker import Ledger
from cinema_direction import DirectionBoard

board_path, profile, output_dir=sys.argv[1:]
assert profile in ("cinema-720","economy-720","cinema-1080")
out=Path(output_dir)
out.mkdir(parents=True,exist_ok=True)
raw=Path(board_path).read_bytes()
board=DirectionBoard.model_validate_json(raw).model_dump(exclude_none=True)
root=Path(os.environ["RUNNER_TEMP"])/("bench-"+out.name)
root.mkdir(mode=0o700)
ledger=Ledger(root)
task=ledger.submit("synthetic-benchmark",board,profile)
renderer=DiagnosticRenderer(os.environ["AVC_TEST_RENDER_CHECKOUT"],os.environ["AVC_TEST_RENDER_ASSETS"],os.environ["AVC_TEST_RENDER_PYTHON"],os.environ["AVC_TEST_RENDER_NODE"])
# CI-only diagnostic: the pinned backend discards renderer stderr. Capture it here
# without modifying production behavior or leaking raw logs into artifacts.
renderer_stderr=out/"renderer-stderr-private.log"
original_popen=subprocess.Popen
stderr_stream=renderer_stderr.open("wb")
def diagnostic_popen(*args,**kwargs):
    if kwargs.get("stderr") == subprocess.DEVNULL and kwargs.get("cwd") == renderer.web:
        kwargs["stderr"]=stderr_stream
    return original_popen(*args,**kwargs)
started=time.monotonic()
try:
    subprocess.Popen=diagnostic_popen
    state=ledger.run_one(renderer)
finally:
    subprocess.Popen=original_popen
    stderr_stream.close()
elapsed=time.monotonic()-started
# Only publish classified diagnostics. Never upload the raw renderer stderr.
stderr_bytes=renderer_stderr.read_bytes()
patterns={
    "browser_launch":rb"(?i)(browser.*(launch|executable)|chromium.*(missing|failed)|playwright.*install)",
    "missing_dependency":rb"(?i)(cannot find module|module not found|no such file or directory|importerror)",
    "voice_model":rb"(?i)(onnxruntime|model.*(missing|invalid|failed)|voice.*error)",
    "network":rb"(?i)(econnrefused|etimedout|enotfound|fetch failed|http.*[45][0-9][0-9])",
    "ffmpeg":rb"(?i)(ffmpeg.*(error|failed)|encoder.*(error|failed))",
    "memory":rb"(?i)(out of memory|allocation failed|oom|heap out of memory)",
}
report={"stderr_bytes":len(stderr_bytes),"stderr_sha256":hashlib.sha256(stderr_bytes).hexdigest(),"signals":[key for key,pattern in patterns.items() if re.search(pattern,stderr_bytes)],"stderr_nonempty":bool(stderr_bytes)}
(out/"renderer-diagnostic.json").write_text(json.dumps(report,indent=2))
renderer_stderr.unlink(missing_ok=True)
print("RENDERER_DIAGNOSTIC",json.dumps(report),flush=True)
status=ledger.get("synthetic-benchmark",task["id"])
summary={"board_sha256":hashlib.sha256(raw).hexdigest(),"profile":profile,"elapsed_seconds":elapsed,"state":state,"frames":status["frames"],"total":status["total"],"error":status["error"],"bytes":status["bytes"],"digest":status["digest"]}
if state=="completed":
    with ledger.open_result("synthetic-benchmark",task["id"]) as source, (out/"candidate.mp4").open("wb") as target:
        shutil.copyfileobj(source,target)
    summary["wall_ms_per_frame"]=elapsed*1000/status["total"]
(out/"summary.json").write_text(json.dumps(summary,indent=2))
print(json.dumps(summary),flush=True)
if state!="completed":raise SystemExit(1)
