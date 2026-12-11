import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const path=resolve(process.argv[2]??'verification/studionet.json')
const report=JSON.parse(readFileSync(path,'utf8'))
assert.equal(report.board.phase,'finalized')
assert.match(report.contract_address,/^0x[0-9a-f]{40}$/i)
assert.ok(Object.values(report.transactions).every(t=>t.status==='FINALIZED' && t.execution==='FINISHED_WITH_RETURN'))
const tx=Object.fromEntries(Object.entries(report.transactions).map(([label,t])=>[label,t.hash]))
writeFileSync('verification/studionet.json',JSON.stringify(report,null,2)+'\n')
writeFileSync('src/deployment.js','export const deployment = '+JSON.stringify({version:report.board.rubric==='pinned-evidence-v2'?2:1,address:report.contract_address,demo:report.board,tx})+'\n')
const portal=readFileSync('PORTAL.md','utf8')
  .replace(/https:\/\/explorer-studio\.genlayer\.com\/address\/0x[0-9a-fA-F]{40}/,report.explorer_url)
  .replace('use the final transaction hash in `verification/studionet.json` and attach the public source repository.',`[Final ranking](https://explorer-studio.genlayer.com/tx/${tx.rank}) and [first verdict](https://explorer-studio.genlayer.com/tx/${tx['verify/1']}). Attach the public source repository once published.`)
writeFileSync('PORTAL.md',portal)
