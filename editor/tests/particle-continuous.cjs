const fs=require('node:fs');
const assert=require('node:assert/strict');
const root=__dirname+'/..';
const core=fs.readFileSync(root+'/js/core.js','utf8');
const html=fs.readFileSync(root+'/index.html','utf8');
assert.ok(core.includes("document.getElementById('propParticleTrigger').value = obj.particleTrigger ?? 'W';"),'Particle Inspector must preserve an intentionally empty trigger when reopening the emitter.');
assert.ok(core.includes("obj.particleTrigger = document.getElementById('propParticleTrigger').value;"),'Particle Inspector must save an empty trigger rather than silently restoring W.');
assert.ok(core.includes("if (trig.trigger.type === 'none')") && core.includes('isActive = true;'),'A continuous emitter without a trigger must activate automatically.');
assert.ok(html.includes('持續模式下留空</strong>：遊戲開始後一直噴射'),'Particle Inspector must explain always-on emission.');
assert.ok(html.includes('placeholder="留空＝自動持續噴射"'),'Particle trigger input must make the empty-trigger option discoverable.');
console.log('PASS: particle continuous mode with a persistent empty trigger and always-on emission.');

assert.ok(core.includes("const contactTrigger = ['touchWorld', 'touchWall', 'touchWallNamed'].includes(trig.trigger.type);"),'Burst contact triggers must use contact-specific re-arming.');
assert.ok(core.includes("obj._triggerReleaseTime >= 0.12"),'Burst contact triggers must require a stable contact release before re-arming.');
assert.ok(core.includes('if (!obj._wasTriggered) spawnParticles(obj);'),'A held contact must emit only once while the trigger latch remains set.');
assert.ok(core.includes('obj._triggerReleaseTime = 0;'),'A new contact must cancel the release timer.');
console.log('PASS: burst contact particles emit once per contact and re-arm only after stable release.');
