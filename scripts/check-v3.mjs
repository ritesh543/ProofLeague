import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

const digest=b=>createHash('sha256').update(b).digest('hex')
const proof=JSON.parse(readFileSync(process.argv[2]??'verification/studionet-v3.json','utf8'))
const source=digest(readFileSync(new URL('../contracts/proof_league_v3.py',import.meta.url)))
assert.equal(proof.source_sha256,source)
assert.equal(proof.onchain_source_sha256,source)
assert.equal(Object.keys(proof.transactions).length,12)
assert.ok(Object.values(proof.transactions).every(t=>t.status==='FINALIZED'&&t.execution==='FINISHED_WITH_RETURN'))
const b=proof.board
assert.equal(b.rubric,'project-review-v3')
assert.equal(b.phase,'finalized')
assert.equal(b.verified_count,2)
assert.equal(b.judged_count,2)
assert.equal(new Set(b.reviewers).size,2)
for(const entry of b.entries){
  assert.ok(!b.reviewers.includes(entry.wallet))
  assert.deepEqual(new Set(entry.reviews.map(r=>r.reviewer)),new Set(b.reviewers))
  for(const review of entry.reviews){
    assert.ok(review.line>=1&&review.line<=entry.evidence.lines)
    assert.equal(review.total,review.criteria.reduce((sum,c)=>sum+c.points,0))
    assert.deepEqual(review.criteria.map(c=>c.max),[30,30,25,15])
  }
  const avg=entry.reviews.reduce((sum,r)=>sum+r.total,0)/2
  assert.equal(entry.verdict.score,avg)
  assert.equal(b.ranking.find(r=>r.entry===entry.id).score,avg)
  if(process.argv.includes('--live-source')){
    assert.match(entry.source,/^https:\/\/raw\.githubusercontent\.com\//)
    const data=await fetch(entry.source,{signal:AbortSignal.timeout(15000)});assert.ok(data.ok)
    assert.equal(digest(Buffer.from(await data.arrayBuffer())),entry.evidence.sha256)
  }
}
assert.deepEqual(b.ranking.map(r=>r.score),[89,87])
console.log('V3: deployed source, role separation, 12 final transactions, 4 reasoned reviews, exact averages and ranking confirmed.')
