"""Check the exact reviewed fixture against the canonical backend before booting Android."""
import hashlib
import os
import sys
import httpx

sys.path.insert(0, os.getcwd())
from isolated_provider import transport, LINES
from test_cinema_direction import Store
from ai_multi import Orchestrator
from cinema_direction import DirectionBoard
from production import norm, Outline

class FixtureStore(Store):
    def reserve(self, provider, model, stage):
        ident, _ = super().reserve(provider, model, stage)
        return ident, "fixture-key-not-real"

service = Orchestrator(FixtureStore(), httpx.MockTransport(transport))
req = {"category":"suspense","theme":"O sinal no farol","genre":"suspense",
       "narrator":"pm_santa","target":"groq","duration":30}
outline = service.generate_production({"production":{**req,"operation":"outline"}},lambda:False)["production"]
approved = " ".join(LINES)+" A luz voltou."
outline["episodes"][0]["script"] = approved
board = service.generate_production({"production":{**req,"operation":"episode","outline":outline,"episode":0}},lambda:False)["production"]
valid = DirectionBoard.model_validate(board)
assert norm(" ".join(shot.line for scene in valid.scenes for shot in scene.shots)) == norm(approved)
assert valid.cast == Outline.model_validate(outline).cast
assert hashlib.sha256(valid.model_dump_json(exclude_none=True).encode()).hexdigest() == "060475debee6c29fe6fd7888dd83d634a6c3fdb75247a363f67baa442df9d203"
print("PASS: compact provider fixture, lossless approved script, canonical board identity")
