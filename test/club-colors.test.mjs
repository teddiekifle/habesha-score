import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clubColorParts} from '../public/club-colors.js';
import {translate} from '../public/i18n.js';
test('provider hex colors render readable names and preserve only the supplied colors',()=>{
 assert.deepEqual(clubColorParts('#ffff00'),[{label:'Yellow',hex:'#ffff00'}]);
 assert.deepEqual(clubColorParts('#339900 / #ffffff').map(x=>x.label),['Green','White']);
 assert.equal(clubColorParts('#0080ff')[0].label,'Blue');
 assert.equal(clubColorParts('#fff')[0].hex,'#ffffff');
 assert.equal(translate('am','Yellow'),'ቢጫ');
});
test('text colors and unknown missing or invalid values remain safe',()=>{
 assert.deepEqual(clubColorParts('Red / White').map(x=>x.label),['Red','White']);
 assert.deepEqual(clubColorParts(null),[]);
 assert.deepEqual(clubColorParts('url(javascript:bad)'),[{label:'url(javascript:bad)',hex:null}]);
});
