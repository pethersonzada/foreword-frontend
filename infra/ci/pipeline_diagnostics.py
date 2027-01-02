"""Numeric-only diagnostic bridge for the pinned backend, without touching progress."""
import logging
import re
import atelier_renderer

_FIELDS=("capture_ms","pose_ms","submit_ms","snapshot_ms","issue_ms","fence_ms",
         "pixel_copy_ms","callback_ms","serialize_ms","ipc_ms","copy_ms","wait_ms",
         "drain_ms","encoder_frames","encoder_media_us","delta_ms")
_PATTERN=re.compile(r"AVC_DIAGNOSTIC pipeline done=[0-9]{1,4}" +
                    "".join(r" "+field+r"=[0-9]{1,10}" for field in _FIELDS))

_GRAPHICS_FIELDS=("scene_submit_ms","shadow_submit_ms","scene_calls","shadow_calls",
                  "scene_triangles","shadow_triangles","fence_polls")
_GRAPHICS=re.compile(r"AVC_DIAGNOSTIC graphics done=[0-9]{1,4}" +
                     "".join(r" "+field+r"=[0-9]{1,12}" for field in _GRAPHICS_FIELDS))
_ENVIRONMENT=re.compile(r"AVC_DIAGNOSTIC environment kind=(ci|oracle|optimized|local) cpus=[0-9]{1,4} memory_mib=[0-9]{1,9}")

def relay_pipeline_metrics(stream, include_pipeline=True):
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
            if (include_pipeline and _PATTERN.fullmatch(text)) or _GRAPHICS.fullmatch(text) or _ENVIRONMENT.fullmatch(text):
                logging.getLogger("avc.render").warning("%s",text)
    finally:
        stream.seek(start)

class DiagnosticRenderer(atelier_renderer.AtelierRenderer):
    @staticmethod
    def _metrics(stream,phase=None,audio_errors=None):
        # Existing pipeline metrics may already be relayed by the backend.
        # Pass metrics and execution environment have their own strict schema.
        relay_pipeline_metrics(stream, not hasattr(atelier_renderer,"PIPELINE_DIAGNOSTIC"))
        return atelier_renderer.AtelierRenderer._metrics(stream,phase,audio_errors)
