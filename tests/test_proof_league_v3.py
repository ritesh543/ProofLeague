"""Lifecycle and guard tests for the project-review contract."""
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import types
import unittest
from test_proof_league import Map, shim

spec=importlib.util.spec_from_file_location("proof_league_v3",Path(__file__).resolve().parents[1]/"contracts"/"proof_league_v3.py")
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
HOST,A,B,ENTRANT,OTHER,STRANGER=["0x"+i*40 for i in "123456"]
SHA="c"*40
FILE="src/main.py"
DEMO="https://example.github.io/demo/"
BODY=b"def main():\n    return 42\n"

def review(values=(24,25,21,12), mode="checked", line=1):
    return json.dumps({"demo_status":mode,"line":line,"criteria":{k:{"points":v,"reason":"Specific observed reason for this score."} for (k,_),v in zip(mod.RULES,values)}})

class V3(unittest.TestCase):
    def setUp(self):
        self.c=mod.ProofLeague()
        self.c.boards,self.c.entries,self.c.seen=Map(),Map(),Map()
        self.now=1700000000
        mod.now_s=lambda:self.now
        self.wallet(HOST)
        self.c.create_challenge("Public Tools", "Build something that makes public information easier to use.", A,B)
        self.responses={}
        self.calls=[]
        def fetch(url,headers):
            self.calls.append(url)
            status,body=self.responses.get(url,(404,b""))
            return types.SimpleNamespace(status=status,body=body)
        shim.gl.nondet.web.get=fetch
    def wallet(self,w):shim.gl.message.sender_address=w
    def board(self):return json.loads(self.c.challenge(1))
    def entry(self,i=1):return self.board()["entries"][i-1]
    def submit(self,w=ENTRANT,repo="Project",demo=DEMO):
        self.wallet(w);self.c.submit(1,"Owner",repo,SHA,FILE,demo)
    def ready(self, second_demo=DEMO, verify=True):
        self.submit();self.submit(OTHER,"Second",second_demo)
        self.wallet(HOST);self.c.lock(1)
        self.responses.update({mod.source_for("Owner",r,SHA,FILE):(200,BODY) for r in ("Project","Second")})
        if verify:
            self.c.verify(1,1);self.c.verify(1,2)
    def judge(self,w,i,payload):
        self.wallet(w);self.c.review(1,i,payload)
    def test_locks_distinct_reviewers_and_excludes_conflicts(self):
        self.wallet(HOST)
        for pair in ((A,A),(A,HOST),(A,"no")):
            with self.assertRaises(ValueError):self.c.create_challenge("Public Tools","Build something useful for the community.",*pair)
        for w in (HOST,A,B):
            with self.assertRaises(ValueError):self.submit(w)
        self.submit()
        with self.assertRaises(ValueError):self.submit(OTHER,"PROJECT")
        self.assertEqual(self.board()["reviewers"],[A,B])
    def test_fetches_exact_code_before_any_review(self):
        self.ready(verify=False)
        with self.assertRaisesRegex(ValueError,"Verify"):self.judge(A,1,review())
        self.c.verify(1,1)
        self.assertEqual(self.calls,[f"https://raw.githubusercontent.com/owner/project/{SHA}/{FILE}"])
        self.assertEqual(self.entry()["evidence"]["sha256"],sha256(BODY).hexdigest())
        self.assertEqual(self.entry()["evidence"]["lines"],2)
        self.assertIsNone(self.entry()["verdict"])
    def test_no_readme_or_path_escape_as_code_proof(self):
        for bad in ("README.md","../../secret.js","src//x.js","src/x.min.js","src/x.js?one"):
            with self.assertRaises(ValueError):mod.source_for("Owner","Project",SHA,bad)
        for bad in ("javascript:alert(0)","http://example.com","https://user@example.com"):
            with self.assertRaises(ValueError):mod.check_demo_link(bad)
    def test_only_assigned_distinct_reviews_and_exact_average(self):
        self.ready()
        with self.assertRaises(ValueError):self.judge(STRANGER,1,review())
        self.judge(A,1,review())
        self.assertIsNone(self.entry()["verdict"])
        with self.assertRaises(ValueError):self.judge(A,1,review())
        self.judge(B,1,review((21,24,21,11)))
        self.assertEqual(self.entry()["verdict"]["score"],79.5)
        self.assertEqual(self.entry()["verdict"]["spread"],5)
        self.assertEqual(self.board()["judged_count"],1)
        with self.assertRaises(ValueError):self.c.finalize(1)
    def test_category_bounds_reason_and_file_line(self):
        self.ready()
        for payload in (review((31,15,20,10)),review(line=3),review().replace("Specific observed reason for this score.","tiny"),review().replace('"potential"', '"value"').replace('"working"', '"other"')):
            with self.assertRaises(ValueError):self.judge(A,1,payload)
    def test_unchecked_or_missing_demo_caps_scores(self):
        self.ready(second_demo="")
        with self.assertRaises(ValueError):self.judge(A,2,review())
        with self.assertRaises(ValueError):self.judge(A,2,review(mode="not_provided"))
        self.judge(A,2,review((20,12,20,8),"not_provided"))
        with self.assertRaises(ValueError):self.judge(B,1,review(mode="blocked"))
        self.judge(B,1,review((20,8,20,6),"blocked"))
    def test_ties_and_finalization(self):
        self.ready()
        for i in (1,2):
            for w in (A,B):
                self.judge(w,i,review())
        self.c.finalize(1)
        self.assertEqual([r["rank"] for r in self.board()["ranking"]],[1,1])
        with self.assertRaises(ValueError):self.judge(A,1,review())
    def test_missing_file_and_missing_review_cannot_win(self):
        self.ready(verify=False)
        self.responses={}
        self.c.verify(1,1)
        self.now+=2*mod.DAY
        self.c.finalize(1)
        self.assertEqual(self.board()["phase"],"cancelled")
        self.assertFalse(self.board()["ranking"])
        self.assertEqual(self.entry(2)["verdict"]["status"],"unranked")
    def test_transient_git_failure_can_retry(self):
        self.ready(verify=False)
        url=mod.source_for("Owner","Project",SHA,FILE)
        self.responses[url]=(429,b"")
        with self.assertRaisesRegex(ValueError,"temporarily"):self.c.verify(1,1)
        self.assertIsNone(self.entry()["evidence"])
        self.responses[url]=(200,BODY);self.c.verify(1,1)
        self.assertEqual(self.entry()["evidence"]["status"],"verified")
