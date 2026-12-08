import assert from 'node:assert/strict'
import {web,yt,compose} from './extension/lib.mjs'
assert.equal(web('example.com'),'https://example.com/')
for(const x of ['javascript:alert(1)','data:text/html,bad','https://bad host','https://foo:pw@example.org']) assert.equal(web(x),null)
assert.equal(yt('https://youtu.be/abcdefghijk?t=7'),'abcdefghijk')
assert.equal(yt('https://www.youtube.com/watch?v=abcdefghijk'),'abcdefghijk')
assert.equal(yt('https://evilyoutube.com/watch?v=abcdefghijk'),null)
assert.equal(new URL(compose({body:'가&#+',to:'',subject:''})).searchParams.get('body'),'가&#+')
assert.equal(new URL(compose({subject:'회의 & 검토'})).searchParams.get('su'),'회의 & 검토')
console.log('URL and draft checks passed')
