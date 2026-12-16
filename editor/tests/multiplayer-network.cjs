const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/multiplayer-network.js'), 'utf8');
new vm.Script(source, { filename: 'multiplayer-network.js' });

const events = [];
const supabaseSent = [];
const steamSent = [];
let fakeSteamLobbyId = '';
const fakePlumeSteam = {
  async getStatus() { return { connected: !!fakeSteamLobbyId, lobbyId: fakeSteamLobbyId, steamId: '76561198000000002', members: [{ id: '76561198000000002', name: 'Steam Test' }] }; },
  async createLobby(options) { steamSent.push({ action: 'create', options }); fakeSteamLobbyId = '76561198000000003'; return { lobbyId: fakeSteamLobbyId, steamId: '76561198000000002', members: [{ id: '76561198000000002', name: 'Steam Test' }] }; },
  async joinLobby(id, options) { steamSent.push({ action: 'join', id, options }); fakeSteamLobbyId = String(id); return { lobbyId: fakeSteamLobbyId, steamId: '76561198000000002', members: [{ id: '76561198000000002', name: 'Steam Test' }] }; },
  async listLobbies(options) { steamSent.push({ action: 'list', options }); return []; },
  async leaveLobby() { steamSent.push({ action: 'leave' }); fakeSteamLobbyId = ''; return { connected: false }; },
  async openInviteDialog() { steamSent.push({ action: 'invite' }); return true; },
  broadcast(payload, reliable) { steamSent.push({ action: 'broadcast', payload, reliable }); },
  onMessage() {}, onMembers() {}, onEvent() {}, onStatus() {}
};
const supabaseHandlers = {};
let supabasePresence = {};
let lastSupabaseClientConfig = null;
let fakeSupabaseSession = null;
let anonymousSignInCount = 0;
let lastRealtimeAuthToken = '';
const fakeSupabaseChannel = {
  topic: '',
  presenceKey: '',
  on(type, filter, handler) { supabaseHandlers[type + ':' + filter.event] = handler; return this; },
  subscribe(callback) { callback('SUBSCRIBED'); return this; },
  async track(value) { this.presenceKey = value.id; supabasePresence[this.presenceKey] = [value]; return 'ok'; },
  presenceState() { return supabasePresence; },
  send(message) { supabaseSent.push(message); return Promise.resolve('ok'); },
  async untrack() { supabasePresence = {}; return 'ok'; }
};
const fakeSupabase = {
  createClient(url, key, options) {
    lastSupabaseClientConfig = { url, key, options };
    return {
      auth: {
        async getSession() { return { data: { session: fakeSupabaseSession }, error: null }; },
        async signInAnonymously() {
          anonymousSignInCount++;
          fakeSupabaseSession = { access_token: 'anonymous-test-token', user: { id: 'anon-user', is_anonymous: true } };
          return { data: { session: fakeSupabaseSession }, error: null };
        }
      },
      realtime: { async setAuth(token) { lastRealtimeAuthToken = token; } },
      channel(topic, options) { fakeSupabaseChannel.topic = topic; fakeSupabaseChannel.options = options; return fakeSupabaseChannel; },
      async removeChannel(channel) { return channel === fakeSupabaseChannel ? 'ok' : 'error'; }
    };
  }
};
const context = {
  URL,
  Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON,
  atob,
  crypto: require('node:crypto').webcrypto,
  supabase: fakeSupabase,
  PlumeSteam: fakePlumeSteam,
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval() {},
  dispatchEvent(event) { events.push(event); },
  CustomEvent: function CustomEvent(name, options) { this.type = name; this.detail = options.detail; },
  document: { body: { classList: { contains: () => false } } }
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'multiplayer-network.js' });

(async () => {
  const network = context.PlumeNetwork;
  assert.ok(network, 'PlumeNetwork API must be installed.');
  assert.equal(network.getSettings().showLobbyUI, false, 'The in-game multiplayer panel must stay opt-in for existing projects.');
  assert.equal(typeof network.openLobbyUI, 'function', 'Runtime multiplayer UI must be exposed to the engine.');
  assert.ok(source.includes('data-plume-network-action="create"') && source.includes('data-plume-network-action="join"'), 'Runtime multiplayer UI must expose create and join actions.');
  assert.equal(network.sdkVersion, '0.18.10');
  assert.equal(network.supabaseSdkVersion, '2.120.0');
  assert.equal(network.normalizeSupabaseUrl('https://sample-project.supabase.co'), 'https://sample-project.supabase.co');
  assert.throws(() => network.normalizeSupabaseUrl('http://remote.supabase.co'), /HTTPS/);
  assert.throws(() => network.normalizeSupabaseKey('sb_secret_do_not_ship'), /不可使用 Supabase Secret/);
  const serviceRoleToken = 'header.eyJyb2xlIjoic2VydmljZV9yb2xlIn0=.signature';
  assert.throws(() => network.normalizeSupabaseKey(serviceRoleToken), /Service Role Key/);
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
    showLobbyUI: true,
    syncRate: 99
  });
  assert.equal(normalized.enabled, true);
  assert.equal(normalized.autoConnect, true);
  assert.equal(normalized.serverUrl, 'https://play.example.com');
  assert.equal(normalized.roomName, 'roomnamev1');
  assert.equal(normalized.playerName, '玩家 One');
  assert.equal(normalized.showLobbyUI, true);
  assert.equal(normalized.syncRate, 30);
  assert.equal(normalized.supabaseChannelAccess, 'public', 'Existing projects must keep public Supabase channels by default.');
  assert.equal(network.normalizeSettings({ supabaseChannelAccess: 'private' }).supabaseChannelAccess, 'private');
  const steamSettings = network.normalizeSettings({ provider: 'steam', steamAppId: '480', steamMaxPlayers: 99, steamLobbyVisibility: 'public' });
  assert.equal(steamSettings.provider, 'steam');
  assert.equal(steamSettings.steamAppId, 480);
  assert.equal(steamSettings.steamMaxPlayers, 16);
  assert.equal(steamSettings.steamLobbyVisibility, 'public');
  assert.equal(network.normalizeSettings({ provider: 'steam', steamAppId: -1 }).steamAppId, 0);

  network.updateSettings({ enabled: true, autoConnect: false, playerName: 'Test Player', showLobbyUI: true });
  const saved = network.serialize();
  assert.equal(saved.version, 1);
  assert.equal(saved.settings.playerName, 'Test Player');
  assert.equal(saved.settings.showLobbyUI, true);
  network.load({ version: 1, settings: { serverUrl: 'http://127.0.0.1:2567', roomName: 'test_room' } });
  assert.equal(network.getSettings().serverUrl, 'http://127.0.0.1:2567');
  assert.equal(network.getSettings().roomName, 'test_room');
  assert.equal(network.getSettings().showLobbyUI, false);
  assert.equal(network.getStatus().connected, false);
  assert.equal(network.getRemotePlayers().length, 0);
  await assert.rejects(network.joinById(''), /請輸入房間 ID/);
  assert.throws(() => network.sendEvent('test', {}), /尚未加入/);

  network.updateSettings({ provider: 'supabase', enabled: true, supabaseUrl: 'https://sample-project.supabase.co', supabaseKey: 'sb_publishable_test_key', roomName: 'test_room' });
  const supabaseRoom = await network.createRoom();
  assert.match(supabaseRoom.roomId, /^[A-F0-9]{24}$/);
  assert.equal(lastSupabaseClientConfig.url, 'https://sample-project.supabase.co');
  assert.equal(lastSupabaseClientConfig.key, 'sb_publishable_test_key');
  assert.equal(fakeSupabaseChannel.topic, 'plume:game:' + supabaseRoom.roomId);
  assert.equal(fakeSupabaseChannel.options.config.private, false);
  assert.equal(lastSupabaseClientConfig.options.auth.persistSession, false, 'Public mode must not create an Auth session.');
  assert.equal(anonymousSignInCount, 0, 'Public mode must not trigger anonymous sign-in.');
  assert.equal(network.getStatus().connected, true);
  assert.equal(network.getStatus().players, 1);
  assert.equal(network.getStatus().provider, 'supabase');
  network.sendEvent('round.started', { round: 2 });
  assert.equal(supabaseSent.at(-1).event, 'plume');
  assert.equal(supabaseSent.at(-1).payload.kind, 'event');
  assert.equal(supabaseSent.at(-1).payload.name, 'round.started');
  assert.throws(() => network.updateSettings({ provider: 'colyseus' }), /先離開目前房間/);
  await network.leave();
  assert.equal(network.getStatus().connected, false);
  assert.equal(network.getRemotePlayers().length, 0);

  network.updateSettings({ supabaseChannelAccess: 'private' });
  const privateRoom = await network.createRoom();
  assert.match(privateRoom.roomId, /^[A-F0-9]{24}$/);
  assert.equal(fakeSupabaseChannel.options.config.private, true, 'Private mode must create a private Realtime channel.');
  assert.equal(lastSupabaseClientConfig.options.auth.persistSession, true);
  assert.equal(lastSupabaseClientConfig.options.auth.autoRefreshToken, true);
  assert.equal(anonymousSignInCount, 1, 'A first private connection must create an anonymous Auth session.');
  assert.equal(lastRealtimeAuthToken, 'anonymous-test-token', 'The Auth JWT must be forwarded to Realtime.');
  assert.throws(() => network.updateSettings({ supabaseChannelAccess: 'public' }), /先離開目前房間/);
  await network.leave();
  fakeSupabaseSession = { access_token: 'persisted-private-token', user: { id: 'saved-user', is_anonymous: true } };
  await network.createRoom();
  assert.equal(anonymousSignInCount, 1, 'A saved private Auth session must be reused.');
  assert.equal(lastRealtimeAuthToken, 'persisted-private-token');
  await network.leave();

  network.updateSettings({ provider: 'steam', enabled: true, autoConnect: false, roomName: 'steam_test', steamAppId: 480, steamMaxPlayers: 6, steamLobbyVisibility: 'friends' });
  const steamRoom = await network.createRoom();
  assert.equal(steamRoom.lobbyId, '76561198000000003');
  assert.equal(steamSent.at(-1).action, 'create');
  assert.equal(steamSent.at(-1).options.maxPlayers, 6);
  assert.equal(network.getStatus().provider, 'steam');
  assert.equal(network.getStatus().connected, true);
  assert.equal(network.getStatus().roomId, '76561198000000003');
  network.sendEvent('steam.round.started', { round: 4 });
  assert.equal(steamSent.at(-1).action, 'broadcast');
  assert.equal(steamSent.at(-1).reliable, true);
  assert.equal(steamSent.at(-1).payload.name, 'steam.round.started');
  assert.throws(() => network.updateSettings({ provider: 'colyseus' }), /先離開目前房間/);
  await network.leave();
  assert.equal(steamSent.at(-1).action, 'leave');
  assert.equal(network.getStatus().connected, false);
  const joinedSteamRoom = await network.joinById('76561198000000004');
  assert.equal(joinedSteamRoom.lobbyId, '76561198000000004');
  assert.equal(steamSent.at(-1).action, 'join');
  assert.equal(steamSent.at(-1).options.playerName, network.getSettings().playerName);
  await network.leave();

  const privateSql = fs.readFileSync(path.join(__dirname, '../../network-server/supabase-private-realtime.sql'), 'utf8');
  assert.ok(privateSql.includes('on realtime.messages') && privateSql.includes('realtime.topic()') && privateSql.includes("('broadcast', 'presence')"), 'The private channel SQL template must use topic-scoped Broadcast and Presence policies.');
  assert.ok(!privateSql.includes('ALTER TABLE realtime.messages'), 'Do not attempt to change Supabase-managed realtime schema or RLS enablement.');

  const serverFiles = [
    path.join(__dirname, '../../network-server/src/index.js'),
    path.join(__dirname, '../../network-server/src/rooms/PlumeRoom.js')
  ];
  for (const file of serverFiles) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(result.status, 0, path.basename(file) + ' syntax check failed: ' + result.stderr);
  }
  const serverEntry = fs.readFileSync(serverFiles[0], 'utf8');
  const room = fs.readFileSync(serverFiles[1], 'utf8');
  assert.ok(serverEntry.includes('defineServer') && serverEntry.includes('defineRoom(PlumeRoom)'), 'Colyseus server entry must register PlumeRoom.');
  assert.ok(serverEntry.includes('server.config.json') && serverEntry.includes('PLUME_ROOM_TYPE') && serverEntry.includes('[roomType]'), 'Developer server must load configurable port and room type.');
  const serverConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '../../network-server/server.config.json'), 'utf8'));
  assert.equal(serverConfig.port, 2567);
  assert.equal(serverConfig.roomType, 'plume_room');
  assert.ok(fs.existsSync(path.join(__dirname, '../../network-server/啟動多人伺服器.bat')), 'Windows one-click server launcher must be included.');
  assert.ok(fs.existsSync(path.join(__dirname, '../../network-server/安裝伺服器依賴.bat')), 'Windows dependency installer must be included.');
  assert.ok(room.includes('class PlumeRoom extends Room') && room.includes('maxClients = 16'), 'Multiplayer room must enforce its player limit.');
  assert.ok(room.includes('this.state.players.set(client.sessionId, player)') && room.includes('this.state.players.delete(client.sessionId)'), 'Room must add/remove the authoritative player state.');
  assert.ok(room.includes('player.x = finiteCoordinate(payload.x)') && room.includes('player.y = finiteCoordinate(payload.y)'), 'Server must validate and own player position updates.');
  assert.ok(room.includes('authoritative: t.boolean()') && room.includes('this.state.authoritative = this.authoritative'), 'Colyseus room must synchronize the authoritative-mode flag.');
  assert.ok(room.includes('input: (client, payload)') && room.includes('this.setSimulationInterval') && room.includes('simulateAuthoritative'), 'Authoritative mode must consume input messages and simulate movement on the server.');
  assert.ok(room.includes('sequence <= previous') && room.includes('this.inputUpdatedAt'), 'Authoritative inputs must reject stale sequence numbers and time out to neutral input.');
  assert.ok(source.includes("room.send('input'") && source.includes('room?.state?.authoritative') && source.includes('getLocalMovementInput'), 'The client must send button/axis inputs and accept server-owned position state.');
  assert.equal(serverConfig.authoritative, false, 'The new authoritative mode must remain opt-in for existing servers.');
  assert.equal(serverConfig.moveSpeed, 220);
  assert.equal(serverConfig.simulationRate, 20);


  console.log('PASS: PlumeNetwork Colyseus, Supabase public/private channels, Steamworks lobby and P2P event interfaces, persistence and server contracts.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
