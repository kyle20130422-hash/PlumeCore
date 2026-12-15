const assert = require('node:assert/strict');
const i18n = require('../js/i18n.js');

assert.deepEqual(i18n.languages, ['zh-TW', 'en', 'ja', 'ko']);
assert.equal(i18n.normalizeLanguage('zh-HK'), 'zh-TW');
assert.equal(i18n.normalizeLanguage('en-GB'), 'en');
assert.equal(i18n.normalizeLanguage('ja-JP'), 'ja');
assert.equal(i18n.normalizeLanguage('ko-KR'), 'ko');
assert.equal(i18n.countryLanguage('TW'), 'zh-TW');
assert.equal(i18n.countryLanguage('JP'), 'ja');
assert.equal(i18n.countryLanguage('KR'), 'ko');
assert.equal(i18n.countryLanguage('US'), 'en');
assert.equal(i18n.countryLanguage(''), null);

(async () => {
  await i18n.setLanguage('en');
  assert.equal(i18n.getLanguage(), 'en');
  assert.equal(i18n.t('專案管理'), 'Project management');
  assert.equal(i18n.t('場景層級'), 'Scene hierarchy');

  await i18n.setLanguage('ja');
  assert.equal(i18n.t('專案管理'), 'プロジェクト管理');

  await i18n.setLanguage('ko');
  assert.equal(i18n.t('專案管理'), '프로젝트 관리');

  await i18n.setLanguage('zh-TW');
  assert.equal(i18n.t('專案管理'), '專案管理');
  process.stdout.write('i18n tests passed\\n');
})().catch(error => {
  process.stderr.write(String(error.stack || error));
  process.exitCode = 1;
});
