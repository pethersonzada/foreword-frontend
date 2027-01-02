"""Conservative host admission check. Never substitute for cgroup limits."""
from pathlib import Path
import shutil
import sys

MIN_AVAILABLE_KIB = 512 * 1024
MIN_FREE_BYTES = 2 * 1024**3

def admitted(meminfo, free_bytes):
    available = [int(line.split()[1]) for line in meminfo.splitlines()
                 if line.startswith("MemAvailable:")]
    return len(available) == 1 and available[0] >= MIN_AVAILABLE_KIB and free_bytes >= MIN_FREE_BYTES

def host_admitted(root):
    try:
        return admitted(Path("/proc/meminfo").read_text(),shutil.disk_usage(root).free)
    except (OSError, ValueError):
        return False

if __name__ == "__main__":
    ok = host_admitted("/var/lib/foreword-render")
    print("worker admission=" + ("pass" if ok else "insufficient_resources"), flush=True)
    sys.exit(0 if ok else 1)
