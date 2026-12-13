/* PlumeCore Asset Database — reusable binary assets and portable asset bundles. */
(function(root,factory){
  const api=factory(root);
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.PlumeAssetDatabase=api;
})(typeof window!=='undefined'?window:globalThis,function(root){
  'use strict';
  const DB_NAME='PlumeCoreAssetLibrary',DB_VERSION=1,STORE='assets';
  let databasePromise=null;
  function normalizeMetadata(raw){
    if(!raw||typeof raw!=='object')throw new TypeError('資產中繼資料無效。');
    const id=String(raw.id||'').trim();
    if(!id)throw new Error('資產必須具有穩定 ID。');
    return {
      id,name:String(raw.name||id).slice(0,120),
      type:['image','audio','font','other'].includes(raw.type)?raw.type:'other',
      mime:String(raw.mime||'application/octet-stream').slice(0,120),
      size:Math.max(0,Number(raw.size)||0),
      updatedAt:String(raw.updatedAt||new Date().toISOString())
    };
  }
  function validateBundle(raw){
    const bundle=typeof raw==='string'?JSON.parse(raw):raw;
    if(!bundle||bundle.format!=='PlumeCoreAssetBundle'||Number(bundle.version)!==1||!Array.isArray(bundle.assets))throw new Error('不是有效的 PlumeCore 資產包。');
    if(bundle.assets.length>1000)throw new Error('單一資產包最多支援 1000 個資產。');
    const ids=new Set();
    return bundle.assets.map(row=>{
      const metadata=normalizeMetadata(row.metadata||row);
      if(ids.has(metadata.id))throw new Error('資產包包含重複 ID：'+metadata.id);
      ids.add(metadata.id);
      if(typeof row.data!=='string'||!row.data.startsWith('data:'))throw new Error('資產「'+metadata.name+'」缺少有效資料。');
      if(row.data.length>28*1024*1024)throw new Error('資產「'+metadata.name+'」超過資產包大小限制。');
      return {metadata,data:row.data};
    });
  }
  function dataUrlToBlob(value){
    const match=String(value||'').match(/^data:([^;,]*)(;base64)?,(.*)$/s);
    if(!match)throw new Error('資產資料不是有效的 Data URL。');
    const mime=match[1]||'application/octet-stream';
    if(match[2]){
      const binary=atob(match[3]),bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      return new Blob([bytes],{type:mime});
    }
    return new Blob([decodeURIComponent(match[3])],{type:mime});
  }
  async function blobToDataUrl(blob){
    const bytes=new Uint8Array(await blob.arrayBuffer());
    let binary='';
    const step=0x8000;
    for(let i=0;i<bytes.length;i+=step)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(bytes.length,i+step)));
    const base64=typeof btoa==='function'?btoa(binary):Buffer.from(bytes).toString('base64');
    return 'data:'+(blob.type||'application/octet-stream')+';base64,'+base64;
  }
  function openDatabase(){
    if(!root.indexedDB)return Promise.reject(new Error('此瀏覽器不支援資產 IndexedDB。'));
    if(!databasePromise){
      databasePromise=new Promise((resolve,reject)=>{
        let request;
        try{request=root.indexedDB.open(DB_NAME,DB_VERSION);}catch(error){databasePromise=null;reject(error);return;}
        request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'});};
        request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();databasePromise=null;};resolve(db);};
        request.onerror=()=>{databasePromise=null;reject(request.error||new Error('無法開啟資產資料庫。'));};
        request.onblocked=()=>{databasePromise=null;reject(new Error('資產資料庫正在更新，請關閉重複的編輯器分頁後再試。'));};
      });
      databasePromise.catch(()=>{});
    }
    return databasePromise;
  }
  async function transact(mode,operation){
    const db=await openDatabase();
    return new Promise((resolve,reject)=>{
      let result;
      const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
      let request;
      try{request=operation(store);}catch(error){reject(error);return;}
      if(request){request.onsuccess=()=>{result=request.result;};request.onerror=()=>reject(request.error||new Error('資產資料庫請求失敗。'));}
      tx.oncomplete=()=>resolve(result);
      tx.onerror=()=>reject(tx.error||new Error('資產資料庫作業失敗。'));
      tx.onabort=()=>reject(tx.error||new Error('資產資料庫作業已取消。'));
    });
  }
  async function put(id,blob,metadata={}){
    if(!(blob instanceof Blob))throw new TypeError('資產內容必須是 Blob 或 File。');
    const meta=normalizeMetadata(Object.assign({},metadata,{id:String(id),size:blob.size,mime:blob.type||metadata.mime}));
    await transact('readwrite',store=>store.put({...meta,blob}));
    return meta;
  }
  async function get(id){return (await transact('readonly',store=>store.get(String(id))))||null;}
  async function remove(id){await transact('readwrite',store=>store.delete(String(id)));return true;}
  async function list(){
    const rows=await transact('readonly',store=>store.getAll());
    return (rows||[]).map(({blob,...meta})=>meta);
  }
  async function clear(){await transact('readwrite',store=>store.clear());return true;}
  async function exportBundle(ids){
    const wanted=Array.isArray(ids)?new Set(ids.map(String)):null;
    const all=await transact('readonly',store=>store.getAll());
    const assets=[];
    for(const row of all||[]){
      if(wanted&&!wanted.has(String(row.id)))continue;
      assets.push({metadata:normalizeMetadata(row),data:await blobToDataUrl(row.blob)});
    }
    return new Blob([JSON.stringify({format:'PlumeCoreAssetBundle',version:1,createdAt:new Date().toISOString(),assets})],{type:'application/json'});
  }
  async function importBundle(input){
    const raw=typeof input==='string'?input:await input.text();
    const rows=validateBundle(raw),imported=[];
    for(const row of rows){
      imported.push(await put(row.metadata.id,dataUrlToBlob(row.data),row.metadata));
    }
    return imported;
  }
  return Object.freeze({normalizeMetadata,validateBundle,dataUrlToBlob,blobToDataUrl,openDatabase,put,get,remove,list,clear,exportBundle,importBundle});
});
