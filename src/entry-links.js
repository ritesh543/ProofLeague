const OWNER=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/
const REPO=/^[A-Za-z0-9_.-]{1,100}$/
const COMMIT=/^[a-f0-9]{40}$/i
const RUN=/^[1-9][0-9]{0,19}$/
const validRepo=repo=>REPO.test(repo)&&repo!=='.'&&repo!=='..'
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
function linkParts(raw){
  try{
    const u=new URL(raw)
    if(u.origin!=='https://github.com'||u.username||u.password)return []
    return u.pathname.replace(/\/$/,'').split('/').slice(1)
  }catch{return []}
}
export function parseProjectLink(raw){
  const p=linkParts(raw)
  if(p.length===4&&p[2]==='commit'&&OWNER.test(p[0])&&validRepo(p[1])&&COMMIT.test(p[3]))return {owner:p[0],repo:p[1],commit:p[3].toLowerCase()}
  return null
}
export function parseEntry(get){
  const project=get('project')
  let parts
  if(project){
    parts=parseProjectLink(project)
    if(!parts)throw new Error('Paste a GitHub link to a specific commit. Open the project’s commit history, select the version you want to enter, then copy that page’s URL.')
  }else{
    const [owner,repo,commit]=[get('owner'),get('repo'),get('commit')]
    if(!owner&&!repo&&!commit)throw new Error('Add a link to the exact GitHub version you want to enter.')
    if(!OWNER.test(owner)||!validRepo(repo)||!COMMIT.test(commit))throw new Error('Enter the GitHub owner, project name, and full 40-character commit ID.')
    parts={owner,repo,commit:commit.toLowerCase()}
  }
  const run=get('run')
  if(!run)return {...parts,run:''}
  if(RUN.test(run))return {...parts,run}
  const p=linkParts(run)
  if(p.length!==5||p[2]!=='actions'||p[3]!=='runs'||!RUN.test(p[4]))throw new Error('Paste a full GitHub Actions run link, or leave that field blank.')
  if(!same(p[0],parts.owner)||!same(p[1],parts.repo))throw new Error('The GitHub Actions run must belong to the same project.')
  return {...parts,run:p[4]}
}
