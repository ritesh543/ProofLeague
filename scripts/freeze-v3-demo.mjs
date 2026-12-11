import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
const path=process.argv[2]??'verification/studionet-v3.json'
const report=JSON.parse(readFileSync(path,'utf8'))
assert.equal(report.board.rubric,'project-review-v3')
assert.equal(report.board.phase,'finalized')
assert.ok(Object.values(report.transactions).every(t=>t.status==='FINALIZED'&&t.execution==='FINISHED_WITH_RETURN'))
const tx=Object.fromEntries(Object.entries(report.transactions).map(([label,t])=>[label,t.hash]))
writeFileSync('src/deployment.js','export const deployment = '+JSON.stringify({version:3,address:report.contract_address,demo:report.board,tx})+'\n')
