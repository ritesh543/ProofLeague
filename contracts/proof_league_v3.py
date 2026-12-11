# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
"""ProofLeague V3: evidence-qualified, two-reviewer builder challenges."""
import hashlib
import json
import re
from datetime import datetime, timezone
from genlayer import gl, TreeMap, u256

RUBRIC = "project-review-v3"
RULES = (("usefulness", 30), ("working", 30), ("code", 25), ("usability", 15))
MAX_BYTES = 131072
MAX_ENTRIES = 8
DAY = 86400

def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"))

def require(condition, text):
    if not condition:
        raise gl.vm.UserError(text)

def caller():
    return str(gl.message.sender_address).lower()

def now_s():
    return int(datetime.now(timezone.utc).timestamp())

def address(s):
    require(bool(re.fullmatch(r"0x[0-9a-fA-F]{40}", s)) and int(s[2:], 16) != 0, "Enter a valid reviewer wallet address")
    return s.lower()

def source_for(owner, repo, commit, path):
    require(bool(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}", owner)), "Invalid GitHub owner")
    require(bool(re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", repo)) and repo not in (".", ".."), "Invalid repository")
    require(bool(re.fullmatch(r"[0-9a-fA-F]{40}", commit)), "Use the full GitHub commit ID")
    require(3 <= len(path) <= 180 and bool(re.fullmatch(r"[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*", path)) and all(p not in (".","..") for p in path.split("/")), "Invalid source file path")
    require(path.lower().rsplit(".",1)[-1] in ("py","js","ts","jsx","tsx","mjs","cjs","go","rs","java","kt","swift","sol","cs","rb","php","vue","svelte","html","css","cpp","c","h","zig","ex","scala","dart","sh","lua") and not path.lower().endswith((".min.js",".bundle.js")), "Choose a readable implementation file")
    return "https://raw.githubusercontent.com/" + owner.lower()+"/"+repo.lower()+"/"+commit.lower()+"/"+path

def check_demo_link(url):
    require(not url or (len(url)<=350 and bool(re.fullmatch(r"https://[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:[/?#][!-~]*)?",url)) and not any(c in url for c in ("@",chr(92),"<",">",chr(34)))), "Use a public HTTPS demo URL")
    return url

def retrieve(url):
    response = gl.nondet.web.get(url,headers={"Accept":"text/plain","Accept-Encoding":"identity"})
    if response.status in (404,410):
        return {"status":"unavailable","reason":"Source file does not exist at this GitHub commit"}
    if response.status != 200:
        return {"status":"retry"}
    body = response.body
    if not body or len(body) > MAX_BYTES:
        return {"status":"unavailable","reason":"Source file is empty or over 128 KiB"}
    try:
        body_text=body.decode("utf-8")
    except UnicodeError:
        return {"status":"unavailable","reason":"Source file is not readable UTF-8 text"}
    lines=body_text.splitlines()
    if len(lines) < 2 or not body_text.strip():
        return {"status":"unavailable","reason":"Choose a readable source file with multiple lines"}
    return {"status":"verified","sha256":hashlib.sha256(body).hexdigest(),"bytes":len(body),"lines":len(lines)}

def review_data(raw, evidence, demo):
    require(len(raw)<=3600,"Review is too long")
    try:
        data=json.loads(raw)
    except (ValueError,TypeError):
        raise gl.vm.UserError("Invalid review format")
    require(type(data) is dict and set(data)=={"demo_status","line","criteria"},"Review fields are incomplete")
    mode=data["demo_status"]
    require(mode in ("checked","blocked","not_provided"),"Set what happened when you tried the demo")
    require((bool(demo) and mode in ("checked","blocked")) or (not demo and mode=="not_provided"),"Demo status does not match the submission")
    line=data["line"]
    require(type(line) is int and 1<=line<=evidence["lines"],"Point to a real line in the verified source file")
    marks=data["criteria"]
    require(type(marks) is dict and set(marks)=={key for key,_ in RULES},"Score all four categories")
    result=[]
    for key,maximum in RULES:
        item=marks[key]
        require(type(item) is dict and set(item)=={"points","reason"},"Each score needs a reason")
        points=item["points"]
        reason=item["reason"]
        require(type(points) is int and 0<=points<=maximum,"Score exceeds category maximum")
        require(type(reason) is str and 20<=len(reason.strip())<=220,"Explain each score in 20–220 characters")
        if mode!="checked":
            require((key!="working" or points<=12) and (key!="usability" or points<=8),"Unobserved demos cap working product at 12 and usability at 8")
        result.append({"id":key,"max":maximum,"points":points,"reason":reason.strip()})
    return {"demo_status":mode,"line":line,"criteria":result,"total":sum(x["points"] for x in result)}

class ProofLeague(gl.Contract):
    count:u256
    boards:TreeMap[u256,str]
    entries:TreeMap[str,str]
    seen:TreeMap[str,bool]

    def __init__(self):
        self.count=u256(0)

    def _key(self,board,slot):
        return str(int(board))+":"+str(int(slot))

    def _get(self,board):
        raw=self.boards.get(board,"")
        require(bool(raw),"Challenge not found")
        return json.loads(raw)

    def _entry(self,board,slot,b):
        require(1<=int(slot)<=b["entries_count"],"Project not found")
        return json.loads(self.entries[self._key(board,slot)])

    @gl.public.view
    def directory(self)->str:
        first=max(1,int(self.count)-15)
        return encode([json.loads(self.boards[u256(i)]) for i in range(int(self.count),first-1,-1)])

    @gl.public.view
    def challenge(self,board:u256)->str:
        raw=self.boards.get(board,"")
        if not raw:
            return ""
        b=json.loads(raw)
        b["entries"]=[json.loads(self.entries[self._key(board,i)]) for i in range(1,b["entries_count"]+1)]
        return encode(b)

    @gl.public.write
    def create_challenge(self,title:str,brief:str,reviewer_a:str,reviewer_b:str)->None:
        title,brief=title.strip(),brief.strip()
        require(6<=len(title)<=72 and 20<=len(brief)<=400,"Check name and brief length")
        judges=[address(reviewer_a),address(reviewer_b)]
        require(judges[0]!=judges[1] and caller() not in judges,"Pick two different reviewer wallets, neither belonging to the host")
        self.count=u256(int(self.count)+1)
        start=now_s()
        self.boards[self.count]=encode({"id":int(self.count),"title":title,"brief":brief,"host":caller(),"reviewers":judges,"phase":"open","entries_count":0,"verified_count":0,"judged_count":0,"rubric":RUBRIC,"submission_deadline":start+DAY,"review_deadline":start+2*DAY})

    @gl.public.write
    def submit(self,board:u256,owner:str,repo:str,commit:str,path:str,demo:str)->None:
        b=self._get(board)
        require(b["phase"]=="open" and now_s()<b["submission_deadline"],"Entries are closed")
        require(b["entries_count"]<MAX_ENTRIES,"Challenge is full")
        who=caller()
        require(who!=b["host"] and who not in b["reviewers"],"Hosts and assigned reviewers cannot enter their own challenge")
        source=source_for(owner,repo,commit,path)
        demo=check_demo_link(demo.strip())
        seen_wallet=str(int(board))+":wallet:"+who
        seen_repo=str(int(board))+":repo:"+owner.lower()+"/"+repo.lower()
        require(not self.seen.get(seen_wallet,False) and not self.seen.get(seen_repo,False),"This wallet or project has already entered")
        slot=b["entries_count"]+1
        self.entries[self._key(board,slot)]=encode({"id":slot,"wallet":who,"repository":owner+"/"+repo,"commit":commit.lower(),"path":path,"source":source,"demo":demo,"evidence":None,"reviews":[],"verdict":None})
        self.seen[seen_wallet]=True
        self.seen[seen_repo]=True
        b["entries_count"]=slot
        self.boards[board]=encode(b)

    @gl.public.write
    def lock(self,board:u256)->None:
        b=self._get(board)
        current=now_s()
        require(b["phase"]=="open","Challenge is not open")
        require(current>=b["submission_deadline"] or caller()==b["host"],"Only the host can close entries early")
        if b["entries_count"]<2:
            require(current>=b["submission_deadline"],"Need at least two entries before closing")
            b["phase"]="cancelled"
            b["reason"]="Fewer than two projects entered"
        elif current>=b["review_deadline"]:
            b["phase"]="cancelled"
            b["reason"]="Review window has expired"
        else:
            b["phase"]="judging"
        self.boards[board]=encode(b)

    @gl.public.write
    def verify(self,board:u256,slot:u256)->None:
        b=self._get(board)
        require(b["phase"]=="judging" and now_s()<b["review_deadline"],"Reviews are not open")
        item=self._entry(board,slot,b)
        require(item["evidence"] is None,"Source has already been checked")
        source=item["source"]
        def answer():
            return encode(retrieve(source))
        proof=json.loads(gl.eq_principle.strict_eq(answer))
        require(proof["status"]!="retry","GitHub is temporarily unavailable; try again")
        item["evidence"]=proof
        if proof["status"]=="verified":
            b["verified_count"]+=1
        else:
            item["verdict"]={"status":"unranked","reason":proof["reason"]}
            b["judged_count"]+=1
        self.entries[self._key(board,slot)]=encode(item)
        self.boards[board]=encode(b)

    @gl.public.write
    def review(self,board:u256,slot:u256,review_json:str)->None:
        b=self._get(board)
        require(b["phase"]=="judging" and now_s()<b["review_deadline"],"Reviews are not open")
        who=caller()
        require(who in b["reviewers"],"Only assigned reviewers can score")
        item=self._entry(board,slot,b)
        require(item["evidence"] is not None and item["evidence"]["status"]=="verified","Verify the exact GitHub source before scoring")
        require(not any(r["reviewer"]==who for r in item["reviews"]),"You already reviewed this entry")
        receipt=review_data(review_json,item["evidence"],item["demo"])
        receipt["reviewer"]=who
        receipt["submitted_at"]=now_s()
        item["reviews"].append(receipt)
        if len(item["reviews"])==2:
            a,d=item["reviews"]
            twice=a["total"]+d["total"]
            checks=[{"id":key,"max":maximum,"points":(a["criteria"][i]["points"]+d["criteria"][i]["points"])/2} for i,(key,maximum) in enumerate(RULES)]
            item["verdict"]={"status":"scored","score_twice":twice,"score":twice/2,"checks":checks,"spread":abs(a["total"]-d["total"]),"sha256":item["evidence"]["sha256"]}
            b["judged_count"]+=1
        self.entries[self._key(board,slot)]=encode(item)
        self.boards[board]=encode(b)

    @gl.public.write
    def finalize(self,board:u256)->None:
        b=self._get(board)
        current=now_s()
        require(b["phase"]=="judging" and (b["judged_count"]==b["entries_count"] or current>=b["review_deadline"]),"Wait for both reviews per entry or for the review deadline")
        ranked=[]
        timed_out=0
        for i in range(1,b["entries_count"]+1):
            key=self._key(board,i)
            item=json.loads(self.entries[key])
            verdict=item["verdict"]
            if verdict is None:
                timed_out+=1
                item["verdict"]={"status":"unranked","reason":"The source check or both reviews were incomplete at the deadline"}
                self.entries[key]=encode(item)
            elif verdict["status"]=="scored":
                ranked.append({"entry":i,"score":verdict["score"],"score_twice":verdict["score_twice"]})
        ranked.sort(key=lambda e:(-e["score_twice"],e["entry"]))
        for i,row in enumerate(ranked):
            row["rank"]=ranked[i-1]["rank"] if i and row["score_twice"]==ranked[i-1]["score_twice"] else i+1
        b["phase"]="finalized" if len(ranked)>=2 else "cancelled"
        b["ranking"]=ranked if len(ranked)>=2 else []
        b["partial_review"]=timed_out>0
        b["timed_out_count"]=timed_out
        b["finalized_at"]=current
        if len(ranked)<2:
            b["reason"]="Fewer than two projects had both reviews"
        self.boards[board]=encode(b)

