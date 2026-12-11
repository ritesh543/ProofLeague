import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient, isSuccessful } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'
import { TransactionHashVariant } from 'genlayer-js/types'
import { getAddress, isAddress } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
const name = 'ProofLeague V3'
const sourceFile = 'proof_league_v3.py'

const endpoint = 'https://studio.genlayer.com/api'
const explorer = 'https://explorer-studio.genlayer.com'
const output = resolve(process.argv[2] || 'local-deployment')
mkdirSync(output, { recursive: true, mode: 0o700 })
const keyPath = resolve(output, 'wallet.private.json')
if (!existsSync(keyPath)) writeFileSync(keyPath, JSON.stringify({ key: generatePrivateKey() }), { mode: 0o600, flag: 'wx' })
const account = privateKeyToAccount(JSON.parse(readFileSync(keyPath)).key)
const client = createClient({ chain: studionet, account, endpoint })
const source = readFileSync(new URL('../contracts/' + sourceFile, import.meta.url))
const sha = value => createHash('sha256').update(value).digest('hex')
const proofPath = resolve(output, 'studionet.json')
const report = existsSync(proofPath) ? JSON.parse(readFileSync(proofPath)) : {
  project: name, network: 'Studionet', chain_id: 61999, rpc: endpoint,
  deployment_method: 'GenLayer Studio hosted RPC (GenLayerJS)',
  author: account.address.toLowerCase(), source_sha256: sha(source),
  transactions: {}, receipts: [],
}
assert.equal(report.author, account.address.toLowerCase())
assert.equal(report.source_sha256, sha(source), 'Use a fresh output directory after changing the contract.')
const save = () => {
  const temporary = proofPath + '.tmp'
  writeFileSync(temporary, JSON.stringify(report, null, 2) + '\n')
  renameSync(temporary, proofPath)
}

let requestId = 0
async function rpc(method, params = []) {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++requestId, method, params }),
    signal: AbortSignal.timeout(25000),
  })
  if (!response.ok) throw new Error(`RPC returned HTTP ${response.status}`)
  const data = await response.json()
  if (data.error) throw new Error(data.error.message)
  return data.result
}

assert.equal(Number(BigInt(await rpc('eth_chainId'))), 61999)
if (BigInt(await rpc('eth_getBalance', [account.address, 'latest'])) < 2n * 10n ** 18n) {
  await rpc('sim_fundAccount', [account.address, '0x' + (20n * 10n ** 18n).toString(16)])
}
const policy = await client.getCurrentFeePolicy()
const budget = {
  leaderTimeunitsAllocation: 180n, validatorTimeunitsAllocation: 360n,
  executionBudgetPerRound: policy.executionBudgetFloor * 10n,
  totalMessageFees: 0n, rotations: [1n],
}
const fees = ({ distribution, feeValue }) => ({ distribution, feeValue })

async function transact(label, submit, acceptedOK=false) {
  let tx = report.transactions[label]
  if (!tx) {
    const hash = await submit()
    tx = report.transactions[label] = { hash, status: 'SUBMITTED', explorer_url: `${explorer}/tx/${hash}` }
    save()
    console.log(label, tx.status, hash)
  }
  if (tx.status === 'FINALIZED') {
    assert.equal(tx.execution, 'FINISHED_WITH_RETURN', label + ' failed')
    return tx
  }
  const deadline = Date.now() + 12 * 60_000
  while (Date.now() < deadline) {
    let receipt
    try {
      receipt = await client.getTransaction({ hash: tx.hash })
    } catch (error) {
      console.log(label, 'waiting for RPC', error.shortMessage || error.message)
      await new Promise(resolve => setTimeout(resolve, 12000))
      continue
    }
    const status = receipt.statusName || receipt.status
    if (status !== tx.status || status === 'FINALIZED') {
      tx.status = status
      tx.execution = receipt.txExecutionResultName
      tx.contract_address = receipt.to_address || receipt.recipient
      save()
      console.log(label, status, tx.execution || '')
    }
    if (acceptedOK && status === 'ACCEPTED' && isSuccessful(receipt)) return tx
    if (status === 'FINALIZED') {
      assert.ok(isSuccessful(receipt), `${label} failed (${tx.execution})`)
      return tx
    }
    assert.ok(!['CANCELED', 'UNDETERMINED'].includes(status), `${label} ended with ${status}`)
    await new Promise(resolve => setTimeout(resolve, 12000))
  }
  throw new Error(`Still waiting for ${label}. Re-run with the same directory to resume.`)
}

const deployment = await transact('deployment', async () => {
  const estimate = await client.estimateTransactionFees(budget)
  console.log('Deployment fee deposit (wei)', estimate.feeValue.toString())
  return client.deployContract({ code: new Uint8Array(source), args: [], leaderOnly: false, fees: fees(estimate) })
})
const address = getAddress(deployment.contract_address)
assert.ok(isAddress(address))
let deployedCode = await client.getContractCode(address)
if (typeof deployedCode === 'string') {
  if (deployedCode.startsWith('0x')) deployedCode = Buffer.from(deployedCode.slice(2), 'hex')
  else if (deployedCode.startsWith('#')) deployedCode = Buffer.from(deployedCode)
  else deployedCode = Buffer.from(deployedCode, 'base64')
}
assert.equal(sha(deployedCode), sha(source), 'Deployed code differs from this checkout.')
Object.assign(report, { contract_address: address, onchain_source_sha256: sha(deployedCode),
  studio_url: `https://studio.genlayer.com/contracts?import-contract=${address}`,
  explorer_url: `${explorer}/address/${address}` })
save()
if (process.argv.includes('--deploy-only')) process.exit(0)

async function retryRead(fn) {
  for(let i=0;;i++){
    try{return await fn()}catch(e){
      if(i>=4||!String(e.details||e.message).match(/rate limit|429/i))throw e;
      console.log('StudioNet rate limit; backing off 50 seconds');
      await new Promise(r=>setTimeout(r,50000));
    }
  }
}
const read = async (functionName, ...args) => retryRead(()=>client.readContract({
  address, functionName, args, transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
}))
const write = (label, functionName, args, signer = client) => transact(label, async () => {
  const estimate = await retryRead(()=>signer.estimateTransactionFeesForWrite({
    address, functionName, args, value: 0n, leaderOnly: false, ...budget,
  }))
  console.log(label, 'fee deposit (wei)', estimate.feeValue.toString())
  return signer.writeContract({ address, functionName, args, value: 0n, leaderOnly: false, fees: fees(estimate) })
}, true)



const entrants=[
  {key:'ClearVisit',owner:'TheFarLax',repo:'ClearVisit',commit:'ffe2481e5a6575805d957da650788e391c1dce5c',path:'src/app.js',demo:'https://thefarlax.github.io/ClearVisit/?verify=ffe2481'},
  {key:'CardRoute',owner:'ritesh543',repo:'CardRoute',commit:'95cd5d901987363c85b28126f24972fbff5412fa',path:'src/app.js',demo:'https://ritesh543.github.io/CardRoute/?verify=95cd5d9'}
]
const reviewLabels=['QA-Reviewer-A','QA-Reviewer-B']
async function signerFor(label){
  const path=resolve(output,label+'.private.json')
  if(!existsSync(path))writeFileSync(path,JSON.stringify({key:generatePrivateKey()}),{mode:0o600,flag:'wx'})
  const account=privateKeyToAccount(JSON.parse(readFileSync(path)).key)
  if(BigInt(await rpc('eth_getBalance',[account.address,'latest']))<2n*10n**18n){
    await rpc('sim_fundAccount',[account.address,'0x'+(10n*10n**18n).toString(16)])
  }
  return {id:account.address.toLowerCase(),client:createClient({chain:studionet,account,endpoint})}
}
const judges=await Promise.all(reviewLabels.map(signerFor))
const submitters=await Promise.all(entrants.map(e=>signerFor(e.key)))
if(!report.transactions.create)assert.equal(JSON.parse(await read('directory')).length,0)
await write('create','create_challenge',['Public Info Build Sprint','Build a tool that makes public information easier to act on. Show a real user decision, official sources, and a working next step. This seeded example uses QA wallets, not outside entrants.',judges[0].id,judges[1].id])
for(let i=0;i<entrants.length;i++){
  const e=entrants[i]
  await write('submit/'+e.key,'submit',[1n,e.owner,e.repo,e.commit,e.path,e.demo],submitters[i].client)
}
await write('lock','lock',[1n])
for(let i=0;i<entrants.length;i++){
  await write('verify/'+(i+1),'verify',[1n,BigInt(i+1)])
}
const reviewFixture=process.argv[3]
if(!reviewFixture || reviewFixture.startsWith('--'))process.exit(0)
const reviews=JSON.parse(readFileSync(resolve(reviewFixture),'utf8'))
for(let i=0;i<entrants.length;i++){
  const e=entrants[i]
  assert.equal(reviews[e.key].length,2)
  for(let j=0;j<judges.length;j++){
    await write('review/'+(i+1)+'/'+(j+1),'review',[1n,BigInt(i+1),JSON.stringify(reviews[e.key][j])],judges[j].client)
  }
}
await write('rank','finalize',[1n])
await Promise.all(Object.keys(report.transactions).map(label=>transact(label,()=>{throw new Error('Unrecorded transaction: '+label)})))
const b=JSON.parse(await read('challenge',1n))
assert.equal(b.phase,'finalized')
assert.equal(b.judged_count,2)
assert.equal(b.verified_count,2)
assert.equal(b.ranking.length,2)
assert.ok(b.entries.every(e=>new Set(e.reviews.map(r=>r.reviewer)).size===2&&e.evidence.status==='verified'))
report.board=b
save()
console.log(JSON.stringify({address,ranking:b.ranking}))
