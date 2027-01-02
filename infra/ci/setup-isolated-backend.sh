#!/usr/bin/env bash
set -Eeuo pipefail
# Public pinned candidate; no production URL, no production secrets.
repo="$RUNNER_TEMP/avc-backend"
atelier="$RUNNER_TEMP/avc-atelier"
git init -q "$repo"
git -C "$repo" remote add origin https://github.com/pethersonzada/foreword-backend.git
git -C "$repo" fetch --quiet --depth=1 origin b2cc7bb1f926c88ba6b45019ec4e42874e690b35
git -C "$repo" checkout --quiet --detach FETCH_HEAD
test "$(git -C "$repo" rev-parse HEAD)" = b2cc7bb1f926c88ba6b45019ec4e42874e690b35
# Test the tracked renderer in the exact revision being validated, not a
# historical external frontend checkout or mutable working directory.
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
mkdir -p "$atelier" native-evidence
git archive "$GITHUB_SHA" web atelier-tools | tar -x -C "$atelier"
{
 printf "frontend=%s\n" "$GITHUB_SHA"
 printf "backend=%s\n" "$(git -C "$repo" rev-parse HEAD)"
 printf "atelier=%s\n" "$GITHUB_SHA"
} > native-evidence/revisions.txt
python3 -m venv "$RUNNER_TEMP/avc-api-env"
"$RUNNER_TEMP/avc-api-env/bin/pip" install --only-binary=:all: -r "$repo/requirements.txt"
(cd "$repo"; "$RUNNER_TEMP/avc-api-env/bin/python" "$GITHUB_WORKSPACE/infra/ci/test-isolated-provider.py")
"$RUNNER_TEMP/avc-api-env/bin/python" "$GITHUB_WORKSPACE/infra/ci/test-pipeline-diagnostics.py" "$repo"
"$RUNNER_TEMP/avc-api-env/bin/python" "$GITHUB_WORKSPACE/infra/worker/test_worker.py"
python3 -m venv "$RUNNER_TEMP/avc-voice-env"
"$RUNNER_TEMP/avc-voice-env/bin/pip" install --only-binary=:all: 'onnxruntime==1.23.2' 'onnx==1.19.1' 'numpy==2.2.6' 'scipy==1.15.3'
(cd "$atelier/web";npm ci --no-audit --no-fund;npm install --no-save --package-lock=false --no-audit --no-fund playwright@1.56.1;npx playwright install --with-deps chromium;node atelier/capture-smoke.mjs)
assets="$RUNNER_TEMP/avc-voice-assets/kokoro"
mkdir -p "$assets/onnx" "$assets/voices"
base=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231
for name in onnx/model.onnx tokenizer.json voices/pf_dora.bin voices/pm_alex.bin voices/pm_santa.bin; do
  curl -fLsS --retry 2 --max-time 180 "$base/$name" -o "$assets/$name"
done
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext 'subjectAltName=IP:127.0.0.1' -keyout "$RUNNER_TEMP/ci-tls.key" -out "$RUNNER_TEMP/ci-ca.pem" >/dev/null 2>&1
printf 'ci-only-%s' "$(openssl rand -hex 24)" > "$RUNNER_TEMP/ci-invite"
mkdir -m 700 "$RUNNER_TEMP/avc-render"
# The backend intentionally strips most environment variables. Use a trusted
# local launcher to tag the render, without passing credentials or runner data.
node_launcher="$RUNNER_TEMP/avc-render-node"
printf '#!/usr/bin/env bash\nexport ATELIER_EXECUTION_ENV=ci\nexec %q "$@"\n' "$(command -v node)" > "$node_launcher"
chmod 700 "$node_launcher"
{
 echo "AVC_BACKEND_CHECKOUT=$repo"
 echo "AVC_TEST_RENDER_CHECKOUT=$atelier"
 echo "AVC_TEST_RENDER_ASSETS=$RUNNER_TEMP/avc-voice-assets"
 echo "AVC_TEST_RENDER_PYTHON=$RUNNER_TEMP/avc-voice-env/bin/python"
 echo "AVC_TEST_RENDER_NODE=$node_launcher"
 echo "AVC_RENDER_ROOT=$RUNNER_TEMP/avc-render"
 echo "CI_TLS_KEY=$RUNNER_TEMP/ci-tls.key"
 echo "CI_TLS_CERT=$RUNNER_TEMP/ci-ca.pem"
} >> "$GITHUB_ENV"
