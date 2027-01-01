import io
import sys
import unittest
from pathlib import Path
# Pinned checkout supplied by setup-isolated-backend.sh or local validation.
sys.path.insert(0,sys.argv.pop())
from pipeline_diagnostics import relay_pipeline_metrics,_FIELDS
class DiagnosticTest(unittest.TestCase):
    def test_numeric_complete_lines_only_and_cursor_unchanged(self):
        valid="AVC_DIAGNOSTIC pipeline done=30"+"".join(" "+f+"=123" for f in _FIELDS)
        data=io.BytesIO(("ignored\n"+valid+"\n"+valid+" token=private\n"+valid).encode())
        data.readline();start=data.tell()
        with self.assertLogs("avc.render",level="WARNING") as log:
            relay_pipeline_metrics(data)
        self.assertEqual(len(log.output),1)
        self.assertIn(valid,log.output[0])
        self.assertEqual(data.tell(),start)
if __name__=="__main__":unittest.main()
