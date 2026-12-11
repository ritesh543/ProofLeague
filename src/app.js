import {connect, read, write, observe, EXPLORER, HASH, ADDRESS} from './chain.js'
import {deployment as currentDeployment} from './deployment.js'
import {deployment as previousDeployment} from './deployment-v2.js'
import {categories,httpsDemo,parseSourceLink,sourceGitHub,reviewBounds,parseScorecard} from './project-v3.js'
import {parseEntry,parseProjectLink} from './entry-links.js'
import {createWalletRegistry,walletAppLinks,shareWalletURL} from './wallets.js'
const by=id=>document.getElementById(id)
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const short=address=>address?.slice(0,6)+'…'+address?.slice(-4)
const idValue=value=>/^\d{1,15}$/.test(String(value))&&Number(value)>0?Number(value):null
const pinned=raw=>{
  try{
    const u=new URL(raw)
    return u.origin==='https://raw.githubusercontent.com'&&!u.search&&!u.hash&&/^\/[\w-]+\/[\w.-]+\/[a-f0-9]{40}\/README\.md$/.test(u.pathname)?u.href:''
  }catch{return ''}
}
const artifactURL=raw=>{
  try{
    const u=new URL(raw)
    if(u.search||u.hash||u.username||u.password)return ''
    const repo=/^\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/(?:actions\/runs\/[1-9][0-9]*|blob\/[a-f0-9]{40}\/(?:README\.md|package\.json))$/
    const src=/^\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/[a-f0-9]{40}\/(?:README\.md|package\.json)$/
    if(u.origin==='https://github.com'&&repo.test(u.pathname))return u.href
    if(u.origin==='https://raw.githubusercontent.com'&&src.test(u.pathname))return u.href
  }catch{}
  return ''
}
const archive=new URLSearchParams(location.search).get('version')==='2'
const deployment=archive?previousDeployment:currentDeployment
const v2=deployment.version===2
const v3=deployment.version===3
const utc=value=>{
  const n=Number(value)
  if(!Number.isFinite(n)||n<1||n>4102444800)return ''
  return new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(n*1000)+' UTC'
}
const labels={readme:'Pinned README',test:'Pinned project manifest',ci:'GitHub Actions run'}
const rule=v3?categories.map(c=>[c.max,c.title,c.help]):v2?[
  [20,'A project write-up','We find the README for the exact version you submit.'],
  [30,'A test setup','Your project lists a command someone can use to run its tests.'],
  [50,'A matching GitHub check','GitHub reports a successful Actions run for the same project and version. ProofLeague doesn’t run the tests itself.']
]:[[30,'Demo link','Your write-up links to the demo.'],[25,'Setup command','It tells people how to run the project.'],[25,'Test command','It tells people how to run tests.'],[20,'Test-network proof','It includes a StudioNet explorer link.']]
by('rubric').innerHTML=rule.map(([n,title,body])=>'<article><strong>'+n+'</strong><span>'+title+'</span><p>'+body+'</p></article>').join('')
by('version-link').href=archive?'./':'?version=2#challenge=1'
by('version-link').textContent=archive?'Back to project judging':'Old scoring archive'
by('rule-summary').textContent=archive?'This archive used a documentation and CI checklist. Those scores are not comparable with current project scores.':'Two assigned reviewers score the same project version. Both explain their scores before a rank appears.'
if(archive){document.querySelector('.review-route')?.setAttribute('hidden','');by('arena-heading').textContent='Old scoring archive';by('arena-intro').textContent='Read-only: documentation and CI scoring, not project quality.'}

const contract=ADDRESS.test(deployment.address)?deployment.address:''
const pendingKey='proofleague:pending:'+contract
const phase={open:'Open for entries',judging:'Reviews open',finalized:'Results are in',cancelled:'Cancelled'}
let state={directory:[],board:null,account:'',pending:readPending(),loading:false,saved:false,request:0}
function readPending(){
  try{const p=JSON.parse(sessionStorage.getItem(pendingKey));return HASH.test(p?.hash??'')?p:null}catch{return null}
}
function setPending(value){
  state.pending=value
  try{if(value)sessionStorage.setItem(pendingKey,JSON.stringify(value));else sessionStorage.removeItem(pendingKey)}catch{}
}

const txHref=hash=>HASH.test(hash??'')?EXPLORER+'/tx/'+hash:''
const repoURL=repo=>/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo)?'https://github.com/'+repo:''
function notice(msg,hash){
  by('status').textContent=msg
  by('status').hidden=!msg
  by('reload').hidden=!/reload|refresh|saved/i.test(msg)
  if(txHref(hash)){
    const a=document.createElement('a');a.href=txHref(hash);a.textContent='View receipt';a.target='_blank';a.rel='noopener';by('status').append(a)
  }
}
let currentWallet=null, cleanupWallet=()=>{}, walletAttempt=null, walletRequest=null
const walletDialog=by('wallet-dialog')
const walletRegistry=createWalletRegistry(window,()=>{if(walletDialog.open&&!walletAttempt)renderWalletOptions()})
const appLinks=walletAppLinks()
by('open-metamask').href=appLinks.metamask
by('open-trust').href=appLinks.trust
window.addEventListener('load',()=>walletRegistry.scan(),{once:true})
walletRegistry.scan()

function setWallet(account){
  state.account=account
  by('wallet').textContent=account?short(account):'Connect wallet'
  by('wallet').setAttribute('aria-label',account?'Manage wallet: '+account:'Connect wallet')
}
function bindWallet(wallet,account){
  cleanupWallet()
  currentWallet=wallet
  setWallet(account)
  if(!wallet){cleanupWallet=()=>{};render();return}
  const provider=wallet.provider
  const changed=accounts=>{
    if(currentWallet!==wallet)return
    const first=Array.isArray(accounts)?accounts[0]:null
    if(ADDRESS.test(first??'')){setWallet(first.toLowerCase());render()}
    else bindWallet(null,'')
  }
  const disconnected=()=>{if(currentWallet===wallet)bindWallet(null,'')}
  if(typeof provider.on==='function'){
    provider.on('accountsChanged',changed)
    provider.on('disconnect',disconnected)
  }
  cleanupWallet=()=>{
    if(typeof provider.removeListener==='function'){
      provider.removeListener('accountsChanged',changed)
      provider.removeListener('disconnect',disconnected)
    }
  }
  render()
}
function walletStatus(text){by('wallet-message').textContent=text}
function renderWalletOptions(){
  const list=by('wallet-list'),wallets=walletRegistry.entries()
  const nodes=wallets.map(wallet=>{
    const selected=wallet.provider===currentWallet?.provider&&!!state.account
    const label=document.createElement('span'),name=document.createElement('strong'),sub=document.createElement('small')
    name.textContent=wallet.name;sub.textContent=selected?'Connected · '+short(state.account):'Detected in this browser'
    label.append(name,sub)
    const glyph=document.createElement('span');glyph.className='wallet-glyph';glyph.textContent=wallet.name.slice(0,1).toUpperCase();glyph.setAttribute('aria-hidden','true')
    const end=document.createElement('span');end.className='wallet-arrow';end.textContent=selected?'✓':'→';end.setAttribute('aria-hidden','true')
    const row=document.createElement('button');row.type='button';row.className='wallet-row';row.append(glyph,label,end)
    row.disabled=walletAttempt;row.onclick=()=>selectWallet(wallet)
    return row
  })
  list.replaceChildren(...nodes)
  by('wallet-empty').hidden=wallets.length>0
  by('wallet-disconnect').hidden=!currentWallet
  by('wallet-disconnect').disabled=walletAttempt
}
function openWalletChooser(){
  if(walletDialog.open)return
  walletAttempt=null
  walletStatus('')
  by('wallet-link-fallback').hidden=true
  renderWalletOptions()
  walletDialog.showModal()
  walletRegistry.scan()
  setTimeout(()=>{if(walletDialog.open&&!walletAttempt)renderWalletOptions()},300)
}
async function selectWallet(wallet){
  if(walletAttempt||!walletDialog.open)return
  const attempt={}
  walletAttempt=attempt
  const generation=walletRequest
  const isCurrent=()=>walletDialog.open&&attempt===walletAttempt&&generation===walletRequest
  renderWalletOptions()
  walletStatus('Approve the connection in '+wallet.name+'.')
  try{
    const account=await connect(wallet.provider)
    if(!isCurrent())return
    bindWallet(wallet,account)
    walletRequest=null
    walletDialog.close()
    generation?.resolve({account,provider:wallet.provider})
    if(!generation)notice(wallet.name+' connected to ProofLeague.')
  }catch(e){
    if(isCurrent())walletStatus(Number(e?.code)===4001?'Connection was cancelled. Choose a wallet to try again.':Number(e?.code)===-32002?'There is already a request open in this wallet. Open the wallet and finish it first.':'Could not connect. Unlock your wallet and try again.')
  }finally{
    if(walletAttempt===attempt){walletAttempt=null;if(walletDialog.open)renderWalletOptions()}
  }
}
function chooseBrowserWallet(){
  if(currentWallet&&state.account)return Promise.resolve({account:state.account,provider:currentWallet.provider})
  return new Promise(resolve=>{walletRequest={resolve};openWalletChooser()})
}
let kitPromise=null,openingPrimary=false
function syncAppKit(session){
  if(!session){
    if(currentWallet?.appKit)bindWallet(null,'')
    return
  }
  if(currentWallet?.appKit&&currentWallet.provider===session.provider){
    if(state.account!==session.account){setWallet(session.account);render()}
    return
  }
  bindWallet({name:'Connected wallet',provider:session.provider,appKit:true},session.account)
}
function loadWalletKit(){
  if(!kitPromise)kitPromise=import('./wallet-appkit.js').then(({makeWalletKit})=>makeWalletKit(syncAppKit)).catch(error=>{kitPromise=null;throw error})
  return kitPromise
}
async function openPrimaryWallet(){
  if(openingPrimary||state.sending)return
  openingPrimary=true
  by('wallet').disabled=true
  if(!state.account)by('wallet').textContent='Loading wallets…'
  try{const kit=await loadWalletKit();await kit.open()}
  catch (error) {console.error('AppKit initialization or open failed:',error?.name,error?.message);openWalletChooser();walletStatus('The wallet directory could not load. Browser wallets are still available below.')}
  finally{openingPrimary=false;setWallet(state.account);by('wallet').disabled=!!state.sending}
}
async function chooseWallet(){
  if(currentWallet&&state.account)return {account:state.account,provider:currentWallet.provider}
  try{const kit=await loadWalletKit();return await kit.choose()}
  catch{return await chooseBrowserWallet()}
}
walletDialog.addEventListener('close',()=>{
  if(walletDialog.open)return
  const waiting=walletRequest
  walletAttempt=null
  walletRequest=null
  waiting?.resolve(null)
})
by('wallet-disconnect').onclick=()=>{
  bindWallet(null,'')
  walletStatus('Disconnected from ProofLeague. Your wallet is unchanged.')
  renderWalletOptions()
}
by('wallet-copy').onclick=async()=>{
  const value=shareWalletURL(location.hash)
  try{
    await navigator.clipboard.writeText(value)
    walletStatus('Link copied. Paste it in your wallet’s in-app browser.')
  }catch{
    const f=by('wallet-link-fallback');f.hidden=false;f.value=value;f.focus();f.select()
    walletStatus('Select and copy this link, then paste it in your wallet’s browser.')
  }
}
function list(){
  const element=by('boards'),current=state.board?.id
  element.replaceChildren()
  const all=state.directory.slice()
  if(state.board&&!all.some(b=>b.id===current)) all.unshift(state.board)
  for(const b of all){if(!idValue(b.id))continue;const o=document.createElement('option');o.value=b.id;o.textContent=b.title;element.append(o)}
  if(!element.options.length){
    const o=document.createElement('option');o.value='';o.textContent='No challenges yet';element.append(o)
  }
  if(current)element.value=String(current)
  by('challenge-picker').hidden=all.length<2
}
const button=(act,label,slot='')=>'<button class="btn btn-outline" type="button" data-action="'+act+'" data-slot="'+slot+'">'+label+'</button>'
function scoreMeter(points,max){
  const score=Number(points),cap=Number(max)
  const pct=Number.isFinite(score)&&Number.isFinite(cap)&&cap>0?Math.min(100,Math.max(0,score/cap*100)):0
  return '<i class="score-meter" style="--score-fill:'+pct.toFixed(2)+'%" aria-hidden="true"><i></i></i>'
}
function projectCard(b,e,pos,opened,can,reviewExpired,account){
  const repo=repoURL(e.repository), [owner,name]=String(e.repository??'Project').split('/')
  const source=sourceGitHub(e), gitTree=source?repo+'/tree/'+e.commit:''
  const demo=httpsDemo(e.demo), verdict=e.verdict, evidence=e.evidence
  const codeVerified=evidence?.status==='verified'
  const ratings=Array.isArray(e.reviews)?e.reviews:[]
  const refs=(gitTree?'<a href="'+escape(gitTree)+'" target="_blank" rel="noopener">Open repo version ↗</a>':'')+(demo?'<a href="'+escape(demo)+'" target="_blank" rel="noopener noreferrer">Try live demo ↗</a>':'')
  const key=String(b.id)+':'+String(e.id)
  const label=id=>categories.find(c=>c.id===id)?.title??id
  const status=verdict?.status==='scored'?escape(verdict.score)+'<small>/100</small>':verdict?'<small>Not ranked</small>':'<small>'+ratings.length+' / 2 reviews</small>'
  const average=verdict?.status==='scored'?'<p class="proof-caption">Average of two reviews'+(verdict.spread>=15?' · Reviewers differed by '+escape(verdict.spread)+' points':'')+'.</p><ul class="score-cards">'+verdict.checks.map(c=>'<li class="criteria"><b>'+escape(label(c.id))+'</b><span>'+escape(c.points)+' / '+escape(c.max)+'</span>'+scoreMeter(c.points,c.max)+'</li>').join('')+'</ul>':'<p class="proof-caption">'+(verdict?escape(verdict.reason):codeVerified?'Pinned source verified. Two reviews are needed before a score appears.':'Waiting for the pinned source to be checked.')+'</p>'
  const details=ratings.length===2||verdict?.status==='unranked'?ratings.map((r,j)=>{
    const lineURL=sourceGitHub(e,r.line)
    const reviewTx=b.id===deployment.demo?.id?txHref(deployment.tx['review/'+e.id+'/'+(j+1)]):''
    return '<details class="tech-proof" data-key="'+escape(key)+':r'+j+'"'+(opened.has(key+':r'+j)?' open':'')+'><summary>'+escape(b.id===deployment.demo?.id?'QA review ':'Review ')+(j+1)+' · '+escape(r.total)+'/100</summary><ul>'+r.criteria.map(c=>'<li><b>'+escape(label(c.id))+' · '+escape(c.points)+'/'+escape(c.max)+'</b><p>'+escape(c.reason)+'</p></li>').join('')+'</ul><div class="evidence">'+(lineURL?'<a href="'+escape(lineURL)+'" target="_blank" rel="noopener">Source reference, line '+escape(r.line)+' ↗</a>':'')+(reviewTx?'<a href="'+reviewTx+'" target="_blank" rel="noopener">Signed review receipt ↗</a>':'')+'</div><p class="proof-caption">'+escape(r.demo_status==='checked'?'Demo marked checked by reviewer':r.demo_status==='blocked'?'Reviewer could not check the demo':'No demo provided')+' · '+escape(short(r.reviewer))+'</p></details>'
  }).join(''):''
  const tx=e.id&&b.id===deployment.demo?.id?txHref(deployment.tx['verify/'+e.id]):''
  const technical='<details class="tech-proof" data-key="'+escape(key)+':proof"'+(opened.has(key+':proof')?' open':'')+'><summary>Verification details</summary><div class="evidence">'+(source?'<a href="'+escape(source)+'" target="_blank" rel="noopener">Pinned source file ↗</a>':'')+(tx?'<a href="'+tx+'" target="_blank" rel="noopener">StudioNet source receipt ↗</a>':'')+'</div><code>Commit: '+escape(e.commit)+(codeVerified?'<br>Source SHA-256: '+escape(evidence.sha256):'')+'</code></details>'
  const canJudge=can&&b.phase==='judging'&&!reviewExpired&&!verdict
  const actions=canJudge&&!evidence?button('verify','Verify source',e.id):canJudge&&codeVerified&&b.reviewers?.includes(account)&&!ratings.some(r=>r.reviewer===account)?button('review','Write review',e.id):canJudge&&codeVerified&&!account?button('review-wallet','Reviewer sign-in',e.id):''
  return '<article class="row project-review"><div class="rank'+(pos===1?' gold':'')+'">'+(pos?'#'+escape(pos):'—')+'</div><div><span class="project">'+escape(name||owner)+'</span><p><small>'+escape(owner)+(codeVerified?' · Source verified':'')+'</small></p></div><div class="score">'+status+'</div><div class="entry-proof project-links">'+refs+(actions||'')+'</div><details class="entry-proof" data-key="'+escape(key)+'"'+(opened.has(key)?' open':'')+'><summary>'+ (verdict?.status==='scored'?'Why this score?':'Review status')+'</summary>'+average+details+technical+'</details></article>'
}
function render(){
  list()
  const {board:b,account,pending,saved,loading}=state
  by('wallet').disabled=!!state.sending||openingPrimary
  by('create').hidden=archive
  by('create').disabled=archive||!contract||!!pending||loading||saved
  by('reload').disabled=loading
  const panel=by('board'),open=new Set([...panel.querySelectorAll('details[open]')].map(d=>d.dataset.key))
  panel.setAttribute('aria-busy',String(loading))
  if(!b){panel.innerHTML=loading?'':'<div class="empty"><strong>No challenge loaded</strong><p>Host a challenge to get started, or refresh if one should be here.</p></div>';return}
  const rows=Array.isArray(b.entries)?b.entries:[]
  const ranks=new Map((b.ranking??[]).map(x=>[x.entry,x.rank]))
  const sorted=rows.slice().sort((a,c)=>(ranks.get(a.id)??999)-(ranks.get(c.id)??999)||a.id-c.id)
  const isHost=account===b.host
  const already=rows.some(e=>e.wallet===account)
  const can=!archive&&!pending&&!loading&&!saved
  const closed=!!b.submission_deadline&&Date.now()/1000>=Number(b.submission_deadline)
  const reviewExpired=!!b.review_deadline&&Date.now()/1000>=Number(b.review_deadline)
  const controls=[button('share','Share link')]
  if(can&&b.phase==='open'&&!closed&&!isHost&&!b.reviewers?.includes(account)&&!already&&rows.length<8)controls.unshift(button('submit','Enter challenge'))
  if(can&&b.phase==='open'&&((isHost&&rows.length>=2)||closed))controls.unshift(button('lock',closed&&rows.length<2?'Close challenge':'Close entries'))
  if(can&&b.phase==='judging'&&(b.judged_count===b.entries_count||reviewExpired))controls.unshift(button('finalize','Publish results'))
  if(pending&&!loading)controls.unshift(button('resume','Check update'))
  const html=sorted.map(e=>{
    if(v3)return projectCard(b,e,ranks.get(e.id),open,can,reviewExpired,account)
    const verdict=e.verdict,url=pinned(e.source),repo=repoURL(e.repository)
    const [owner,name]=String(e.repository??'Unknown project').split('/')
    const display=name==='genlayer-js'?'GenLayer JS':(name||owner)
    const checks=Array.isArray(verdict?.checks)?verdict.checks:[]
    const checkLabel={readme:'Project write-up',test:'Test setup',ci:'Matching GitHub check'}
    const checkHTML=checks.length?'<ul class="score-cards">'+checks.map(c=>'<li class="criteria"><b>'+escape(checkLabel[c.id]??c.label)+'</b><span>'+escape(c.points)+' / '+escape(c.max)+' points</span></li>').join('')+'</ul>':'<p class="proof-caption">'+(verdict?'This entry could not be scored.':'We’ll show the score breakdown after review.')+'</p>'
    const h=b.id===deployment.demo?.id?txHref(deployment.tx['verify/'+e.id]):''
    const artifacts=Array.isArray(verdict?.artifacts)?verdict.artifacts:[]
    const files=artifacts.length?'<ul class="artifacts">'+artifacts.map(a=>{
      const target=artifactURL(a.url)
      return '<li>'+(target?'<a href="'+escape(target)+'" target="_blank" rel="noopener">'+escape(labels[a.id]??a.id)+' ↗</a>':'<b>'+escape(labels[a.id]??a.id)+'</b>')+' · '+escape(a.status)+(a.conclusion?' · '+escape(a.conclusion):'')+(a.sha256?'<code>SHA-256'+(a.digest_scope?' ('+escape(a.digest_scope)+')':'')+': '+escape(a.sha256)+'</code>':'')+'</li>'
    }).join('')+'</ul>':''
    const key=String(b.id)+':'+String(e.id)
    const links=(url?'<a target="_blank" rel="noopener" href="'+escape(url)+'">Original write-up ↗</a>':'')+(h?'<a target="_blank" rel="noopener" href="'+h+'">On-chain verdict ↗</a>':'')
    const technical='<details class="tech-proof" data-key="'+escape(key)+':tech"'+(open.has(key+':tech')?' open':'')+'><summary>Verification details</summary><code>Wallet: '+escape(e.wallet)+'<br>Commit: '+escape(e.commit)+'</code>'+(verdict?.reason?'<p>'+escape(verdict.reason)+'</p>':'')+(checks.length?'<ul>'+checks.map(c=>'<li><b>'+escape(c.label)+'</b>'+ (c.excerpt?'<code>'+escape(c.excerpt)+'</code>':'')+'</li>').join('')+'</ul>':'')+files+(verdict?.sha256?'<code>README SHA-256: '+escape(verdict.sha256)+'</code>':'')+'<div class="evidence">'+links+'</div></details>'
    const pos=ranks.get(e.id)
    return '<article class="row"><div class="rank'+(pos===1?' gold':'')+'" aria-label="'+(pos?'Rank '+escape(pos):'Unranked')+'">'+(pos?'#'+escape(pos):'—')+'</div><div>'+(repo?'<a class="project" target="_blank" rel="noopener" href="'+repo+'">'+escape(display)+'</a>':'<span class="project">'+escape(display)+'</span>')+(name?'<p><small>GitHub: '+escape(owner)+'</small></p>':'')+'</div><div class="score">'+(verdict?.status==='scored'?escape(verdict.score)+'<small>/100</small>':verdict?'<small>Unranked</small>':'<small>In review</small>')+'</div><details class="entry-proof" data-key="'+escape(key)+'"'+(open.has(key)?' open':'')+'><summary>Why this score?</summary>'+checkHTML+technical+'</details>'+(can&&b.phase==='judging'&&!reviewExpired&&!verdict?'<div class="entry-proof">'+button('verify','Check project',idValue(e.id)??'')+'</div>':'')+'</article>'
  }).join('')
  const finalLink=b.id===deployment.demo?.id?txHref(deployment.tx.rank):''
  const date=b.phase==='open'?utc(b.submission_deadline):b.phase==='judging'?utc(b.review_deadline):''
  const dateLine=date?'<p class="date-line">'+(b.phase==='open'?'Entries close ':'Review closes ')+escape(date)+'</p>':''
  const outcome=b.reason?'<p role="note">No winner was published. Fewer than two projects could be ranked.</p>':b.partial_review?'<p role="note">'+escape(b.timed_out_count)+' entries did not finish review before the deadline.</p>':''
  const isDemo=b.id===deployment.demo?.id
  const context=isDemo?'<p class="board-meta">✦ EXAMPLE CHALLENGE</p>':''
  const brief=isDemo?(v3?'Two sample projects reviewed for usefulness, working features, code quality and ease of use. The scores were submitted using QA wallets.': 'Two sample entries under the old documentation-and-CI checklist.'):b.brief
  const judgeInfo=v3?'<details class="reviewer-note"><summary>Two assigned reviewers · '+escape(b.verified_count??0)+' '+(b.verified_count===1?'source':'sources')+' verified</summary><div class="reviewer-addresses">'+(b.reviewers??[]).map((x,i)=>'<code>Reviewer '+(i+1)+': '+escape(x)+'</code>').join('')+'</div></details>':''
  const boardProof=finalLink?'<a href="'+finalLink+'" target="_blank" rel="noopener">View official result ↗</a>':''
  const count=Number(b.entries_count)
  panel.innerHTML='<div class="board"><div class="brief"><div>'+context+'<h3>'+escape(b.title)+'</h3><p>'+escape(brief)+'</p>'+outcome+dateLine+'</div><span class="flag '+(b.phase==='finalized'?'':'pending')+'">'+escape(phase[b.phase]??'Unknown')+'</span></div><div class="board-body">'+judgeInfo+'<div class="board-toolbar"><h4>'+(b.phase==='finalized'?'Leaderboard':'Projects')+'</h4><div class="brief-actions">'+controls.join('')+'</div></div>'+(html||'<div class="empty"><strong>No entries yet</strong><p>Projects will appear here as people enter.</p></div>')+'<div class="board-foot"><span>'+escape(count)+' '+(count===1?'entry':'entries')+' · '+escape(b.judged_count)+' scored or reviewed</span>'+boardProof+'</div></div></div>'
}
async function timed(task){
  let timer
  try{return await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('StudioNet did not respond. Try Refresh.')),8500)})])}
  finally{clearTimeout(timer)}
}
async function load(wanted,quiet=false,keepNotice=false){
  const token=++state.request
  state.loading=true;render()
  if(!quiet)notice('Loading challenges…')
  try{
    if(!contract)throw new Error('No StudioNet deployment is configured.')
    let directory=await timed(read(contract,'directory'))
    if(!Array.isArray(directory))throw new Error('Invalid challenge directory.')
    const id=idValue(wanted)??directory[0]?.id
    const board=id?await timed(read(contract,'challenge',BigInt(id))):null
    if(token!==state.request)return
    if(id&&!board)throw new Error('Challenge not found on StudioNet.')
    state.directory=directory;state.board=board;state.saved=false
    if(!keepNotice)notice(board?'':'No challenges yet. Host the first one.')
  }catch(error){
    if(token!==state.request)return
    if(deployment.demo && (!wanted||Number(wanted)===deployment.demo.id)){
      state.directory=[deployment.demo];state.board=deployment.demo;state.saved=true
      notice('Showing saved results. Refresh to reconnect before making changes.')
    }else{state.board=null;notice(error.message==='Challenge not found on StudioNet.'?'That challenge isn’t available right now. Try Refresh.':'Couldn’t load the challenges. Try Refresh.')}
  }finally{if(token===state.request){state.loading=false;render()}}
}
function setBoard(id){if(id)history.replaceState(null,'','#challenge='+id);return load(id)}
function openProjectForm(type,slot){
  const dialog=by('form-dialog'), b=state.board
  dialog.dataset.kind=type
  dialog.dataset.slot=slot??''
  dialog.dataset.board=b?.id??''
  const entry=b?.entries?.find(x=>x.id===slot)
  const fields=by('fields'),title=by('form-title'),hint=by('form-hint')
  const label=by('form-over')
  by('form-error').hidden=true
  if(type==='create'){
    label.textContent='HOST A CHALLENGE';title.textContent='Start a challenge'
    hint.textContent='Set a clear goal and choose two reviewers before the entries open.'
    fields.innerHTML='<label>Challenge name<input name="title" placeholder="e.g. Public Info Build Sprint" required minlength="6" maxlength="72"></label><label>What should people build?<small>Describe the problem, who it serves and what a working entry should do.</small><textarea name="brief" required minlength="20" maxlength="400"></textarea></label><label>First reviewer wallet<input name="reviewer_a" required maxlength="42" spellcheck="false" autocapitalize="none" placeholder="0x…"></label><label>Second reviewer wallet<input name="reviewer_b" required maxlength="42" spellcheck="false" autocapitalize="none" placeholder="0x…"></label><p class="form-help">Reviewers must use different wallets. Hosts and reviewers can’t enter. The goal and reviewers are fixed once published.</p>'
  }else if(type==='submit'){
    label.textContent='JOIN THE CHALLENGE';title.textContent='Enter your project'
    hint.textContent='Give reviewers a real source file and, if you have one, a public demo they can try.'
    fields.innerHTML='<label>GitHub source link<input name="source" inputmode="url" required maxlength="400" spellcheck="false" autocapitalize="none" placeholder="https://github.com/you/project/blob/…"></label><p class="form-help">On GitHub, open the file that best shows how the main feature works. Press <kbd>Y</kbd> on desktop or open it from a specific commit, then copy the link.</p><p id="source-preview" class="entry-preview" hidden></p><label>Public demo link <small>Optional. If a reviewer can’t check the demo, working product and usability have lower score caps.</small><input type="url" name="demo" maxlength="350" autocapitalize="none" spellcheck="false" placeholder="https://your-project.example"></label>'
    const input=fields.querySelector('[name=source]')
    input.oninput=()=>{
      const source=parseSourceLink(input.value.trim()),p=by('source-preview')
      p.hidden=!source
      if(source)p.textContent='✓ '+source.owner+'/'+source.repo+' · '+source.path
    }
  }else{
    if(!entry||entry.evidence?.status!=='verified'||!b.reviewers?.includes(state.account))return
    label.textContent='ASSIGNED REVIEWER';title.textContent='Review '+String(entry.repository).split('/').at(-1)
    hint.textContent='Read the pinned code and try the main flow. Score 0 if it isn’t shown, partial points if it partly works, and full points only for strong evidence. Reviews are recorded on StudioNet.'
    const repo=repoURL(entry.repository), source=sourceGitHub(entry),demo=httpsDemo(entry.demo)
    fields.innerHTML='<div class="project-links">'+(repo?'<a href="'+escape(repo+'/tree/'+entry.commit)+'" target="_blank" rel="noopener">Open repo version ↗</a>':'')+(source?'<a href="'+escape(source)+'" target="_blank" rel="noopener">Open source file ↗</a>':'')+(demo?'<a href="'+escape(demo)+'" target="_blank" rel="noopener noreferrer">Try demo ↗</a>':'')+'</div><label>Did you try the demo?<select name="demo_status" required>'+(demo?'<option value="">Choose an option</option><option value="checked">Yes, I checked the main flow</option><option value="blocked">No, I couldn’t verify the main flow</option>':'<option value="not_provided">No demo provided</option>')+'</select></label><label>Code reference line <small>Pick a line in the pinned file that supports your code-quality judgment.</small><input type="number" name="line" min="1" max="'+escape(entry.evidence.lines)+'" required></label>'+categories.map(c=>'<fieldset class="judge-score"><legend>'+c.title+'</legend><p class="form-help">'+c.help+'</p><label>Score <span id="max-'+c.id+'"></span><input name="score_'+c.id+'" type="number" min="0" max="'+c.max+'" step="1" required></label><label>Reason <textarea name="reason_'+c.id+'" minlength="20" maxlength="220" required placeholder="What did you observe? Give one concrete detail."></textarea></label></fieldset>').join('')
    const choice=fields.querySelector('[name=demo_status]')
    const limits=()=>{
      const limits=reviewBounds(choice.value)
      for(const c of categories){
        const node=fields.querySelector('[name=score_'+c.id+']')
        node.max=limits[c.id];by('max-'+c.id).textContent='out of '+limits[c.id]
      }
    }
    limits();choice.addEventListener('change',limits)
  }
  dialog.showModal();fields.querySelector('input,select')?.focus()
}
function openForm(type,slot){
  if(archive)return
  if(v3){openProjectForm(type,slot);return}
  const dialog=by('form-dialog');dialog.dataset.kind=type
  by('form-over').textContent=type==='create'?'HOST A CHALLENGE':'JOIN THE CHALLENGE'
  by('form-title').textContent=type==='create'?'Start a challenge':'Enter your project'
  by('form-hint').textContent=type==='create'?'Tell builders what to submit. All entries use the same scoring checklist.':'Share the exact version you want reviewed. Only submit a public project you have permission to share; entries can’t be edited.'
  by('fields').innerHTML=type==='create'
    ?'<label>Challenge name<input name="title" placeholder="e.g. Weekend Build Sprint" required minlength="6" maxlength="72" autocomplete="off"></label><label>What should people submit?<small>Tell them the goal and what a good entry looks like. The brief is final once you publish it.</small><textarea name="brief" required minlength="20" maxlength="400" placeholder="e.g. Share a working project that helps a local community."></textarea></label>'
    :'<label>GitHub link to your project version<input name="project" inputmode="url" placeholder="https://github.com/you/project/commit/…" maxlength="350" spellcheck="false" autocapitalize="none" autocomplete="off"></label><p class="form-help">On GitHub, open the project’s commit history. Choose one version and copy that page’s link.</p><p class="entry-preview" id="entry-preview" hidden></p><details class="form-extra"><summary>Enter project details manually</summary><label>GitHub owner<input name="owner" maxlength="39" autocapitalize="none" autocomplete="off"></label><label>Project name<input name="repo" maxlength="100" autocapitalize="none" autocomplete="off"></label><label>Full commit ID<input name="commit" maxlength="40" spellcheck="false" autocapitalize="none" autocomplete="off"></label></details>'
  if(v2&&type==='submit')by('fields').insertAdjacentHTML('beforeend','<details class="form-extra"><summary>Add a GitHub check · optional</summary><label>GitHub Actions run link<small>Add a successful check for this same version if you have one.</small><input name="run" inputmode="url" maxlength="350" placeholder="https://github.com/you/project/actions/runs/…" autocomplete="off" spellcheck="false"></label></details>')
  by('form-error').hidden=true
  const project=by('fields').querySelector('[name=project]')
  if(project)project.addEventListener('input',()=>{
    by('form-error').hidden=true
    const item=parseProjectLink(project.value.trim()), target=by('entry-preview')
    target.hidden=!item
    if(item)target.textContent='✓ Project found in link: '+item.owner+'/'+item.repo+' · version '+item.commit.slice(0,8)
  })
  dialog.showModal();by('fields').querySelector('input')?.focus()
}
async function track(){
  const p=state.pending
  if(!p)return
  state.loading=true;render()
  try{
    const result=await observe(p.hash,s=>notice(s==='ACCEPTED'?'Update received. Waiting for confirmation.':'Waiting for your update to confirm…',p.hash))
    setPending(null)
    if(!result.success){notice('StudioNet did not finalize this action successfully ('+result.execution+'). Inspect the receipt before retrying.',p.hash);return}
    await load(p.selected,true,true)
    if(state.board&&!state.saved)notice('Your update is confirmed.',p.hash)
  }catch(e){notice(e.message,p.hash)}
  finally{state.loading=false;render()}
}
async function send(method,args,selected){
  if(archive||state.loading||state.pending||state.saved||!contract)return
  state.sending=true;state.loading=true;render()
  try{
    const wallet=await chooseWallet()
    if(!wallet){notice('No wallet selected. No transaction was submitted.');return}
    const {account,provider}=wallet
    notice('Approve this update in your wallet.')
    const hash=await write(contract,account,method,args,()=>notice('Review the test GEN fee in your wallet.'),provider)
    setPending({hash,selected})
    await track()
  }catch(e){notice(Number(e?.code)===4001?'Wallet request cancelled. No transaction was submitted.':e?.shortMessage||e.message||'The request could not be completed.')}
  finally{state.sending=false;state.loading=false;render()}
}
by('wallet').onclick=openPrimaryWallet
by('reload').onclick=()=>state.pending?track():load(state.board?.id)
by('boards').onchange=e=>setBoard(idValue(e.target.value))
by('create').onclick=()=>openForm('create')
by('cancel').onclick=()=>by('form-dialog').close()
by('entry-form').onsubmit=e=>{
  e.preventDefault()
  if(!e.currentTarget.reportValidity())return
  const d=new FormData(e.currentTarget),val=k=>String(d.get(k)||'').trim(),type=by('form-dialog').dataset.kind
  try{
    if(v3&&type==='review'){
      const id=idValue(by('form-dialog').dataset.board),slot=idValue(by('form-dialog').dataset.slot)
      const b=state.board, entry=b?.entries?.find(x=>x.id===slot)
      if(!id||b?.id!==id||!entry||entry.evidence?.status!=='verified'||!b.reviewers?.includes(state.account))throw new Error('Open the project again using an assigned reviewer wallet.')
      const scorecard=parseScorecard(val,entry)
      by('form-dialog').close();send('review',[BigInt(id),BigInt(slot),JSON.stringify(scorecard)],id);return
    }
    if(type==='create'){
      if(val('title').length<6||val('brief').length<20)throw new Error('Give the challenge a name and add a little more detail about what to submit.')
      const args=[val('title'),val('brief')]
      if(v3){
        const a=val('reviewer_a').toLowerCase(),b=val('reviewer_b').toLowerCase()
        if([a,b].some(x=>!ADDRESS.test(x)||/^0x0{40}$/.test(x))||a===b||[a,b].includes(state.account))throw new Error('Enter two different reviewer wallet addresses. Neither can be the host.')
        args.push(a,b)
      }
      by('form-dialog').close();send('create_challenge',args,null)
      return
    }
    if(!idValue(state.board?.id))throw new Error('Select a challenge, then try again.')
    const id=state.board.id
    if(v3){
      if(id!==idValue(by('form-dialog').dataset.board))throw new Error('Open the entry form again for the selected challenge.')
      const item=parseSourceLink(val('source')),demo=httpsDemo(val('demo'))
      if(!item)throw new Error('Paste a GitHub link to a readable source file at an exact commit. A project homepage or branch link isn’t enough.')
      if(val('demo')&&!demo)throw new Error('Use a public HTTPS demo link, or leave the field blank.')
      by('form-dialog').close()
      send('submit',[BigInt(id),item.owner,item.repo,item.commit,item.path,demo],id);return
    }
    const entry=parseEntry(val)
    const args=[BigInt(id),entry.owner,entry.repo,entry.commit]
    by('form-dialog').close()
    if(v2&&entry.run)send('submit_with_ci',[...args,BigInt(entry.run)],id)
    else send('submit',args,id)
  }catch(error){by('form-error').textContent=error.message;by('form-error').hidden=false}
}
by('board').onclick=e=>{
  const action=e.target.closest('button[data-action]')
  if(!action||!idValue(state.board?.id))return
  const id=state.board.id
  const args=[BigInt(id)]
  switch(action.dataset.action){
    case 'share':{
      const u=new URL(location.href);u.hash='challenge='+id;
      if(navigator.clipboard?.writeText) navigator.clipboard.writeText(u.href).then(()=>notice('Challenge link copied.')).catch(()=>notice(u.href));
      else notice(u.href);
      break
    }
    case 'review-wallet':openPrimaryWallet();break
    case 'review':if(idValue(action.dataset.slot))openForm('review',idValue(action.dataset.slot));break
    case 'resume':if(!state.loading)track();break
    case 'submit':openForm('submit');break
    case 'lock':if(confirm('Lock this challenge? Submissions cannot be reopened.'))send('lock',args,id);break
    case 'verify':if(idValue(action.dataset.slot))send('verify',[...args,BigInt(action.dataset.slot)],id);break
    case 'finalize':send('finalize',args,id);break
  }
}
if(contract){const a=by('contract-link');a.href=EXPLORER+'/address/'+contract;a.hidden=false;a.target='_blank';a.rel='noopener'}
window.addEventListener('hashchange',()=>{const id=idValue(new URLSearchParams(location.hash.slice(1)).get('challenge'));if(id&&id!==state.board?.id&&!state.pending)load(id)})
const deepLink=idValue(new URLSearchParams(location.hash.slice(1)).get('challenge'))
const requested=deepLink??deployment.demo?.id
load(requested).then(()=>{if(deepLink)by('arena').scrollIntoView();if(state.pending)track()})
