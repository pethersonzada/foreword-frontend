"""Numeric-only diagnostic bridge for the pinned backend, without touching progress."""
import logging
import re
import atelier_renderer

_FIELDS=("capture_ms","pose_ms","submit_ms","snapshot_ms","issue_ms","fence_ms",
         "pixel_copy_ms","callback_ms","serialize_ms","ipc_ms","copy_ms","wait_ms",
         "drain_ms","encoder_frames","encoder_media_us","delta_ms")
_PATTERN=re.compile(r"AVC_DIAGNOSTIC pipeline done=[0-9]{1,4}" +
                    "".join(r" "+field+r"=[0-9]{1,10}" for field in _FIELDS))

def relay_pipeline_metrics(stream):
    """Observe complete lines without changing the pinned parser's cursor."""
    start=stream.tell()
    try:
        while line:=stream.readline(4096):
            if not line.endswith(b"\n"):
                if len(line)<4096:
                    break
                while line and not line.endswith(b"\n"):
                    line=stream.readline(4096)
                continue
            text=line.decode("ascii",errors="replace").strip()
            if _PATTERN.fullmatch(text):
                logging.getLogger("avc.render").warning("%s",text)
    finally:
        stream.seek(start)

class DiagnosticRenderer(atelier_renderer.AtelierRenderer):
    @staticmethod
    def _metrics(stream,phase=None,audio_errors=None):
        # Remove bridge automatically when the pinned backend supports diagnostics.
        if not hasattr(atelier_renderer,"PIPELINE_DIAGNOSTIC"):
            relay_pipeline_metrics(stream)
        return atelier_renderer.AtelierRenderer._metrics(stream,phase,audio_errors)
