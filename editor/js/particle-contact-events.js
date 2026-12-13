(function (root) {
  'use strict';

  function toContactSet(values) {
    if (!values) return new Set();
    if (values instanceof Map) values = values.keys();
    if (typeof values[Symbol.iterator] !== 'function') return new Set();
    return new Set(Array.from(values, value => String(value)));
  }

  function diff(currentContacts, previousContacts) {
    const current = toContactSet(currentContacts);
    const previous = toContactSet(previousContacts);
    const entered = new Set();
    current.forEach(id => {
      if (!previous.has(id)) entered.add(id);
    });
    return { current, entered };
  }

  const api = Object.freeze({ diff });
  if (root) root.PlumeParticleContactEvents = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
