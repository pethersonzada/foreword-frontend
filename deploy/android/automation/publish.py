#!/usr/bin/env python3
"""Fixed, root-owned release gate; no executable code is accepted from SSH."""
import base64, io, fcntl, hashlib, json, os, pathlib, pwd, re, shutil, signal, stat, subprocess, sys, syslog, tempfile, urllib.request, urllib.parse, zipfile
ROOT=pathlib.Path("/usr/local/lib/avc-android-release")
STATE=pathlib.Path("/var/lib/avc-android-release")
REPO="pethersonzada/foreword-frontend"
BRANCH="main"
OWNER="pethersonzada"
ORIGIN="https://137-131-243-114.sslip.io"
FP="4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2"
API="https://api.github.com/repos/"+REPO
LIMIT=128*1024*1024
def require(ok,msg):
    if not ok:raise RuntimeError(msg)
def digest(f,limit=LIMIT):
    h=hashlib.sha256();n=0
    for c in iter(lambda:f.read(65536),b""):
        n+=len(c);require(n<=limit,"Size limit");h.update(c)
    return h.hexdigest()
def sha(p):
    with p.open("rb") as f:return digest(f)
def run(*args,**kwargs):return subprocess.run(args,check=True,**kwargs)
class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        u=urllib.parse.urlsplit(newurl)
        require(req.full_url.startswith(API+"/actions/artifacts/") and u.scheme=="https" and not u.username and not u.password,"Unsafe redirect")
        require(u.hostname and (u.hostname.endswith(".blob.core.windows.net") or u.hostname.endswith(".actions.githubusercontent.com") or u.hostname.endswith(".githubusercontent.com")),"Unexpected artifact host")
        return urllib.request.Request(newurl,headers={"User-Agent":"AVC-release-gate"})
opener=urllib.request.build_opener(Redirect())
def get(url,token=None,accept="application/vnd.github+json",headers=None):
    h={"User-Agent":"AVC-release-gate","Accept":accept,"X-GitHub-Api-Version":"2022-11-28"}
    if headers:h.update(headers)
    if token:
        require(url.startswith(API+"/"),"Token destination")
        h["Authorization"]="Bearer "+token
    return opener.open(urllib.request.Request(url,headers=h),timeout=60)
def api(path,token):
    with get(API+path,token) as r:return json.loads(r.read(4*1024*1024))
def provenance(r,commit,path):
    require(r["head_sha"]==commit and r["head_branch"]==BRANCH and r["path"].split("@")[0]==path and r["head_repository"]["full_name"]==REPO,"Wrong workflow provenance")
def atomic_write(path,data,mode=0o644):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        name=f.name;f.write(data);f.flush();os.fsync(f.fileno())
    os.chmod(name,mode);os.replace(name,path)
    fd=os.open(path.parent,os.O_DIRECTORY)
    try:os.fsync(fd)
    finally:os.close(fd)

# Explicitly reviewed evidence equivalence for APK 31 only. All other candidates
# still require the original exact-revision checks. No caller-selected override.
APK31_SOURCE="c4fda278cd5c14c3771524894a22337d386ca700"
APK31_NATIVE="9d046be2505945e81c5992bdb4d609b7536c78b0"
APK31_BROWSER="aec57a910c4054af9412587e0b4e6e92e3ac9801"
APK31_TEST_PATH="web/visual-review/native-authentication.mjs"
APK31_BROWSER_PATH=".github/workflows/production-smoke.yml"
def exact_test_change(base,head,path,token):
    result=api("/compare/"+base+"..."+head,token)
    require(result["status"]=="ahead" and result["ahead_by"]==1 and result["behind_by"]==0 and result["total_commits"]==1 and result["base_commit"]["sha"]==base and result["merge_base_commit"]["sha"]==base,"Evidence not a direct descendant")
    require(len(result["commits"])==1 and result["commits"][0]["sha"]==head,"Evidence commit mismatch")
    files=result["files"]
    require(len(files)==1 and files[0]["filename"]==path and files[0]["status"]=="modified" and files[0]["additions"]==1 and files[0]["deletions"]==1,"Unexpected evidence source change")
    patch=files[0]["patch"].splitlines()
    removed=[x[1:].strip() for x in patch if x.startswith("-") and not x.startswith("---")]
    added=[x[1:].strip() for x in patch if x.startswith("+") and not x.startswith("+++")]
    if path==APK31_TEST_PATH:
        require(removed==["await integration.locator('summary').click();"] and added==["await integration.locator(':scope > summary').click();"],"Unreviewed test change")
    elif path==APK31_BROWSER_PATH:
        require(len(removed)==len(added)==1 and removed[0].startswith("paths: ") and removed[0].replace("'web/studio/auth*',","'web/studio/auth*','web/studio/screen-capture.js',")==added[0],"Unreviewed browser trigger change")
    else:raise RuntimeError("Unexpected evidence path")
def require_evidence_run(run_id,workflow_id,commit,path,job,token):
    r=api("/actions/runs/"+str(run_id),token)
    provenance(r,commit,path)
    require(r["id"]==run_id and r["workflow_id"]==workflow_id and r["event"]=="push" and r["actor"]["login"]==OWNER and r["triggering_actor"]["login"]==OWNER and r["status"]=="completed" and r["conclusion"]=="success","Evidence workflow not approved")
    require(r["run_attempt"]==1,"Unexpected evidence rerun")
    jobs=api("/actions/runs/"+str(run_id)+"/jobs?per_page=100",token)["jobs"]
    require(len(jobs)==1 and jobs[0]["name"]==job and jobs[0]["conclusion"]=="success","Evidence job not approved")
def verify_apk31_equivalence(approval,art,token):
    require(approval["run_id"]==49187703947 and approval["commit"]==APK31_SOURCE,"Equivalence restricted to reviewed candidate 31")
    require(art["id"]==16707216901 and art["digest"]=="sha256:9d6431651d075e5e99fd0342a906f1e1e25d4d3efa3de787b5522614509f45af","Candidate 31 artifact mismatch")
    exact_test_change(APK31_SOURCE,APK31_NATIVE,APK31_TEST_PATH,token)
    exact_test_change(APK31_NATIVE,APK31_BROWSER,APK31_BROWSER_PATH,token)
    require_evidence_run(49187865280,452624939,APK31_NATIVE,".github/workflows/android-native-auth.yml","native-auth",token)
    require_evidence_run(49189745715,452443493,APK31_BROWSER,APK31_BROWSER_PATH,"smoke",token)
    a=api("/actions/artifacts/16706886582",token)
    expected="8ed9641f04a807597db045fa1c20ab8d1920059e3bed3b04340120e588809026"
    require(a["id"]==16706886582 and a["name"]=="native-auth-evidence" and not a["expired"] and a["digest"]=="sha256:"+expected and a["workflow_run"]["id"]==49187865280 and a["workflow_run"]["head_sha"]==APK31_NATIVE and 0<a["size_in_bytes"]<=65536,"Native report provenance mismatch")
    with get(API+"/actions/artifacts/16706886582/zip",token) as response:
        raw=response.read(65537)
    require(0<len(raw)<=65536 and hashlib.sha256(raw).hexdigest()==expected,"Native report digest mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(z.namelist()==["report.json"] and 0<z.getinfo("report.json").file_size<=65536,"Unexpected native report")
        report=json.loads(z.read("report.json"))
    require(report["status"]=="passed" and report["fixture"] is True and len(report["tests"])==7,"Incomplete native regression evidence")
    syslog.syslog(syslog.LOG_INFO,"Verified APK31 exact source "+APK31_SOURCE+" native evidence "+expected+" browser run 49189745715")

def verify_approval(req,token):
    a=api("/actions/runs/"+str(req["approval_run"]),token)
    require(a["event"]=="workflow_dispatch" and a["actor"]["login"]==OWNER and a["triggering_actor"]["login"]==OWNER and a["status"]=="in_progress","Owner approval run required")
    provenance(a,a["head_sha"],".github/workflows/android-publish-approved.yml")
    # GitHub computes this title from the fixed workflow's validated inputs.
    # Bind the exact request to the authenticated workflow run, never to SSH caller data.
    title=re.fullmatch(r"Publicar Android PUBLICAR experimental (0\.1\.0-exp\.([1-9][0-9]{0,9})) ([1-9][0-9]{0,9}) ([1-9][0-9]{0,15})",a.get("display_title",""))
    native=re.fullmatch(r"Publicar Android PUBLICAR experimental (0\.1\.[67]-native) (3[89]) ([1-9][0-9]{0,15})",a.get("display_title",""))
    require(title is not None or native is not None,"Invalid publication inputs")
    if native is not None:
        name,code,run_id=native.groups()
        require((name,code) in {("0.1.6-native","38"),("0.1.7-native","39")},"Invalid native version or code")
    else:
        name,version_code,code,run_id=title.groups()
        require(version_code==code and int(code)<2100000000,"Invalid version or code")
    require(re.fullmatch(r"[0-9a-f]{40}",a["head_sha"]),"Invalid commit")
    approval={"run_id":int(run_id),"commit":a["head_sha"],"decision":"PUBLICAR-ANDROID","channel":"experimental","versionName":name,"versionCode":int(code)}
    gate_jobs=api("/actions/runs/"+str(req["approval_run"])+"/jobs?per_page=100",token)["jobs"]
    for job in ("validate","probe"):
        require(any(j["name"]==job and j["conclusion"]=="success" for j in gate_jobs),"Missing publication gate "+job)
    build=api("/actions/runs/"+str(approval["run_id"]),token)
    if native is not None:
        # Native 38 and 39 are bound to the exact owner-approved main commit and all native gates.
        provenance(build,approval["commit"],".github/workflows/native-android-ui.yml")
        require(build["status"]=="completed" and build["conclusion"]=="success","Native Android workflow not approved")
        jobs=api("/actions/runs/"+str(approval["run_id"])+"/jobs?per_page=100",token)["jobs"]
        for job in ("compile","release-compatibility","editor-gate / actual-activity","emulator"):
            require(any(j["name"]==job and j["conclusion"]=="success" for j in jobs),"Missing successful "+job)
        artifacts=api("/actions/runs/"+str(approval["run_id"])+"/artifacts?per_page=100",token)["artifacts"]
        matches=[x for x in artifacts if x["name"]=="native-current-unsigned" and not x["expired"]]
        require(len(matches)==1,"Ambiguous or expired native artifact")
        art=matches[0]
        require(0<art["size_in_bytes"]<=LIMIT and re.fullmatch(r"sha256:[0-9a-f]{64}",art.get("digest","")),"Missing artifact digest")
        return approval,art
    provenance(build,approval["commit"],".github/workflows/android-candidate.yml")
    require(build["status"]=="completed" and build["conclusion"]=="success","Android workflow not approved")
    jobs=api("/actions/runs/"+str(approval["run_id"])+"/jobs?per_page=100",token)["jobs"]
    for job in ("apk","emulator"):require(any(j["name"]==job and j["conclusion"]=="success" for j in jobs),"Missing successful "+job)
    for workflow,job in (("production-smoke.yml","smoke"),("android-native-auth.yml","native-auth")):
        checks=api("/actions/workflows/"+workflow+"/runs?head_sha="+approval["commit"]+"&status=success&per_page=100",token)["workflow_runs"]
        approved=False
        for check in checks:
            if check["head_sha"]!=approval["commit"] or check["head_branch"]!=BRANCH or check["conclusion"]!="success":continue
            provenance(check,approval["commit"],".github/workflows/"+workflow)
            checked_jobs=api("/actions/runs/"+str(check["id"])+"/jobs?per_page=100",token)["jobs"]
            if any(j["name"]==job and j["conclusion"]=="success" for j in checked_jobs):approved=True;break
        require(approved,"Missing successful "+workflow)
    artifacts=api("/actions/runs/"+str(approval["run_id"])+"/artifacts?per_page=100",token)["artifacts"]
    matches=[x for x in artifacts if x["name"]=="android-private-candidate" and not x["expired"]]
    require(len(matches)==1,"Ambiguous or expired artifact")
    art=matches[0]
    require(0<art["size_in_bytes"]<=LIMIT and re.fullmatch("sha256:[0-9a-f]{64}",art.get("digest","")),"Missing artifact digest")
    return approval,art
def fetch_apk(token,approval,art,work):
    archive=work/"candidate.zip"
    with get(API+"/actions/artifacts/"+str(art["id"])+"/zip",token) as r,archive.open("wb") as f:
        n=0
        for c in iter(lambda:r.read(65536),b""):
            n+=len(c);require(n<=LIMIT,"Artifact too large");f.write(c)
    require(sha(archive)==art["digest"].split(":")[1],"Artifact digest mismatch")
    with zipfile.ZipFile(archive) as z:
        names=z.namelist()
        for name,cap in (("revision.txt",128),("SHA256SUMS",8192),("ai-video-creator-unsigned.apk",LIMIT)):
            require(names.count(name)==1,"Missing or duplicate member")
            i=z.getinfo(name);require(0<i.file_size<=cap and not stat.S_ISLNK(i.external_attr>>16),"Unsafe member")
        require(z.read("revision.txt").decode().strip()==approval["commit"],"Revision mismatch")
        m=re.findall(r"(?m)^([0-9a-f]{64}) [ *]ai-video-creator-unsigned\.apk$",z.read("SHA256SUMS").decode())
        require(len(m)==1,"Missing APK checksum")
        p=work/"unsigned.apk"
        with z.open("ai-video-creator-unsigned.apk") as src,p.open("wb") as dst:shutil.copyfileobj(src,dst,65536)
        require(sha(p)==m[0],"Unsigned APK checksum mismatch")
    archive.unlink()
    return p
def public_json(path):
    with get(ORIGIN+path) as r:return json.loads(r.read(65536))
def metadata(p):
    return json.loads(base64.b64decode(json.loads(p.read_bytes())["payload"],validate=True))
def valid_installation_token(token):
    # GitHub installation tokens are opaque; allow the current ghs_ JWT alphabet.
    # The API validates authenticity and scope. Never log or decode the credential.
    return isinstance(token,str) and re.fullmatch(r"ghs_[A-Za-z0-9_.-]{16,4092}",token) is not None

def main():
    require(os.geteuid()!=0 and pwd.getpwuid(os.geteuid()).pw_name=="avc-android-publish","Dedicated publisher required")
    raw=sys.stdin.buffer.read(8193);require(len(raw)<=8192,"Oversize request")
    req=json.loads(raw);require(set(req)=={"approval_run","token"} and type(req["approval_run"]) is int and req["approval_run"]>0,"Invalid request")
    token=req.pop("token");require(valid_installation_token(token),"Invalid token")
    approval,art=verify_approval(req,token)
    syslog.syslog(syslog.LOG_INFO,"Approved run "+str(approval["run_id"])+" commit "+approval["commit"])
    with pathlib.Path("/srv/.avc-android-publish.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        publish(approval,art,token)

def verified_manifest(path,cert,channel):
    require(path.is_file() and not path.is_symlink() and 0<path.stat().st_size<=65536,"Invalid previous manifest")
    envelope=json.loads(path.read_bytes())
    payload=base64.b64decode(envelope["payload"],validate=True)
    signature=base64.b64decode(envelope["signature"],validate=True)
    require(0<len(payload)<=24000 and 0<len(signature)<=1024,"Invalid previous envelope size")
    with tempfile.TemporaryDirectory(prefix="manifest-proof-") as d:
        tmp=pathlib.Path(d)
        pub=tmp/"public.pem";sig=tmp/"signature"
        pub.write_bytes(subprocess.check_output(["/usr/bin/openssl","x509","-inform","DER","-in",str(cert),"-pubkey","-noout"]))
        sig.write_bytes(signature)
        result=subprocess.run(["/usr/bin/openssl","dgst","-sha256","-verify",str(pub),"-signature",str(sig)],input=payload,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        require(result.returncode==0,"Previous manifest signature mismatch")
    m=json.loads(payload)
    require(m.get("certificateSha256")==FP and m.get("packageName")=="com.petherson.avc" and m.get("channel")==channel,"Previous manifest identity mismatch")
    require(type(m.get("versionCode")) is int and 0<m["versionCode"]<2100000000 and re.fullmatch(r"[0-9a-f]{64}",m.get("sha256","")),"Previous manifest metadata invalid")
    return m

def verify_native_identity(apk,code,name,signed=False):
    badging=subprocess.check_output(["/usr/bin/aapt","dump","badging",str(apk)],text=True)
    identity=re.search(r"(?m)^package: name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'",badging)
    require(identity is not None and identity.groups()==("com.petherson.avc",str(code),name),"Native APK identity mismatch")
    require("sdkVersion:'26'" in badging and "targetSdkVersion:'35'" in badging,"Native SDK contract mismatch")
    architectures=re.search(r"(?m)^native-code: (.+)$",badging)
    require(architectures is not None and set(re.findall(r"'([^']+)'",architectures[1]))=={"arm64-v8a","armeabi-v7a","x86","x86_64"},"Native universal APK required")
    if signed:
        output=subprocess.check_output(["/usr/bin/apksigner","verify","--verbose","--print-certs",str(apk)],text=True)
        fingerprints=re.findall(r"(?m)^Signer #[0-9]+ certificate SHA-256 digest: ([a-fA-F0-9]{64})$",output)
        require([x.lower() for x in fingerprints]==[FP],"Native permanent signature mismatch")

def publish(approval,art,token):
    require(public_json("/ready")=={"status":"ready","release":"cinema-production-v1"},"Backend not ready")
    require(public_json("/api/auth/capabilities")["emailRegistration"] is True,"Registration disabled")
    cert=ROOT/"owner-cert.der";require(sha(cert)==FP,"Unexpected permanent certificate")
    published=pathlib.Path("/srv/avc-android-updates/experimental/manifest.json")
    require(published.is_file() and not published.is_symlink(),"Existing channel required")
    pending=STATE/"pending-manifest.json"
    if pending.exists():
        previous=verified_manifest(pending,cert,"experimental")
        previous_apk=published.parent.parent/"apk"/(previous["sha256"]+".apk")
        require(previous_apk.is_file() and not previous_apk.is_symlink() and sha(previous_apk)==previous["sha256"],"Recovery APK hash mismatch")
        atomic_write(published,pending.read_bytes());pending.unlink()
        syslog.syslog(syslog.LOG_WARNING,"Recovered interrupted publication")
    before=published.read_bytes();old=verified_manifest(published,cert,"experimental")
    old_apk=published.parent.parent/"apk"/(old["sha256"]+".apk")
    require(old_apk.is_file() and not old_apk.is_symlink() and sha(old_apk)==old["sha256"],"Previous APK hash mismatch")
    stable=published.parent.parent/"stable"/"manifest.json"
    require(not stable.is_symlink() and (not stable.exists() or stable.is_file() and stable.stat().st_size<=65536),"Invalid stable channel manifest")
    stable_before=stable.read_bytes() if stable.is_file() else None
    # Keep a durable version high-water mark even after manifest rollback.
    versions=[int(x.stem.rsplit("-",1)[1]) for x in STATE.glob("manifest-before-*.json") if re.fullmatch(r"manifest-before-[0-9]+\.json",x.name)]
    floor=max([old["versionCode"],*versions])
    with tempfile.TemporaryDirectory(prefix="candidate-",dir=STATE) as d:
        work=pathlib.Path(d);apk=fetch_apk(token,approval,art,work);del token
        if approval["versionName"].endswith("-native"):
            verify_native_identity(apk,approval["versionCode"],approval["versionName"])
        signer=work/"signer";signer.mkdir(mode=0o700)
        shutil.copyfile(apk,signer/"unsigned.apk")
        os.chmod(signer/"unsigned.apk",0o600)
        with (STATE/"passphrase").open("rb") as secret:
            run(str(ROOT/"sign-local"),str(signer),stdin=secret)
        out=work/"verified";out.mkdir(mode=0o700)
        dirfd=os.open(signer/"out",os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            for name in ("ai-video-creator.apk","manifest.json","manifest-readable.json","assetlinks.json","signing.txt"):
                fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=dirfd)
                with os.fdopen(fd,"rb") as f:
                    st=os.fstat(f.fileno());require(stat.S_ISREG(st.st_mode) and 0<st.st_size<=(LIMIT if name.endswith(".apk") else 65536),"Invalid signed output")
                    with (out/name).open("wb") as dest:shutil.copyfileobj(f,dest,65536)
        finally:os.close(dirfd)
        if approval["versionName"].endswith("-native"):
            verify_native_identity(out/"ai-video-creator.apk",approval["versionCode"],approval["versionName"],signed=True)
        m=metadata(out/"manifest.json")
        require(m["channel"]==approval["channel"] and m["versionName"]==approval["versionName"] and m["versionCode"]==approval["versionCode"],"Signed candidate differs from requested channel or version")
        require(m["channel"]=="experimental" and m["certificateSha256"]==FP and m["versionCode"]>floor,"Downgrade or wrong signer")
        run("/usr/bin/python3",str(ROOT/"publish-release.py"),str(out),"--certificate",str(cert))
        backup=STATE/("manifest-before-"+str(m["versionCode"])+".json")
        require(not backup.exists(),"Version already attempted; review locally")
        with backup.open("xb") as f:
            f.write(before);f.flush();os.fsync(f.fileno())
        os.chmod(backup,0o600)
        # Stage the immutable APK before making the update visible to clients.
        files=published.parent.parent/"apk"
        require(files.is_dir() and not files.is_symlink(),"APK directory missing")
        dest=files/(m["sha256"]+".apk")
        source=out/"ai-video-creator.apk"
        if dest.exists():
            require(dest.is_file() and not dest.is_symlink() and sha(dest)==m["sha256"],"Existing APK mismatch")
        else:
            require(sum(x.stat().st_size for x in files.glob("*.apk"))+source.stat().st_size<=512*1024*1024,"Distribution cap")
            require(shutil.disk_usage(files).free>source.stat().st_size+LIMIT,"Disk space")
            tmp=None
            try:
                with tempfile.NamedTemporaryFile(dir=files,prefix=".stage-",delete=False) as f:
                    tmp=pathlib.Path(f.name)
                    with source.open("rb") as src:shutil.copyfileobj(src,f,65536)
                    f.flush();os.fsync(f.fileno())
                require(sha(tmp)==m["sha256"],"Staged APK mismatch")
                os.chmod(tmp,0o644);os.replace(tmp,dest)
            finally:
                if tmp is not None and tmp.exists():tmp.unlink()
        with get(m["url"],headers={"Range":"bytes=0-15"}) as r:
            with source.open("rb") as f:require(r.status==206 and r.read(17)==f.read(16),"HTTP Range mismatch")
        with get(m["url"]) as r:require(digest(r)==m["sha256"],"Public APK checksum mismatch")
        atomic_write(pending,before,0o600)
        try:
            # The APK and manifest were independently verified above. Only the channel manifest changes.
            require(published.read_bytes()==before,"Concurrent manifest modification")
            atomic_write(published,(out/"manifest.json").read_bytes())
            with get(ORIGIN+"/android-updates/experimental/manifest.json") as r:require(r.read(65536)==(out/"manifest.json").read_bytes(),"Public manifest mismatch")
            require((stable.read_bytes() if stable.is_file() else None)==stable_before,"Stable channel changed")
        except BaseException:
            atomic_write(published,before);pending.unlink();raise
        pending.unlink()
        syslog.syslog(syslog.LOG_INFO,"Published version "+str(m["versionCode"])+" SHA256 "+m["sha256"]+" commit "+approval["commit"])
        print("Published version",m["versionCode"],m["sha256"],"commit",approval["commit"],flush=True)
if __name__=="__main__":
    syslog.openlog("avc-android-release",syslog.LOG_PID,syslog.LOG_AUTHPRIV)
    def terminate(signum,frame):raise RuntimeError("Publication interrupted")
    signal.signal(signal.SIGTERM,terminate)
    try:main()
    except Exception as e:
        syslog.syslog(syslog.LOG_WARNING,"Publication refused: "+type(e).__name__)
        if isinstance(e,RuntimeError):print("Publication refused:",str(e),file=sys.stderr)
        else:print("Publication failed:",type(e).__name__,file=sys.stderr)
        sys.exit(1)
