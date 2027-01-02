import base64,hashlib,io,json,pathlib,subprocess,tempfile,unittest,zipfile
from unittest.mock import patch
import publish as p

class GateTests(unittest.TestCase):
    def test_installation_token_formats(self):
        for token in ("ghs_"+"a"*36,"ghs_123456_eyJhbGciOiJSUzI1NiJ9."+"a-b_"*200+".sig"):
            self.assertTrue(p.valid_installation_token(token))
        for token in (None,"ghp_"+"a"*36,"ghs_short","ghs_"+"a"*4093,"ghs_"+"a"*36+"\r\nX-Header: bad","ghs_"+"a"*36+" "):
            self.assertFalse(p.valid_installation_token(token))

    def test_provenance(self):
        r={"head_sha":"a"*40,"head_branch":p.BRANCH,"path":".github/workflows/android-candidate.yml","head_repository":{"full_name":p.REPO}}
        p.provenance(r,"a"*40,".github/workflows/android-candidate.yml")
        for field,value in [("head_sha","b"*40),("head_branch","feat/cinema-engine-v2"),("path","other.yml"),("head_repository",{"full_name":"other/repo"})]:
            with self.subTest(field=field),self.assertRaises(RuntimeError):
                p.provenance(dict(r,**{field:value}),"a"*40,".github/workflows/android-candidate.yml")
    def fixture(self,revision="a"*40,checksum=None):
        apk=b"test unsigned APK bytes"
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,"w") as z:
            z.writestr("revision.txt",revision+"\n")
            z.writestr("SHA256SUMS",(checksum or hashlib.sha256(apk).hexdigest())+"  ai-video-creator-unsigned.apk\n")
            z.writestr("ai-video-creator-unsigned.apk",apk)
        return buf.getvalue(),apk
    def test_artifact_integrity(self):
        data,apk=self.fixture()
        art={"id":123,"digest":"sha256:"+hashlib.sha256(data).hexdigest()}
        with tempfile.TemporaryDirectory() as d,patch.object(p,"get",return_value=io.BytesIO(data)):
            self.assertEqual(p.fetch_apk("fixture",{"commit":"a"*40},art,pathlib.Path(d)).read_bytes(),apk)
    def test_reject_tampered_checksum_and_revision(self):
        for revision,checksum in [("b"*40,None),("a"*40,"0"*64)]:
            data,_=self.fixture(revision,checksum)
            art={"id":123,"digest":"sha256:"+hashlib.sha256(data).hexdigest()}
            with tempfile.TemporaryDirectory() as d,patch.object(p,"get",return_value=io.BytesIO(data)),self.assertRaises(RuntimeError):
                p.fetch_apk("fixture",{"commit":"a"*40},art,pathlib.Path(d))
    def test_reject_bad_archive_digest(self):
        data,_=self.fixture()
        with tempfile.TemporaryDirectory() as d,patch.object(p,"get",return_value=io.BytesIO(data)),self.assertRaises(RuntimeError):
            p.fetch_apk("fixture",{"commit":"a"*40},{"id":123,"digest":"sha256:"+"0"*64},pathlib.Path(d))

    def test_approval_requires_exact_successful_candidate(self):
        commit="a"*40
        approval={"run_id":100,"commit":commit,"decision":"PUBLICAR-ANDROID","channel":"experimental","versionName":"0.1.0-exp.38","versionCode":38}
        def mock_api(path,token):
            base={"head_sha":commit,"head_branch":p.BRANCH,"head_repository":{"full_name":p.REPO}}
            if path=="/actions/runs/200":
                return dict(base,path=".github/workflows/android-publish-approved.yml",event=event,display_title=title,actor={"login":p.OWNER},triggering_actor={"login":actor},status="in_progress")
            if path=="/actions/runs/100":
                return dict(base,path=".github/workflows/android-candidate.yml",status="completed",conclusion="success")
            if path=="/actions/runs/200/jobs?per_page=100":
                return {"jobs":[{"name":"validate","conclusion":"success"},{"name":"probe","conclusion":probe}]}
            if path=="/actions/runs/100/jobs?per_page=100":
                return {"jobs":[{"name":"apk","conclusion":"success"},{"name":"emulator","conclusion":emulator}]}
            if "/workflows/production-smoke.yml/" in path:
                return {"workflow_runs":[dict(base,id=300,path=".github/workflows/production-smoke.yml",conclusion="success")]}
            if "/workflows/android-native-auth.yml/" in path:
                return {"workflow_runs":[dict(base,id=301,path=".github/workflows/android-native-auth.yml",conclusion="success")] if native else []}
            if path=="/actions/runs/300/jobs?per_page=100":
                return {"jobs":[{"name":"smoke","conclusion":"success"}]}
            if path=="/actions/runs/301/jobs?per_page=100":
                return {"jobs":[{"name":"native-auth","conclusion":"success"}]}
            if "/artifacts?" in path:return {"artifacts":[{"id":321,"name":"android-private-candidate","expired":False,"size_in_bytes":123,"digest":"sha256:"+"c"*64}]}
            raise AssertionError(path)
        valid="Publicar Android PUBLICAR experimental 0.1.0-exp.38 38 100"
        for variant in ("valid","emulator","native","probe","event","actor","channel","code","confirmation"):
            emulator="failure" if variant=="emulator" else "success"
            native=variant!="native"
            probe="failure" if variant=="probe" else "success"
            event="push" if variant=="event" else "workflow_dispatch"
            actor="other" if variant=="actor" else p.OWNER
            title=valid.replace("experimental","stable") if variant=="channel" else valid.replace("38 100","37 100") if variant=="code" else valid.replace("PUBLICAR","NAO") if variant=="confirmation" else valid
            with self.subTest(variant=variant),patch.object(p,"api",side_effect=mock_api):
                if variant=="valid":
                    result,artifact=p.verify_approval({"approval_run":200},"fixture")
                    self.assertEqual(result,approval);self.assertEqual(artifact["id"],321)
                else:
                    with self.assertRaises(RuntimeError):p.verify_approval({"approval_run":200},"fixture")

    def test_native_38_and_39_gates_require_exact_owner_commit_and_all_native_jobs(self):
        commit="a"*40
        for variant in ("valid","valid39","wrong_name39","wrong_code39","wrong_commit","wrong_path","wrong_code","wrong_owner","wrong_channel","failed_compile","failed_upgrade","failed_editor","failed_emulator","expired"):
            with self.subTest(variant=variant):
                def api(path,token):
                    base={"head_sha":commit,"head_branch":"main","head_repository":{"full_name":p.REPO}}
                    if path=="/actions/runs/200":
                        title="Publicar Android PUBLICAR experimental 0.1.6-native 38 100"
                        if variant in ("valid39","wrong_code39"):title=title.replace("0.1.6-native 38","0.1.7-native 39")
                        if variant=="wrong_code39":title=title.replace("39 100","38 100")
                        if variant=="wrong_name39":title=title.replace("0.1.6-native 38","0.1.8-native 39")
                        if variant=="wrong_code":title=title.replace("38 100","39 100")
                        if variant=="wrong_channel":title=title.replace("experimental","stable")
                        return dict(base,path=".github/workflows/android-publish-approved.yml",event="workflow_dispatch",display_title=title,actor={"login":p.OWNER},triggering_actor={"login":"other" if variant=="wrong_owner" else p.OWNER},status="in_progress")
                    if path=="/actions/runs/100":
                        return dict(base,head_sha="b"*40 if variant=="wrong_commit" else commit,path=".github/workflows/android-candidate.yml" if variant=="wrong_path" else ".github/workflows/native-android-ui.yml",status="completed",conclusion="success")
                    if path=="/actions/runs/200/jobs?per_page=100":
                        return {"jobs":[{"name":n,"conclusion":"success"} for n in ("validate","probe")]}
                    if path=="/actions/runs/100/jobs?per_page=100":
                        return {"jobs":[{"name":n,"conclusion":"failure" if variant==v else "success"} for n,v in (("compile","failed_compile"),("release-compatibility","failed_upgrade"),("editor-gate / actual-activity","failed_editor"),("emulator","failed_emulator"))]}
                    if path=="/actions/runs/100/artifacts?per_page=100":
                        return {"artifacts":[{"name":"native-current-unsigned","id":999,"expired":variant=="expired","size_in_bytes":1234,"digest":"sha256:"+"c"*64}]}
                    raise AssertionError(path)
                with patch.object(p,"api",side_effect=api):
                    if variant in ("valid","valid39"):
                        approval,artifact=p.verify_approval({"approval_run":200},"fixture")
                        version,code=("0.1.7-native",39) if variant=="valid39" else ("0.1.6-native",38)
                        self.assertEqual((approval["commit"],approval["versionName"],approval["versionCode"],artifact["id"]),(commit,version,code,999))
                    else:
                        with self.assertRaises(RuntimeError):p.verify_approval({"approval_run":200},"fixture")
    def test_previous_manifest_rejects_tampering_and_other_channel(self):
        # Local disposable certificate, never the production signer.
        with tempfile.TemporaryDirectory() as directory:
            d=pathlib.Path(directory);key=d/"key.pem";cert=d/"cert.der";manifest=d/"manifest.json"
            subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=fixture","-keyout",str(key),"-outform","DER","-out",str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            fingerprint=p.sha(cert)
            payload=json.dumps({"versionCode":37,"certificateSha256":fingerprint,"packageName":"com.petherson.avc","channel":"experimental","sha256":"a"*64}).encode()
            signature=subprocess.check_output(["openssl","dgst","-sha256","-sign",str(key)],input=payload)
            def envelope(data,sig):
                manifest.write_text(json.dumps({"payload":base64.b64encode(data).decode(),"signature":base64.b64encode(sig).decode()}))
            with patch.object(p,"FP",fingerprint):
                envelope(payload,signature)
                self.assertEqual(p.verified_manifest(manifest,cert,"experimental")["versionCode"],37)
                with self.assertRaises(RuntimeError):p.verified_manifest(manifest,cert,"stable")
                envelope(payload.replace(b"37",b"38",1),signature)
                with self.assertRaises(RuntimeError):p.verified_manifest(manifest,cert,"experimental")
                envelope(payload,b"x"*len(signature))
                with self.assertRaises(RuntimeError):p.verified_manifest(manifest,cert,"experimental")

    def test_native_identity_rejects_wrong_version_architecture_and_signer(self):
        good="package: name='com.petherson.avc' versionCode='38' versionName='0.1.6-native'\nsdkVersion:'26'\ntargetSdkVersion:'35'\nnative-code: 'arm64-v8a' 'armeabi-v7a' 'x86' 'x86_64'\n"
        for badging,signer,valid in ((good,p.FP,True),(good.replace("38","37"),p.FP,False),(good.replace(" 'x86_64'",""),p.FP,False),(good,"0"*64,False)):
            with patch.object(p.subprocess,"check_output",side_effect=[badging,"Signer #1 certificate SHA-256 digest: "+signer+"\n"]):
                if valid:p.verify_native_identity(pathlib.Path("fixture.apk"),38,"0.1.6-native",signed=True)
                else:
                    with self.assertRaises(RuntimeError):p.verify_native_identity(pathlib.Path("fixture.apk"),38,"0.1.6-native",signed=True)

    def test_apk31_exact_test_only_evidence(self):
        raw=base64.b64decode("UEsDBBQACAAIAKMGjl0AAAAAAAAAAAAAAAALAAAAcmVwb3J0Lmpzb25VUj2P2zAM3fMrHjwH6J6brh1uuAI3FoeiAyPRtnoqqVKU06Dofy9kx+l11BP4Psj3+wAMY/rlzXg4wa3xsUNlvtYUKA8njJTrBhpTflKdMv8HO1evwwlfD0AftbSQM6qTeSuIXEtyhhZPKpQh5GlhnC3FiTFSys24giSiCS2UMp0z4wufnz4/QBSBZKEKNbBMSRjGPxtXH46bYuRMV447caDS4+Dx0zOKcWVbuO4zHLsx5yOMv3Po7zCTTAzTnCvOFN5QaeR8fUArkZztva1d041iugXKOiX5x5dkoZwignFk8UR5C1fYalodbP+ubyzw2bRNM35oeMNCLd9j7TmCipvmCpWbVGejELSJH9/JrPjH15dncPcmE4qpb6bOPKoxkpR2F6hca9LuvLoaR9DY0xpnpYhL8lmbo1CtF7W4T922/PLYfEagnNeVbekrLqYyQS1NST6sm15dGZdM1zvn2o1u0FgiG9tOfjtwN9C/b+VAVK4Q9X7PhcX39BBa0kT9Dr0eWSdtPhyAb2szu37r1Rx6CI7D4c9fUEsHCKoJPKuZAQAA8QIAAFBLAQItAxQACAAIAKMGjl2qCTyrmQEAAPECAAALAAAAAAAAAAAAIACkgQAAAAByZXBvcnQuanNvblBLBQYAAAAAAQABADkAAADSAQAAAAA=")
        approval={"run_id":49187703947,"commit":p.APK31_SOURCE,"decision":"PUBLICAR-ANDROID"}
        art={"id":16707216901,"digest":"sha256:9d6431651d075e5e99fd0342a906f1e1e25d4d3efa3de787b5522614509f45af"}
        for variant in ("valid","wrong_artifact","app_change","different_patch","not_descendant","failed_native","failed_browser","wrong_workflow","wrong_actor","expired","wrong_report","tampered_zip"):
            with self.subTest(variant=variant):
                def mock_api(path,token):
                    if path.startswith("/compare/"):
                        base,head=path.removeprefix("/compare/").split("...")
                        native=head==p.APK31_NATIVE
                        name=p.APK31_TEST_PATH if native else p.APK31_BROWSER_PATH
                        old="await integration.locator('summary').click();" if native else "paths: ['web/studio/auth*',]"
                        new="await integration.locator(':scope > summary').click();" if native else "paths: ['web/studio/auth*','web/studio/screen-capture.js',]"
                        if variant=="different_patch":new="assert True"
                        files=[{"filename":name,"status":"modified","additions":1,"deletions":1,"patch":"@@ -1 +1 @@\n-"+old+"\n+"+new}]
                        if variant=="app_change":files.append({"filename":"web/studio/main.js"})
                        return {"status":"ahead","ahead_by":1,"behind_by":1 if variant=="not_descendant" else 0,"total_commits":1,"base_commit":{"sha":base},"merge_base_commit":{"sha":base},"commits":[{"sha":head}],"files":files}
                    if path in ("/actions/runs/49187865280","/actions/runs/49189745715"):
                        native=path.endswith("49187865280")
                        return {"id":49187865280 if native else 49189745715,"workflow_id":0 if variant=="wrong_workflow" else (452624939 if native else 452443493),"head_sha":p.APK31_NATIVE if native else p.APK31_BROWSER,"head_branch":p.BRANCH,"head_repository":{"full_name":p.REPO},"path":".github/workflows/android-native-auth.yml" if native else p.APK31_BROWSER_PATH,"event":"push","actor":{"login":p.OWNER if variant!="wrong_actor" else "other"},"triggering_actor":{"login":p.OWNER},"status":"completed","conclusion":"failure" if (native and variant=="failed_native") or (not native and variant=="failed_browser") else "success","run_attempt":1}
                    if path.endswith("/jobs?per_page=100"):
                        return {"jobs":[{"name":"native-auth" if "49187865280" in path else "smoke","conclusion":"success"}]}
                    if path=="/actions/artifacts/16706886582":
                        return {"id":16706886582,"name":"native-auth-evidence","expired":variant=="expired","digest":"sha256:"+("0"*64 if variant=="wrong_report" else hashlib.sha256(raw).hexdigest()),"workflow_run":{"id":49187865280,"head_sha":p.APK31_NATIVE},"size_in_bytes":len(raw)}
                    raise AssertionError(path)
                selected=dict(art,id=1) if variant=="wrong_artifact" else art
                with patch.object(p,"api",side_effect=mock_api),patch.object(p,"get",return_value=io.BytesIO(raw+b"x" if variant=="tampered_zip" else raw)),patch.object(p.syslog,"syslog"):
                    if variant=="valid":p.verify_apk31_equivalence(approval,selected,"fixture")
                    else:
                        with self.assertRaises(RuntimeError):p.verify_apk31_equivalence(approval,selected,"fixture")

if __name__=="__main__":unittest.main()
