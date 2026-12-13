(function (root, factory) {
  const api = factory(root || {});
  if (root) root.PlumeContactEvents = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const scopes = new Map(), listeners = new Map();
  const EVENT_NAMES = Object.freeze({ enter: 'ContactEnter', stay: 'ContactStay', exit: 'ContactExit' });
  const BUCKET_STATES = Object.freeze({ entered: 'enter', staying: 'stay', exited: 'exit', current: 'current' });
  let frame = 0, recordingScope = 'active', pendingEvents = [], readableEvents = [];
  function stateFor(scope) {
    const key = String(scope || 'active');
    if (!scopes.has(key)) scopes.set(key, { previous: new Map(), current: new Map(), latest: { entered: [], staying: [], exited: [], current: [] } });
    return scopes.get(key);
  }
  function contactKey(contact) {
    const ids = [String(contact.aId), String(contact.bId)].sort();
    return [String(contact.source || 'physics'), String(contact.channelId || ''), ids[0], ids[1]].map(encodeURIComponent).join('|');
  }
  function normalizeContact(raw) {
    if (!raw || raw.aId == null || raw.bId == null || String(raw.aId) === String(raw.bId)) return null;
    const contact = { ...raw, aId: String(raw.aId), bId: String(raw.bId), aName: String(raw.aName || raw.aId), bName: String(raw.bName || raw.bId), source: String(raw.source || 'physics'), channelId: raw.channelId == null ? '' : String(raw.channelId) };
    contact.key = contactKey(contact);
    return contact;
  }
  function beginStep() { readableEvents = pendingEvents.slice(); pendingEvents = []; frame++; return readableEvents.slice(); }
  function beginContacts(scope = 'active') { recordingScope = String(scope || 'active'); stateFor(recordingScope).current = new Map(); return recordingScope; }
  function record(contact, scope = recordingScope) {
    const item = normalizeContact(contact);
    if (!item) return false;
    stateFor(scope).current.set(item.key, item);
    return true;
  }
  function stateName(type) {
    const value = String(type || '').trim().toLowerCase();
    if (value === 'enter' || value === 'contactenter') return 'enter';
    if (value === 'stay' || value === 'contactstay') return 'stay';
    if (value === 'exit' || value === 'contactexit') return 'exit';
    return '';
  }
  function dispatch(state, contact) {
    const eventName = EVENT_NAMES[state], payload = { ...contact, type: state, eventName, frame };
    pendingEvents.push(payload);
    for (const handler of [...(listeners.get(state) || []), ...(listeners.get(eventName) || [])]) {
      try { handler(payload); } catch (error) { root.log?.('碰撞事件處理錯誤：' + error.message, 'error'); }
    }
    if (root.PlumeEvents?.emit) root.PlumeEvents.emit(eventName, payload);
    else root.PlumeComponentEvents?.add?.(eventName);
    return payload;
  }
  function endContacts(scope = recordingScope) {
    const state = stateFor(scope), entered = [], staying = [], exited = [];
    state.current.forEach((contact, key) => state.previous.has(key) ? staying.push(contact) : entered.push(contact));
    state.previous.forEach((contact, key) => { if (!state.current.has(key)) exited.push(contact); });
    state.latest = { entered: entered.map(x => ({...x})), staying: staying.map(x => ({...x})), exited: exited.map(x => ({...x})), current: [...state.current.values()].map(x => ({...x})) };
    entered.forEach(x => dispatch('enter', x)); staying.forEach(x => dispatch('stay', x)); exited.forEach(x => dispatch('exit', x));
    state.previous = new Map(state.current);
    return { entered: state.latest.entered.slice(), staying: state.latest.staying.slice(), exited: state.latest.exited.slice(), current: state.latest.current.slice() };
  }
  function getEvents(type) { const wanted = type == null ? '' : stateName(type); return readableEvents.filter(e => !wanted || e.type === wanted).map(e => ({...e})); }
  function matchesSelector(contact, selector, side) {
    const value = String(selector || '').trim().replace(/^[@#]/, '');
    const id = side === 'a' ? contact.aId : contact.bId, name = side === 'a' ? contact.aName : contact.bName;
    return !!value && (value === id || value === name);
  }
  function wasTriggered(type, selectors = []) {
    const wanted = stateName(type);
    if (!wanted) return false;
    const list = (Array.isArray(selectors) ? selectors : [selectors]).map(x => String(x || '').trim()).filter(Boolean);
    return readableEvents.some(e => {
      if (e.type !== wanted) return false;
      if (!list.length) return true;
      if (list.length === 1) return matchesSelector(e, list[0], 'a') || matchesSelector(e, list[0], 'b');
      return (matchesSelector(e, list[0], 'a') && matchesSelector(e, list[1], 'b')) || (matchesSelector(e, list[0], 'b') && matchesSelector(e, list[1], 'a'));
    });
  }
  function decorate(contact, objectId, type) {
    const id = String(objectId), isA = contact.aId === id;
    return { ...contact, type, selfId: id, otherId: isA ? contact.bId : contact.aId, otherName: isA ? contact.bName : contact.aName };
  }
  function getTransitionsFor(objectId, filter = {}) {
    const id = String(objectId), result = { current: [], entered: [], staying: [], exited: [] };
    const sources = filter.sources ? new Set(filter.sources.map(String)) : null;
    for (const state of scopes.values()) for (const bucket of Object.keys(BUCKET_STATES)) {
      for (const contact of state.latest[bucket]) {
        if (contact.aId !== id && contact.bId !== id) continue;
        if (sources && !sources.has(contact.source)) continue;
        if (filter.wallContact != null && !!contact.wallContact !== !!filter.wallContact) continue;
        if (filter.channelId != null && String(contact.channelId) !== String(filter.channelId)) continue;
        const item = decorate(contact, id, BUCKET_STATES[bucket]);
        if (filter.otherName != null && item.otherName !== String(filter.otherName)) continue;
        if (!result[bucket].some(existing => existing.key === item.key)) result[bucket].push(item);
      }
    }
    return result;
  }
  function on(type, handler) {
    const state = stateName(type), key = state || String(type || '');
    if (!key || typeof handler !== 'function') throw new TypeError('碰撞事件監聽器需要有效事件名稱及函式。');
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(handler);
    return () => off(key, handler);
  }
  function off(type, handler) {
    const state = stateName(type), key = state || String(type || ''), set = listeners.get(key);
    if (!set) return false;
    const removed = set.delete(handler);
    if (!set.size) listeners.delete(key);
    return removed;
  }
  function reset() { scopes.clear(); pendingEvents = []; readableEvents = []; frame = 0; recordingScope = 'active'; }
  return Object.freeze({ beginStep, beginContacts, record, endContacts, getEvents, wasTriggered, getTransitionsFor, on, off, reset, get frame() { return frame; } });
});
