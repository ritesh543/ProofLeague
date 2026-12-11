import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
const report=JSON.parse(readFileSync(resolve(process.argv[2]??'verification/studionet.json')))
const sha=data=>createHash('sha256').update(data).digest('hex')
const source=sha(readFileSync(new URL('../contracts/proof_league.py',import.meta.url)))
assert.equal(source,report.source_sha256)
assert.equal(source,report.onchain_source_sha256,'Contract bytecode source must match the release')
for(const label of ['deployment','create','submit/GenLayerJS','submit/ClearVisit','lock','verify/1','verify/2','rank']){
  const t=report.transactions[label]
  assert.equal(t?.status,'FINALIZED',label)
  assert.equal(t?.execution,'FINISHED_WITH_RETURN',label)
  assert.match(t.hash,/^0x[0-9a-f]{64}$/i)
}
assert.match(report.contract_address,/^0x[0-9a-f]{40}$/i)
const b=report.board
assert.equal(b.rubric,'pinned-evidence-v2')
assert.equal(b.phase,'finalized')
assert.equal(b.entries.length,2)
assert.equal(b.judged_count,2)
assert.ok(b.entries.every(row=>row.wallet!==b.host))
assert.notEqual(b.entries[0].wallet,b.entries[1].wallet)
assert.equal(b.ranking.length,2)
const positive=b.entries[0], reference=b.entries[1]
assert.equal(positive.ci_run_id,'47138296138')
assert.equal(positive.verdict.checks.find(c=>c.id==='ci').points,50)
assert.equal(reference.verdict.checks.find(c=>c.id==='ci').points,0)
for(const e of b.entries){
  const {checks,score,sha256,artifacts}=e.verdict
  assert.equal(checks.reduce((acc,c)=>acc+c.points,0),score)
  assert.equal(artifacts.find(a=>a.id==='readme').sha256,sha256)
  assert.equal(b.ranking.find(r=>r.entry===e.id)?.score,score)
}
console.log('ProofLeague V2: matched deployed source, 8 finalized transactions, and contrasting CI evidence.')
