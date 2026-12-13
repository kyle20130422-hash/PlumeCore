(async () => {
const assert=require('node:assert/strict');
const Assets=require('../js/asset-database.js');
const metadata=Assets.normalizeMetadata({id:'asset-1',name:'hero.png',type:'image',mime:'image/png',size:4});
assert.equal(metadata.id,'asset-1');
assert.equal(metadata.type,'image');
const bundle={format:'PlumeCoreAssetBundle',version:1,assets:[{metadata,data:'data:text/plain;base64,dGVzdA=='}]};
const rows=Assets.validateBundle(bundle);
assert.equal(rows.length,1);
assert.equal(rows[0].metadata.name,'hero.png');
const blob=Assets.dataUrlToBlob(rows[0].data);
assert.equal(await blob.text(),'test');
const dataUrl=await Assets.blobToDataUrl(blob);
assert.equal(await Assets.dataUrlToBlob(dataUrl).text(),'test');
assert.throws(()=>Assets.validateBundle({format:'wrong',version:1,assets:[]}));
assert.throws(()=>Assets.normalizeMetadata({name:'missing-id'}));
console.log('PASS: independent asset database metadata, portable bundle validation and binary/Data URL round trips.');
})().catch(error => { console.error(error); process.exitCode = 1; });
