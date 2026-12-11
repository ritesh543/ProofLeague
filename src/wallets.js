export const APP_URL='https://ritesh543.github.io/ProofLeague/'
const announcer='eip6963:announceProvider'
const request='eip6963:requestProvider'
const valid=p=>p&&typeof p.request==='function'
const safeName=v=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,60):''
const legacyName=p=>{
  if(p.isTrust||p.isTrustWallet)return 'Trust Wallet'
  if(p.isRabby)return 'Rabby'
  if(p.isCoinbaseWallet)return 'Coinbase Wallet'
  if(p.isBraveWallet)return 'Brave Wallet'
  if(p.isMetaMask)return 'MetaMask'
  return 'Browser wallet'
}
export function createWalletRegistry(target, changed=()=>{}){
  const announced=new Map()
  const onAnnouncement=e=>{
    const {provider,info}=e.detail??{}
    const name=safeName(info?.name)
    if(!name||!valid(provider)||announced.has(provider)||announced.size>=24)return
    announced.set(provider,{name,provider})
    changed()
  }
  target.addEventListener(announcer,onAnnouncement)
  return {
    scan(){target.dispatchEvent(new Event(request))},
    entries(){
      const list=[...announced.values()]
      const injected=target.ethereum
      const legacy=Array.isArray(injected?.providers)?injected.providers.filter(valid):[]
      if(!legacy.length&&!list.length&&valid(injected))legacy.push(injected)
      for(const provider of legacy)if(!list.some(w=>w.provider===provider))list.push({name:legacyName(provider),provider})
      return list.slice(0,24)
    },
    dispose(){target.removeEventListener(announcer,onAnnouncement)}
  }
}
export function walletAppLinks(){
  const dapp=new URL(APP_URL)
  const trust=new URL('https://link.trustwallet.com/open_url')
  trust.searchParams.set('coin_id','60')
  trust.searchParams.set('url',dapp.href)
  return {
    metamask:'https://link.metamask.io/dapp/'+dapp.host+dapp.pathname,
    trust:trust.href
  }
}
export function shareWalletURL(hash){
  const url=new URL(APP_URL)
  if(/^#challenge=[1-9][0-9]{0,14}$/.test(hash??''))url.hash=hash
  return url.href
}

