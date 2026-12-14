const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(__dirname + '/../js/multiplayer-network.js', 'utf8');
new vm.Script(source, { filename: 'multiplayer-network.js' });

const events = [];
const context = {
  URL,
  Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON,
  setInterval: () => 1,
  clearInterval() {},
  dispatchEvent(event) { events.push(event); },
  CustomEvent: function CustomEvent(name, options) { this.type = name; this.detail = options.detail; },
  document: { body: { classList: { contains: () => false } } }
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'multiplayer-network.js' });

const network = context.PlumeNetwork;
assert.ok(network, 'PlumeNetwork API must be installed.');
assert.equal(network.sdkVersion, '0.18.12');
assert.equal(network.normalizeServerUrl('ws://localhost:2567'), 'http://localhost:2567');
assert.equal(network.normalizeServerUrl('wss://game.example.com/room/'), 'https://game.example.com/room');
assert.throws(() => network.normalizeServerUrl('file:///tmp/server'), /只允許/);
assert.throws(() => network.normalizeServerUrl('https://user:pass@example.com'), /帳號密碼/);

const normalized = network.normalizeSettings({
  enabled: true,
  autoConnect: true,
  serverUrl: 'https://play.example.com/',
  roomName: 'room name!v1',
  playerName: '玩家 <One>',
  syncRate: 99
});
assert.equal(normalized.enabled, true);
assert.equal(normalized.autoConnect, true);
assert.equal(normalized.serverUrl, 'https://play.example.com');
assert.equal(normalized.roomName, 'roomnamev1');
assert.equal(normalized.playerName, '玩家 One');
assert.equal(normalized.syncRate, 30);

network.updateSettings({ enabled: true, autoConnect: false, playerName: 'Test Player' });
const saved = network.serialize();
assert.equal(saved.version, 1);
assert.equal(saved.settings.playerName, 'Test Player');
network.load({ version: 1, settings: { serverUrl: 'http://127.0.0.1:2567', roomName: 'test_room' } });
assert.equal(network.getSettings().serverUrl, 'http://127.0.0.1:2567');
assert.equal(network.getSettings().roomName, 'test_room');
assert.equal(network.getStatus().connected, false);
assert.equal(network.getRemotePlayers().length, 0);
assert.throws(() => network.joinById(''), /請輸入房間 ID/);
assert.throws(() => network.sendEvent('test', {}), /尚未加入/);
console.log('PASS: PlumeNetwork config normalization, persistence, safe URL validation and offline API guards.');
