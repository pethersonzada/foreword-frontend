"""One isolated host, one local ledger; no remote or public job endpoint."""
import argparse
import fcntl
from pathlib import Path
import sys
import signal
from preflight import host_admitted
import threading
import time

def run(root, ledger_factory, adapter, admission=lambda: True):
    root = Path(root).resolve(strict=True)
    if root.stat().st_mode & 0o077:
        raise RuntimeError("Render directory must be private")
    marker = root / "worker.ready"
    # Recovery is permitted only after exclusive ownership; no implicit retry.
    with (root / "worker.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        store = ledger_factory(root)
        store.recover()
        stop = threading.Event()
        def heartbeat():
            while not stop.is_set():
                if admission():
                    marker.touch(mode=0o600)
                else:
                    marker.unlink(missing_ok=True)
                stop.wait(5)
        thread = threading.Thread(target=heartbeat, daemon=True)
        thread.start()
        try:
            while True:
                if not admission() or store.run_one(adapter) is None:
                    time.sleep(1)
        finally:
            stop.set()
            thread.join()
            marker.unlink(missing_ok=True)

def main():
    parser = argparse.ArgumentParser()
    for name in ("backend", "checkout", "root", "assets", "python", "node"):
        parser.add_argument("--"+name, required=True)
    args = parser.parse_args()
    # All paths are operator-controlled, never taken from submitted storyboards.
    sys.path.insert(0, str(Path(args.backend).resolve(strict=True)))
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ci"))
    from render_worker import Ledger
    from pipeline_diagnostics import DiagnosticRenderer
    adapter = DiagnosticRenderer(args.checkout, args.assets, args.python, args.node)
    def terminate(_signal, _frame):
        raise SystemExit(0)
    signal.signal(signal.SIGTERM, terminate)
    run(args.root, Ledger, adapter, lambda:host_admitted(args.root))

if __name__ == "__main__":
    main()
