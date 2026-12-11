export const categories=[
  {id:'usefulness',title:'Usefulness',max:30,help:'Does this solve the challenge’s real problem, for a specific person?'},
  {id:'working',title:'Working product',max:30,help:'Can you complete the main task in the demo, rather than just see screens?'},
  {id:'code',title:'Code quality',max:25,help:'Is the implementation readable and robust? Look at the relevant source and tests.'},
  {id:'usability',title:'Usability',max:15,help:'Can someone new finish the main task without help?'}
]
const owner=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/
const repo=/^[A-Za-z0-9_.-]{1,100}$/
const commit=/^[0-9a-f]{40}$/i
const extensions=new Set('py js ts jsx tsx mjs cjs go rs java kt swift sol cs rb php vue svelte html css cpp c h zig ex scala dart sh lua'.split(' '))
const linkPattern=/^https:\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:[/?#][!-~]*)?$/
export function httpsDemo(raw){
  if(!raw)return ''
  if(raw.length>350||!linkPattern.test(raw)||/[@\\<>"]/.test(raw))return ''
  try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}
}
export function parseSourceLink(raw){
  let u
  try{u=new URL(raw)}catch{return null}
  if(u.origin!=='https://github.com'||u.username||u.password)return null
  const [_,who,project,kind,sha,...parts]=u.pathname.split('/')
  const path=parts.join('/'), ext=path.toLowerCase().split('.').at(-1)
  if(!who||!project||kind!=='blob'||!commit.test(sha??'')||!owner.test(who)||!repo.test(project)||['.','..'].includes(project))return null
  if(path.length<3||path.length>180||!parts.every(x=>/^[a-z\d_.-]+$/i.test(x)&&!['.','..'].includes(x))||!extensions.has(ext)||/\.(?:min|bundle)\.js$/i.test(path))return null
  return {owner:who,repo:project,commit:sha.toLowerCase(),path}
}
export function sourceGitHub(entry,line){
  const raw='https://github.com/'+entry.repository+'/blob/'+entry.commit+'/'+entry.path
  if(!parseSourceLink(raw))return ''
  return line&&Number.isSafeInteger(line)&&line>0?raw+'#L'+line:raw
}
export function reviewBounds(mode){
  return Object.fromEntries(categories.map(c=>[c.id,mode==='checked'?c.max:c.id==='working'?12:c.id==='usability'?8:c.max]))
}
export function parseScorecard(val,entry){
  const mode=val('demo_status')
  if(entry.demo?!['checked','blocked'].includes(mode):mode!=='not_provided')throw new Error('Say what happened when you tried the demo.')
  const line=Number(val('line'))
  if(!Number.isSafeInteger(line)||line<1||line>entry.evidence.lines)throw new Error('Enter a line number from the verified source file.')
  const bounds=reviewBounds(mode)
  const criteria={}
  for(const c of categories){
    const v=val('score_'+c.id), points=Number(v),reason=val('reason_'+c.id)
    if(!v||!Number.isSafeInteger(points)||points<0||points>bounds[c.id])throw new Error(c.title+' needs a score from 0 to '+bounds[c.id]+'.')
    if(reason.length<20||reason.length>220)throw new Error('Use 20–220 characters to explain the '+c.title.toLowerCase()+' score.')
    criteria[c.id]={points,reason}
  }
  return {demo_status:mode,line,criteria}
}
