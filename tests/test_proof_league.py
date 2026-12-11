"""ProofLeague V2 state-machine and evidence tests with deterministic GenLayer shims."""
import importlib.util
import json
from pathlib import Path
import sys
import types
import unittest
from hashlib import sha256

shim = types.ModuleType("genlayer")
class Map(dict):
    @classmethod
    def __class_getitem__(cls, item): return cls
shim.TreeMap = Map
shim.u256 = int
shim.gl = types.SimpleNamespace(Contract=object, public=types.SimpleNamespace(view=lambda f:f, write=lambda f:f),
    message=types.SimpleNamespace(sender_address="host"), vm=types.SimpleNamespace(UserError=ValueError),
    nondet=types.SimpleNamespace(web=types.SimpleNamespace()), eq_principle=types.SimpleNamespace(strict_eq=lambda fn:fn()))
sys.modules["genlayer"] = shim
spec = importlib.util.spec_from_file_location("proof_league", Path(__file__).resolve().parents[1]/"contracts"/"proof_league.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

SHA = "c"*40
README = b"# Real demo\nhttps://example.github.io/demo npm test\n"
MANIFEST = b'{"scripts":{"test":"node --test"}}'
PASTE = b'{"description":"npm test"}'

class ProofLeagueTest(unittest.TestCase):
    def setUp(self):
        self.c = mod.ProofLeague()
        self.c.boards, self.c.entries, self.c.seen = Map(), Map(), Map()
        self.time = 1700000000
        mod.now_s = lambda: self.time
        self.wallet("host")
        self.c.create_challenge("Reviewer Sprint", "Submit working notes for your public GitHub project.")
        self.calls = []
        self.sources = {}
        def fetch(url, headers):
            self.calls.append((url, headers))
            return types.SimpleNamespace(**dict(zip(("status","body"), self.sources.get(url, (404,b"")))))
        shim.gl.nondet.web.get = fetch
    def wallet(self, name): shim.gl.message.sender_address = name
    def submit(self, who, repo, ci=None):
        self.wallet(who)
        if ci is not None:
            self.c.submit_with_ci(1, "example", repo, SHA, ci)
        else:
            self.c.submit(1, "example", repo, SHA)
    def files(self, repo, readme=(200,README), manifest=(200,MANIFEST)):
        raw = mod.source_for("example",repo,SHA)
        self.sources[raw] = readme
        self.sources[raw[:-9]+"package.json"] = manifest
    def ci(self, repo="one", run_id=42, **kw):
        run = dict(id=run_id, head_sha=SHA, repository={"full_name":"example/"+repo},
                   head_repository={"full_name":"example/"+repo},event="push", status="completed",
                   conclusion="success", run_attempt=2, irrelevant="not part of receipt")
        run.update(kw)
        self.sources[f"https://api.github.com/repos/example/{repo}/actions/runs/{run_id}"]=(200,json.dumps(run).encode())
    def open_judging(self, ci=None):
        self.submit("alice","one",ci)
        self.submit("bob","two")
        self.wallet("host")
        self.c.lock(1)
    def read(self): return json.loads(self.c.challenge(1))

    def test_exact_sources_and_consensus_receipt(self):
        self.open_judging(42); self.files("one"); self.ci()
        self.c.verify(1,1)
        verdict=self.read()["entries"][0]["verdict"]
        raw=mod.source_for("example","one",SHA)
        self.assertEqual([r[0] for r in self.calls],[raw, raw[:-9]+"package.json","https://api.github.com/repos/example/one/actions/runs/42"])
        self.assertEqual(verdict["score"],100)
        self.assertEqual(verdict["sha256"],sha256(README).hexdigest())
        self.assertEqual(verdict["artifacts"][1]["sha256"],sha256(MANIFEST).hexdigest())
        self.assertEqual(verdict["artifacts"][2]["digest_scope"],"normalized GitHub run fields")
        self.assertEqual(verdict["artifacts"][2]["url"],"https://github.com/example/one/actions/runs/42")
        self.assertEqual(self.calls[-1][1]["X-GitHub-Api-Version"],"2022-11-28")

    def test_pasted_links_and_commands_get_no_manifest_or_ci_points(self):
        self.open_judging(); self.files("one",manifest=(200,PASTE))
        self.c.verify(1,1)
        verdict=self.read()["entries"][0]["verdict"]
        self.assertEqual([c["points"] for c in verdict["checks"]],[20,0,0])
        self.assertEqual(len(self.calls),2)

    def test_wrong_commit_wrong_repo_unsigned_event_and_failed_ci_do_not_score(self):
        for changes in ({"head_sha":"d"*40},{"head_repository":{"full_name":"example/elsewhere"}},
                        {"repository":{"full_name":"example/elsewhere"}},{"event":"pull_request"},
                        {"id":33},{"conclusion":"failure"},{"run_attempt":"1"}):
            with self.subTest(changes=changes):
                self.setUp(); self.open_judging(42); self.files("one"); self.ci(**changes)
                self.c.verify(1,1)
                self.assertEqual(self.read()["entries"][0]["verdict"]["score"],50)

    def test_unfinished_run_and_rate_limit_do_not_make_permanent_verdict(self):
        self.open_judging(42); self.files("one"); self.ci(status="in_progress")
        with self.assertRaisesRegex(ValueError,"retry"): self.c.verify(1,1)
        self.sources["https://api.github.com/repos/example/one/actions/runs/42"] = (429,b"rate limit")
        with self.assertRaisesRegex(ValueError,"retry"): self.c.verify(1,1)
        self.assertEqual(self.read()["judged_count"],0)
        self.ci()
        self.c.verify(1,1)
        self.assertEqual(self.read()["judged_count"],1)

    def test_missing_invalid_and_oversize_readme_are_unranked(self):
        for blob in ((404,b""),(200,b" \n"),(200,b"\xff"),(200,b"x"*(mod.MAX_BYTES+1))):
            self.setUp(); self.open_judging(); self.files("one",readme=blob)
            self.c.verify(1,1)
            self.assertEqual(self.read()["entries"][0]["verdict"]["status"],"unranked")
            self.assertEqual(len(self.calls),1)

    def test_url_and_id_validation(self):
        self.assertIn(SHA, mod.source_for("example","test",SHA))
        for a,b,c in [("example/evil","one",SHA),("example","../oops",SHA),("example","one","main"),("example","%2f",SHA)]:
            with self.assertRaises(ValueError): mod.source_for(a,b,c)
        for ci in [0,mod.MAX_CI_ID+1]:
            with self.assertRaises(ValueError): self.submit("alice","One",ci)

    def test_host_distinct_wallets_and_case_insensitive_repos(self):
        with self.assertRaises(ValueError): self.submit("host","zero")
        self.submit("alice","One")
        with self.assertRaises(ValueError): self.submit("alice","Other")
        with self.assertRaises(ValueError): self.submit("bob","one")
        self.submit("bob","Two")
        with self.assertRaises(ValueError): self.c.lock(1)
        self.wallet("host"); self.c.lock(1)
        with self.assertRaises(ValueError): self.submit("third","other")

    def test_unattended_challenge_closes_and_can_be_judged_permissionlessly(self):
        self.submit("alice","One"); self.submit("bob","Two")
        self.time += mod.SUBMISSION_SECONDS
        with self.assertRaisesRegex(ValueError,"closed"): self.submit("third","Three")
        self.wallet("observer"); self.c.lock(1)
        self.files("one");self.files("two",manifest=(404,b""))
        self.c.verify(1,1); self.c.verify(1,2); self.c.finalize(1)
        self.assertEqual(self.read()["phase"],"finalized")
        self.assertEqual(self.read()["ranking"],[{"entry":1,"rank":1,"score":50},{"entry":2,"rank":2,"score":20}])

    def test_timeout_records_unreviewed_entry_without_inventing_a_winner(self):
        self.open_judging()
        self.files("one"); self.c.verify(1,1)
        with self.assertRaises(ValueError): self.c.finalize(1)
        self.time += mod.SUBMISSION_SECONDS + mod.REVIEW_SECONDS
        with self.assertRaises(ValueError): self.c.verify(1,2)
        self.wallet("observer"); self.c.finalize(1)
        board=self.read()
        self.assertEqual(board["phase"],"cancelled")
        self.assertEqual(board["ranking"],[])
        self.assertTrue(board["partial_review"])
        self.assertEqual(board["timed_out_count"],1)
        self.assertEqual(board["judged_count"],1)
        self.assertEqual(board["entries"][1]["verdict"]["status"],"unranked")

    def test_expiry_cancel_when_too_few_submissions(self):
        self.submit("alice","one")
        self.time+=mod.SUBMISSION_SECONDS
        self.wallet("visitor"); self.c.lock(1)
        self.assertEqual(self.read()["phase"],"cancelled")

    def test_ties_and_finalization_immutability(self):
        self.open_judging()
        self.files("one"); self.files("two"); self.c.verify(1,1); self.c.verify(1,2)
        with self.assertRaises(ValueError): self.c.verify(1,1)
        self.c.finalize(1)
        self.assertEqual([x["rank"] for x in self.read()["ranking"]],[1,1])
        with self.assertRaises(ValueError): self.c.finalize(1)

    def test_bounds_and_directory(self):
        with self.assertRaises(ValueError): self.c.lock(1)
        for i in range(8): self.submit("wallet"+str(i),"repo"+str(i))
        with self.assertRaises(ValueError): self.submit("another","another")
        self.assertEqual(json.loads(self.c.directory())[0]["entries_count"],8)
        self.assertEqual(self.c.challenge(99),"")

if __name__=="__main__": unittest.main()
