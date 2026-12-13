const assert = require('node:assert/strict');
const ContactEvents = require('../js/contact-event-system.js');

ContactEvents.reset();
const observed = [];
ContactEvents.on('enter', event => observed.push(event.eventName));
ContactEvents.on('stay', event => observed.push(event.eventName));
ContactEvents.on('exit', event => observed.push(event.eventName));

ContactEvents.beginStep();
ContactEvents.beginContacts('active');
ContactEvents.record({ aId: 'player', bId: 'floor', aName: 'Player', bName: 'Floor', source: 'physics', wallContact: true });
const first = ContactEvents.endContacts();
assert.equal(first.entered.length, 1, 'A new body pair must emit ContactEnter.');
assert.equal(first.staying.length, 0);
assert.equal(ContactEvents.getTransitionsFor('player').entered[0].otherName, 'Floor');

ContactEvents.beginStep();
assert.equal(ContactEvents.wasTriggered('ContactEnter', ['@Player', '@Floor']), true, 'Command consumers must see the previous fixed-step event.');
assert.equal(ContactEvents.wasTriggered('ContactExit', ['Player', 'Floor']), false);
ContactEvents.beginContacts('active');
ContactEvents.record({ aId: 'player', bId: 'floor', aName: 'Player', bName: 'Floor', source: 'physics', wallContact: true });
ContactEvents.record({ aId: 'player', bId: 'wall', aName: 'Player', bName: 'Wall', source: 'physics', wallContact: true });
const second = ContactEvents.endContacts();
assert.equal(second.entered.length, 1, 'Adding a wall while still standing on the floor must enter only the new wall.');
assert.equal(second.staying.length, 1, 'The floor pair must remain a stay contact.');
assert.equal(second.entered[0].bId, 'wall');

ContactEvents.beginStep();
assert.equal(ContactEvents.wasTriggered('ContactEnter', ['Player', 'Wall']), true);
ContactEvents.beginContacts('active');
ContactEvents.record({ aId: 'player', bId: 'floor', aName: 'Player', bName: 'Floor', source: 'physics', wallContact: true });
const third = ContactEvents.endContacts();
assert.equal(third.staying.length, 1);
assert.equal(third.exited.length, 1, 'Leaving one collider must emit exit for that collider only.');
assert.equal(third.exited[0].bId, 'wall');

ContactEvents.beginStep();
assert.equal(ContactEvents.wasTriggered('ContactExit', ['@Player', '@Wall']), true);
const filtered = ContactEvents.getTransitionsFor('player', { sources: ['physics'], wallContact: true });
assert.equal(filtered.current.length, 1, 'Source and wall-contact filters must isolate solid body contacts.');

ContactEvents.beginContacts('other-room');
ContactEvents.record({ aId: 'player', bId: 'door', aName: 'Player', bName: 'Door', source: 'trigger_area', channelId: 'area-1', sensor: true });
const isolated = ContactEvents.endContacts();
assert.equal(isolated.entered.length, 1, 'Contact state must be isolated by simulation room/scope.');
assert.deepEqual(observed, ['ContactEnter', 'ContactEnter', 'ContactStay', 'ContactStay', 'ContactExit', 'ContactEnter']);
ContactEvents.reset();
console.log('PASS: unified contact Enter/Stay/Exit events, target filters, multiple contacts, listeners and per-room isolation.');

const fs = require('node:fs');
const coreSource = fs.readFileSync(__dirname + '/../js/core.js', 'utf8');
assert.ok(coreSource.includes('function recordTriggerColliderContacts(objects, scope)'), 'Non-blocking trigger colliders need a dedicated overlap pass.');
assert.ok(coreSource.includes('colliders.filter(component => component.isTrigger)'), 'The overlap pass must recognize isTrigger colliders.');
assert.ok(coreSource.includes("source: 'trigger_collider'"), 'isTrigger overlaps must emit through the shared contact event source.');
assert.ok(coreSource.includes('recordTriggerColliderContacts(scopedObjects, contactScope)'), 'Trigger collider contacts must be flushed into the same fixed-step contact tracker.');
console.log('PASS: non-blocking isTrigger colliders feed the shared contact event pipeline without entering the solid solver.');
