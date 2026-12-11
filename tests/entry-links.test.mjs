import assert from 'node:assert/strict'
import {test} from 'node:test'
import {parseProjectLink,parseEntry} from '../src/entry-links.js'
const commit='ffe2481e5a6575805d957da650788e391c1dce5c'
const link='https://github.com/TheFarLax/ClearVisit/commit/'+commit
const input=o=>key=>o[key]??''
test('a pasted commit URL identifies the exact version',()=>{
  assert.deepEqual(parseProjectLink(link),{owner:'TheFarLax',repo:'ClearVisit',commit})
  assert.equal(parseEntry(input({project:link})).run,'')
  assert.equal(parseEntry(input({project:link,run:'https://github.com/thefarlax/clearvisit/actions/runs/45123123'})).run,'45123123')
})
test('wrong domains, branches and short commits do not pass',()=>{
  for(const url of [link.replace('github.com','github.example'),link.replace('commit','tree'),link.slice(0,-1),link.replace('https://','https://person@')])assert.equal(parseProjectLink(url),null)
  assert.throws(()=>parseEntry(input({project:link,run:'https://github.com/someone/else/actions/runs/2'})),/same project/)
})
test('manual entry still supports the raw fields and optional numeric run ID',()=>{
  assert.deepEqual(parseEntry(input({owner:'TheFarLax',repo:'ClearVisit',commit:commit.toUpperCase(),run:'123'})),{owner:'TheFarLax',repo:'ClearVisit',commit,run:'123'})
  assert.throws(()=>parseEntry(input({owner:'TheFarLax',repo:'..',commit})))
})
