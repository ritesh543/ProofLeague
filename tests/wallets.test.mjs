import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWalletRegistry,walletAppLinks,shareWalletURL,APP_URL} from '../src/wallets.js'
const announce=(target,name,provider)=>target.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{provider,info:{name}}}))

test('discovers independent wallets, deduplicates provider identity, never requests accounts',()=>{
  const target=new EventTarget()
  let checks=0,changes=0
  const a={request(){checks++}}, b={request(){checks++}}
  target.ethereum={providers:[a,b,a]}
  target.addEventListener('eip6963:requestProvider',()=>{
    announce(target,'MetaMask',a);announce(target,'Rabby',b);announce(target,'Duplicate',a)
    announce(target,'Not a Provider',{})
  })
  const registry=createWalletRegistry(target,()=>changes++)
  registry.scan()
  assert.deepEqual(registry.entries().map(e=>e.name),['MetaMask','Rabby'])
  assert.equal(registry.entries()[1].provider,b)
  assert.equal(changes,2);assert.equal(checks,0)
  registry.dispose()
  announce(target,'Late', {request(){}})
  assert.equal(registry.entries().length,2)
})

test('wraps legacy wallet with safe naming and no phantom browser options',()=>{
  const target=new EventTarget(), registry=createWalletRegistry(target)
  assert.deepEqual(registry.entries(),[])
  target.ethereum={request(){},isMetaMask:true,isRabby:true}
  assert.equal(registry.entries()[0].name,'Rabby')
  announce(target,'Fake\u202e display',target.ethereum)
  assert.equal(registry.entries()[0].name,'Fake display')
})

test('mobile and copied links use the canonical site, not arbitrary input or page parameters',()=>{
  const links=walletAppLinks()
  assert.equal(new URL(links.metamask).host,'link.metamask.io')
  assert.equal(new URL(links.metamask).pathname,'/dapp/'+new URL(APP_URL).host+new URL(APP_URL).pathname)
  assert.equal(new URL(links.trust).searchParams.get('url'),APP_URL)
  assert.equal(shareWalletURL('#challenge=2'),APP_URL+'#challenge=2')
  assert.equal(shareWalletURL('#access_token=fake'),APP_URL)
})
