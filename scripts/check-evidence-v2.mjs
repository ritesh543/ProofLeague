import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const report=JSON.parse(readFileSync(process.argv[2] || 'verification/studionet.json','utf8'))
assert.equal(report.board.phase, 'finalized')
assert.equal(report.board.rubric, 'pinned-evidence-v2')
assert.ok(Object.values(report.transactions).every(t=>t.status==='FINALIZED' && t.execution==='FINISHED_WITH_RETURN'))
const digest=value=>createHash('sha256').update(value).digest('hex')
for(const entry of report.board.entries) {
  assert.match(entry.commit,/^[0-9a-f]{40}$/)
  const repo=entry.repository.toLowerCase()
  assert.match(repo,/^[a-z0-9][a-z0-9-]*\/[a-z0-9_.-]+$/)
  for(const a of entry.verdict.artifacts) {
    if (!a.sha256) continue
    const rawBase='https://raw.githubusercontent.com/'+repo+'/'+entry.commit+'/'
    const exactURL=a.id==='readme'?rawBase+'README.md':a.id==='test'?rawBase+'package.json':null
    if(exactURL) {
      assert.equal(a.url,exactURL)
      const response=await fetch(exactURL,{signal:AbortSignal.timeout(15000),redirect:'error'})
      assert.ok(response.ok,exactURL+' HTTP '+response.status)
      const payload=new Uint8Array(await response.arrayBuffer())
      assert.equal(payload.length,a.bytes)
      assert.equal(digest(payload),a.sha256)
    } else {
      assert.equal(a.id,'ci')
      assert.match(entry.ci_run_id,/^[1-9][0-9]{0,19}$/)
      assert.equal(a.url,'https://github.com/'+repo+'/actions/runs/'+entry.ci_run_id)
      const api='https://api.github.com/repos/'+repo+'/actions/runs/'+entry.ci_run_id
      const response=await fetch(api,{signal:AbortSignal.timeout(15000),redirect:'error',headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}})
      assert.ok(response.ok,api+' HTTP '+response.status)
      const result=await response.json()
      assert.equal(String(result.id),entry.ci_run_id)
      assert.equal(result.repository?.full_name?.toLowerCase(),repo)
      assert.equal(result.head_repository?.full_name?.toLowerCase(),repo)
      assert.equal(result.head_sha,entry.commit)
      assert.equal(result.event,'push')
      assert.equal(result.status,'completed')
      const canonical=JSON.stringify({
        conclusion:(typeof result.conclusion==='string'&&result.conclusion.length<=24)? result.conclusion:'',
        event:result.event,head_sha:result.head_sha,id:String(result.id),repository:repo,
        run_attempt:result.run_attempt,status:result.status,
      })
      assert.equal(Buffer.byteLength(canonical),a.bytes)
      assert.equal(digest(canonical),a.sha256,'Current GitHub run fields differ from the fields recorded then (for example after a rerun)')
    }
    console.log(entry.repository,a.id,a.sha256)
  }
}
