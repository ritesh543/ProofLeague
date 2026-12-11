import {createAppKit} from '@reown/appkit'
import {EthersAdapter} from '@reown/appkit-adapter-ethers'
import {defineChain} from '@reown/appkit/networks'
import {APP_URL} from './wallets.js'

// Reown calls this a Project ID. This client-side identifier is not a wallet secret.
export const PROJECT_ID='62b84b153c049b4c2bdfc0005b3d76a6'
export const studioNet=defineChain({
  id:61999,
  name:'GenLayer StudioNet',
  nativeCurrency:{name:'Test GEN',symbol:'GEN',decimals:18},
  rpcUrls:{default:{http:['https://studio.genlayer.com/api']}},
  blockExplorers:{default:{name:'GenLayer Explorer',url:'https://explorer-studio.genlayer.com'}},
  testnet:true
})

export function makeWalletKit(onSession){
  const modal=createAppKit({
    adapters:[new EthersAdapter()],
    projectId:PROJECT_ID,
    metadata:{
      name:'ProofLeague',
      description:'Evidence-ranked builder challenges on GenLayer StudioNet',
      url:APP_URL,
      icons:[new URL('mark.svg',APP_URL).href]
    },
    networks:[studioNet],
    defaultNetwork:studioNet,
    allWallets:'SHOW',
    themeMode:'light',
    themeVariables:{'--w3m-accent':'#2048ee'},
    features:{analytics:false,email:false,socials:[],swaps:false,onramp:false,send:false,receive:false,history:false}
  })
  const snapshot=()=>{
    const account=modal.getAccount?.('eip155')
    const address=account?.address??modal.getAddress?.()
    const isConnected=account?.isConnected??modal.getIsConnected?.()
    const provider=modal.getWalletProvider()
    return isConnected&&/^0x[a-f0-9]{40}$/i.test(address??'')&&typeof provider?.request==='function'
      ?{account:address.toLowerCase(),provider}:null
  }
  let pending=null
  const sync=()=>{
    const s=snapshot()
    onSession(s)
    if(s&&pending)pending.finish(s)
  }
  if(typeof modal.subscribeAccount==='function')modal.subscribeAccount(sync,'eip155')
  else modal.subscribeProvider(sync)
  modal.subscribeProviders(sync)
  sync()
  return {
    async open(){
      await modal.open(snapshot()?{view:'Account'}:{view:'Connect',namespace:'eip155'})
    },
    async choose(){
      const session=snapshot()
      if(session)return session
      if(pending)return pending.promise
      let resolve,reject,timer,unsubscribe=()=>{},seenOpen=!!modal.getState().open, finished=false
      const promise=new Promise((yes,no)=>{resolve=yes;reject=no})
      const finish=(value,error)=>{
        if(finished)return
        finished=true;clearTimeout(timer);unsubscribe();pending=null
        if(error)reject(error);else resolve(value)
      }
      pending={promise,finish}
      unsubscribe=modal.subscribeState(state=>{
        if(state.open){seenOpen=true;clearTimeout(timer)}
        else if(seenOpen){
          clearTimeout(timer)
          timer=setTimeout(()=>finish(snapshot()),400)
        }
      })
      try{
        await modal.open({view:'Connect',namespace:'eip155'})
        if(modal.getState().open)seenOpen=true
        else if(!seenOpen&&!finished)finish(snapshot())
      }catch(e){finish(null,e)}
      return promise
    }
  }
}
