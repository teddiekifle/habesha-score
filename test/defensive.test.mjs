import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boundedJson,createWindowLimit} from '../defensive.mjs';
test('provider response reader accepts valid bounded JSON',async()=>assert.deepEqual(await boundedJson(Response.json({matches:[]}),100),{matches:[]}));
test('provider response size limit handles declared and streamed bodies',async()=>{await assert.rejects(boundedJson(new Response('{"ok":true}',{headers:{'content-type':'application/json','content-length':'1000'}}),100),/too large/);await assert.rejects(boundedJson(Response.json({data:'x'.repeat(200)}),100),/too large/)});
test('unexpected upstream content type and schema are rejected',async()=>{await assert.rejects(boundedJson(new Response('<html>loading</html>')),/Unexpected/);await assert.rejects(boundedJson(Response.json([])),/Unexpected/)});
test('global request budget resets only after time window',()=>{const allowed=createWindowLimit(2,1000);assert.equal(allowed(1000),true);assert.equal(allowed(1001),true);assert.equal(allowed(1002),false);assert.equal(allowed(2001),true)});
