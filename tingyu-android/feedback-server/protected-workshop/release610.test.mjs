import test from 'node:test';import assert from 'node:assert/strict';
import {themeVersionFor} from './worker.mjs';
// The new theme keeps the protected exact-build and host floor checks.
test('610 theme accepts only the reviewed 1.2.33 receipt',()=>{
 const build='tingyu-theme-1.2.33-31bd5ac620f6-maml';
 assert.equal(themeVersionFor(build,610),'1.2.33');
 assert.equal(themeVersionFor(build,609),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.33-000000000000-maml',610),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.33-31bd5ac620f6-html',610),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.31-f696ae8cb83f-maml',603),'1.2.31');
});

test('615 theme accepts only the exact 1.2.37 build and floor',()=>{
 const build='tingyu-theme-1.2.37-08ea821bdc20-maml';
 assert.equal(themeVersionFor(build,615),'1.2.37');
 assert.equal(themeVersionFor(build,614),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.37-000000000000-maml',615),null);
 assert.equal(themeVersionFor(build.replace('-maml','-html'),615),null);
});

test('616 theme accepts only the exact 1.2.38 build and floor',()=>{
 const build='tingyu-theme-1.2.38-f809854ecdb3-maml';
 assert.equal(themeVersionFor(build,616),'1.2.38');
 assert.equal(themeVersionFor(build,615),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.38-000000000000-maml',616),null);
 assert.equal(themeVersionFor(build.replace('-maml','-html'),616),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.37-08ea821bdc20-maml',615),'1.2.37');
});
