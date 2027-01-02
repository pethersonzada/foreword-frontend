import io
import sys
import unittest
from pathlib import Path
# Pinned checkout supplied by setup-isolated-backend.sh or local validation.
sys.path.insert(0,sys.argv.pop())
from pipeline_diagnostics import relay_pipeline_metrics,_FIELDS,_GRAPHICS_FIELDS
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
    def test_graphics_and_environment_independent_of_pipeline(self):
        graphics="AVC_DIAGNOSTIC graphics done=939"+"".join(" "+f+"=123" for f in _GRAPHICS_FIELDS)
        environment="AVC_DIAGNOSTIC environment kind=ci cpus=4 memory_mib=16384"
        pipeline="AVC_DIAGNOSTIC pipeline done=30"+"".join(" "+f+"=123" for f in _FIELDS)
        data=io.BytesIO(("\n".join([graphics,environment,pipeline,graphics+" secret=x",environment.replace("ci","secret")])+"\n").encode())
        with self.assertLogs("avc.render",level="WARNING") as log:
            relay_pipeline_metrics(data,False)
        self.assertEqual(len(log.output),2)
        self.assertIn(graphics,log.output[0])
        self.assertIn(environment,log.output[1])
        self.assertEqual(data.tell(),0)
if __name__=="__main__":unittest.main()
