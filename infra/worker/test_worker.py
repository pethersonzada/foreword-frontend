import fcntl
from pathlib import Path
import tempfile
import unittest
from preflight import admitted, MIN_AVAILABLE_KIB, MIN_FREE_BYTES
from run import run

class WorkerTest(unittest.TestCase):
    def test_admission(self):
        self.assertTrue(admitted(f"MemAvailable: {MIN_AVAILABLE_KIB} kB",MIN_FREE_BYTES))
        self.assertFalse(admitted(f"MemAvailable: {MIN_AVAILABLE_KIB-1} kB",MIN_FREE_BYTES))
        self.assertFalse(admitted(f"MemAvailable: {MIN_AVAILABLE_KIB} kB",MIN_FREE_BYTES-1))
        self.assertFalse(admitted("MemFree: 999999 kB",MIN_FREE_BYTES))

    def test_lock_and_recovery(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with (root/"worker.lock").open("a") as lock:
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
                with self.assertRaises(BlockingIOError):
                    run(root,lambda _: self.fail("lock precedes ledger"),None)
            calls=[]
            class Stop(Exception): pass
            class Store:
                def recover(self): calls.append("recover")
                def run_one(self,adapter):
                    calls.append("run")
                    raise Stop
            with self.assertRaises(Stop):
                run(root,lambda _:Store(),None)
            self.assertEqual(calls,["recover","run"])
            self.assertFalse((root/"worker.ready").exists())

if __name__=="__main__": unittest.main()
