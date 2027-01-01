"""CI only. Actual API + PostgreSQL + real media worker; ONLY external provider transport is simulated."""
import os, sys, json, time, threading, pathlib, secrets, base64, hashlib
import psycopg, httpx, uvicorn
from starlette.responses import Response
from unittest.mock import patch
from pathlib import Path
# cwd is the pinned backend checkout
sys.path.insert(0,os.getcwd())
from isolated_provider import transport
from ai_multi import Orchestrator
from synthetic_capture_renderer import SyntheticCaptureRenderer
from render_worker import Ledger
import app
assert os.environ["DATABASE_URL"].startswith("postgresql://candidate_runtime:test-runtime@127.0.0.1:")
assert os.environ["CANDIDATE_ADMIN"].startswith("postgresql://runner:test-only@127.0.0.1:")
assert os.environ["OWNER_TOKEN"].startswith("ci-only-")
with psycopg.connect(os.environ["CANDIDATE_ADMIN"],autocommit=True) as db:
    for path in ("001_projects.sql","002_video_jobs.sql","003_ai_providers.sql","004_byok.sql","005_production.sql","006_google_oidc.sql","007_account_identity.sql","008_task_recovery.sql"):
        db.execute(Path(path).read_text())
    db.execute("CREATE ROLE candidate_runtime LOGIN PASSWORD 'test-runtime' NOSUPERUSER NOBYPASSRLS")
    db.execute("GRANT SELECT,INSERT,UPDATE,DELETE ON accounts,account_sessions,account_invites,auth_attempts,projects,video_jobs,byok_provider_config,byok_calls,byok_cache,byok_ratings,external_identities,oauth_transactions,oauth_enrollments,production_series,production_ideas TO candidate_runtime")
    db.execute("GRANT SELECT,INSERT ON job_events TO candidate_runtime")
    db.execute("GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO candidate_runtime")
root=Path(os.environ["AVC_RENDER_ROOT"]);root.mkdir(mode=0o700,exist_ok=True)
ledger=Ledger(root)
renderer=SyntheticCaptureRenderer(os.environ["AVC_TEST_RENDER_CHECKOUT"],os.environ["AVC_TEST_RENDER_ASSETS"],os.environ["AVC_TEST_RENDER_PYTHON"],os.environ["AVC_TEST_RENDER_NODE"])
def worker():
    while True:
        (root/"worker.ready").touch()
        result=ledger.run_one(renderer)
        if result:print("render_terminal="+result,flush=True)
        time.sleep(.25)
threading.Thread(target=worker,daemon=True).start()
def heartbeat():
    while True:
        (root/"worker.ready").touch();time.sleep(2)
threading.Thread(target=heartbeat,daemon=True).start()
@app.app.middleware("http")
async def safe_trace(request,call_next):
    start=time.monotonic()
    response=await call_next(request)
    # no query, header, request body or response payload logging
    path=request.url.path
    if path.startswith("/api/jobs/by-idempotency/"):path="/api/jobs/by-idempotency/[redacted]"
    print(f"{request.method} {path} {response.status_code} {round((time.monotonic()-start)*1000)}ms",flush=True)
    # CI-only fault injection after the real committed POST. No production adapter is changed.
    if request.method=="POST" and path=="/api/production/jobs" and response.status_code==202:
        fault=request.headers.get("Idempotency-Key")
        if fault=="00000000-0000-4000-8000-000000000042":
            print("recovery_fixture=malformed_confirmation_after_commit",flush=True)
            return Response(content="{",status_code=202,media_type="application/json")
        if fault=="00000000-0000-4000-8000-000000000043":
            print("recovery_fixture=lost_confirmation_after_commit",flush=True)
            return Response(content="{}",status_code=503,media_type="application/json")
    return response
with patch.object(app,"Orchestrator",side_effect=lambda store:Orchestrator(store,httpx.MockTransport(transport))):
    uvicorn.run(app.app,host="127.0.0.1",port=8443,ssl_keyfile=os.environ["CI_TLS_KEY"],ssl_certfile=os.environ["CI_TLS_CERT"],access_log=False)
