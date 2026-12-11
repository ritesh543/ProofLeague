import assert from 'node:assert/strict'
import {test} from 'node:test'
import {parseScorecard,parseSourceLink,httpsDemo,sourceGitHub} from '../src/project-v3.js'
const commit='ffe2481e5a6575805d957da650788e391c1dce5c'
const file='https://github.com/TheFarLax/ClearVisit/blob/'+commit+'/src/app.js'
test('uses only GitHub code permalinks with readable pinned paths',()=>{
  assert.deepEqual(parseSourceLink(file),{owner:'TheFarLax',repo:'ClearVisit',commit,path:'src/app.js'})
  assert.equal(parseSourceLink(file.replace(commit,'main')),null)
  assert.equal(parseSourceLink(file.replace('app.js','README.md')),null)
  assert.equal(parseSourceLink(file.replace('github.com','github.com.example')),null)
  assert.equal(parseSourceLink(file.replace('app.js','app.min.js')),null)
  assert.equal(sourceGitHub({repository:'TheFarLax/ClearVisit',commit,path:'src/app.js'},39),file+'#L39')
})
test('demo links require a safe HTTPS URL with no embedded login',()=>{
  assert.equal(httpsDemo('https://thefarlax.github.io/ClearVisit/'),'https://thefarlax.github.io/ClearVisit/')
  for(const u of ['javascript:alert(1)','https://a@example.com','http://foo.bar','https://foo.bar/has space'])assert.equal(httpsDemo(u),'')
})
test('review scorecard validates exact line, required reasons and demo limits',()=>{
  const raw={demo_status:'checked',line:'39',score_usefulness:'30',score_working:'30',score_code:'25',score_usability:'15'}
  for(const k of ['usefulness','working','code','usability'])raw['reason_'+k]='This reason documents a specific direct observation.'
  const entry={demo:'https://example.com/demo',evidence:{lines:90}}
  const val=k=>raw[k]??''
  assert.equal(parseScorecard(val,entry).criteria.code.points,25)
  raw.line='91';assert.throws(()=>parseScorecard(val,entry),/line number/)
  raw.line='39';raw.demo_status='blocked';assert.throws(()=>parseScorecard(val,entry),/0 to 12/)
  raw.score_working='12';raw.score_usability='8';assert.equal(parseScorecard(val,entry).criteria.usability.points,8)
  raw.reason_code='Too short';assert.throws(()=>parseScorecard(val,entry),/explain/)
})
