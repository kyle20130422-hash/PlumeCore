/* PlumeCore Battle Cats Animation Adapter
 * Animation parsing/rendering adapted from battlecatsinfo/battlecats-animation-typescript.
 * Renderer source is MIT licensed. Battle Cats character artwork/data are not redistributed here;
 * they are requested at runtime from the public BattleCatsInfo image repository.
 */
(function (root) {
  'use strict';
  const DATA_ROOT = 'https://raw.githubusercontent.com/battlecatsinfo/img/master';
  const cache = new Map();
  let assetManifest = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const int = value => {
    const n = parseInt(String(value == null ? '' : value).trim(), 10);
    return Number.isFinite(n) ? n : 0;
  };
  const lineReader = text => {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    let index = 0;
    return {
      next() { return index < lines.length ? lines[index++] : null; },
      skip() { index++; }
    };
  };
  const readIntLine = r => int(r.next());
  const vector = (x=0,y=0) => ({x,y});
  const mul = (a,b) => vector(a.x*b.x,a.y*b.y);
  const times = (a,n) => vector(a.x*n,a.y*n);
  const plus = (a,b) => vector(a.x+b.x,a.y+b.y);

  function parseImgCut(text) {
    const r = lineReader(text);
    r.skip(); r.skip();
    const name = String(r.next() || '').trim();
    const count = Math.max(0, Math.min(10000, readIntLine(r)));
    const cuts = [];
    for (let i=0;i<count;i++) {
      const fields = String(r.next() || '0,0,1,1').trim().split(',');
      cuts.push(fields.slice(0,4).map(int));
    }
    return {name,cuts};
  }

  function parseModel(text) {
    const r = lineReader(text);
    r.skip(); r.skip();
    const count = Math.max(0, Math.min(5000, readIntLine(r)));
    const parts = [];
    for (let i=0;i<count;i++) {
      const fields = String(r.next() || '').trim().split(',');
      const row = new Array(13);
      for (let j=0;j<13;j++) row[j] = int(fields[j]);
      parts.push(row);
    }
    const ints = String(r.next() || '').trim().split(',').slice(0,3).map(int);
    while (ints.length < 3) ints.push(1000);
    const confCount = Math.max(0,Math.min(5000,readIntLine(r)));
    const confs = [];
    for (let i=0;i<confCount;i++) {
      const fields = String(r.next() || '').trim().split(',');
      const row = new Array(6);
      for (let j=0;j<6;j++) row[j] = int(fields[j]);
      confs.push(row);
    }
    return {parts,ints,confs};
  }

  function parseAnimation(text) {
    const r = lineReader(text);
    r.skip(); r.skip();
    const count = Math.max(0,Math.min(10000,readIntLine(r)));
    const parts = [];
    for (let i=0;i<count;i++) {
      const header = String(r.next() || '').trim().split(',');
      const modelID = int(header[0]), modificationType = int(header[1]), loop = int(header[2]);
      const moveCount = Math.max(0,Math.min(100000,readIntLine(r)));
      const moves = [];
      for (let j=0;j<moveCount;j++) {
        const fields = String(r.next() || '').trim().split(',').map(int);
        moves.push({frame:fields[0]||0,change:modificationType===2 && fields[1]<0?0:(fields[1]||0),easeType:fields[2]||0,easePower:fields[3]||0});
      }
      let offset = 0;
      if (moves.length && (moves[0].frame < 0 || loop !== 1)) offset -= moves[0].frame;
      moves.forEach(move => move.frame += offset);
      const first = moves.length ? moves[0].frame : 0;
      const last = moves.length ? moves[moves.length-1].frame : 0;
      parts.push({modelID,modificationType,loop,moves,offset,first,last});
    }
    const max = Math.max(1,...parts.map(p => p.loop !== -1 ? (p.loop > 1 ? p.first+(p.last-p.first)*p.loop-p.offset : p.last-p.offset) : p.last-Math.min(p.offset,0)));
    return {parts,max};
  }

  class AnimationPart {
    constructor(model,args,index,all) {
      this.model=model; this.args=args; this.index=index; this.all=all;
      this.parent=null; this.id=0; this.img=-1; this.zOrder=0;
      this.pos=vector(); this.pivot=vector(); this.scale=vector(1,1);
      this.angle=0; this.opacity=0; this.glow=0; this.hf=1; this.vf=1;
      this.extendX=0; this.extendY=0; this.extType=0; this.gsca=1;
    }
    setValue() {
      if (this.args[0] >= this.all.length) this.args[0]=0;
      this.parent=this.args[0] <= -1 ? null : this.all[this.args[0]];
      this.id=this.args[1]; this.img=this.args[2];
      this.zOrder=this.args[3]*this.all.length+this.index;
      this.pos=vector(this.args[4],this.args[5]);
      this.pivot=vector(this.args[6],this.args[7]);
      this.scale=vector(this.args[8],this.args[9]);
      this.angle=this.args[10]; this.opacity=this.args[11]; this.glow=this.args[12];
      this.gsca=this.model.ints[0]; this.hf=1; this.vf=1;
      this.extendX=0; this.extendY=0; this.extType=0;
    }
    alter(type,value) {
      switch(type) {
        case 0: this.parent=(value>=0&&value<this.all.length&&value!==this.index)?this.all[Math.floor(value)]:this.all[0]; break;
        case 1: this.id=Math.floor(value); break;
        case 2: this.img=Math.floor(value); break;
        case 3: this.zOrder=Math.floor(value*this.all.length+this.index); break;
        case 4: this.pos.x=this.args[4]+value; break;
        case 5: this.pos.y=this.args[5]+value; break;
        case 6: this.pivot.x=this.args[6]+value; break;
        case 7: this.pivot.y=this.args[7]+value; break;
        case 8: this.scale=vector(this.args[8]*value/this.model.ints[0],this.args[9]*value/this.model.ints[0]); break;
        case 9: this.scale.x=this.args[8]*value/this.model.ints[0]; break;
        case 10: this.scale.y=this.args[9]*value/this.model.ints[0]; break;
        case 11: this.angle=this.args[10]+value; break;
        case 12: this.opacity=value*this.args[11]/this.model.ints[2]; break;
        case 13: this.hf=value===0?1:-1; break;
        case 14: this.vf=value===0?1:-1; break;
        case 50: this.extendX=value; this.extType=0; break;
        case 51: this.extendX=value; this.extType=1; break;
        case 52: this.extendY=value; this.extType=0; break;
        case 53: this.gsca=value; break;
      }
    }
    getSize() {
      const mi=1/this.model.ints[0];
      const factor=this.gsca*mi*mi;
      if (!this.parent) return times(this.scale,factor);
      return mul(mul(this.parent.getSize(),this.scale),vector(factor,factor));
    }
    opacityValue() {
      if (this.opacity===0) return 0;
      if (this.parent) return this.parent.opacityValue()*this.opacity/this.model.ints[2];
      return this.opacity/this.model.ints[2];
    }
    getBaseSize(parent) {
      const mi=1/this.model.ints[0];
      if (this.model.confs.length>0) {
        if (parent) {
          if (this.parent) {
            const parentSize=this.parent.getBaseSize(true);
            const sign=vector(Math.sign(this.model.parts[this.index][8]),Math.sign(this.model.parts[this.index][9]));
            return mul(parentSize,sign);
          }
          return vector(Math.sign(this.model.parts[this.index][8]),Math.sign(this.model.parts[this.index][9]));
        }
        const conf=this.model.confs[0];
        if (conf[0]===-1) return vector(this.model.parts[0][8]*mi,this.model.parts[0][9]*mi);
        if (conf[0]===this.index) return vector(this.model.parts[conf[0]][8]*mi,this.model.parts[conf[0]][9]*mi);
        const base=this.all[conf[0]] ? this.all[conf[0]].getBaseSize(true) : vector(1,1);
        return mul(base,vector(this.model.parts[conf[0]][8]*mi,this.model.parts[conf[0]][9]*mi));
      }
      return vector(1,1);
    }
    transform(ctx,base) {
      if (this.parent) this.parent.transform(ctx,base);
      if (this.all[0]!==this) {
        const parentSize=this.parent ? this.parent.getSize() : vector(1,1);
        const scaled=mul(mul(parentSize,base),this.pos);
        ctx.translate(scaled.x,scaled.y);
        ctx.scale(this.hf,this.vf);
      } else {
        if (this.model.confs.length>0) {
          const conf=this.model.confs[0];
          const p=mul(mul(this.getBaseSize(false),vector(conf[2],conf[3])),base);
          ctx.translate(-p.x,-p.y);
        }
        const p=mul(mul(this.getSize(),base),this.pivot);
        ctx.translate(p.x,p.y);
      }
      if (this.angle!==0) ctx.rotate(Math.PI*2*this.angle/this.model.ints[1]);
    }
    draw(ctx,atlas,cuts,base) {
      const opacity=this.opacityValue();
      if (this.img<0 || this.id<0 || opacity<0.10001 || !cuts[this.img]) return;
      const cut=cuts[this.img];
      if (!cut || cut[2]<=0 || cut[3]<=0) return;
      const original=ctx.globalCompositeOperation;
      const alpha=ctx.globalAlpha;
      ctx.save();
      ctx.globalAlpha=alpha*clamp(opacity,0,1);
      if (this.glow===1) ctx.globalCompositeOperation='lighter';
      else if (this.glow===2) ctx.globalCompositeOperation='multiply';
      this.transform(ctx,base);
      const size=this.getSize();
      const pivot=mul(mul(this.pivot,size),base);
      const width=cut[2]*size.x*base.x;
      const height=cut[3]*size.y*base.y;
      const rawExtendX=Math.max(0,this.extendX/this.model.ints[0]);
      const rawExtendY=Math.max(0,this.extendY/this.model.ints[0]);
      const totalX=this.extType===1 ? Math.max(1,rawExtendX) : (rawExtendX>0?rawExtendX:1);
      const totalY=this.extType===1 ? 1 : (rawExtendY>0?rawExtendY:1);
      try {
        for(let row=0;row<Math.ceil(totalY);row++) {
          const fy=Math.min(1,totalY-row);
          for(let col=0;col<Math.ceil(totalX);col++) {
            const fx=Math.min(1,totalX-col);
            let sourceCut=cut;
            if (this.extType===1) {
              const variantIndex=col<Math.floor(totalX) ? 3+((this.index+col)%3) : 3;
              sourceCut=cuts[variantIndex] || cut;
            }
            const sourceX=Math.max(0,Math.min(sourceCut[0],atlas.naturalWidth-1));
            const sourceY=Math.max(0,Math.min(sourceCut[1],atlas.naturalHeight-1));
            const sourceW=Math.max(1,Math.min(sourceCut[2],atlas.naturalWidth-sourceX));
            const sourceH=Math.max(1,Math.min(sourceCut[3],atlas.naturalHeight-sourceY));
            ctx.drawImage(atlas,sourceX,sourceY,sourceW*fx,sourceH*fy,
              -pivot.x+col*width,-pivot.y+row*height,width*fx,height*fy);
          }
        }
      } catch (_) {}
      ctx.restore();
      ctx.globalCompositeOperation=original;
    }
  }

  function easePolynomial(moves,index,frame) {
    let low=index,high=index;
    for (let j=index-1;j>=0;j--) {
      if (moves[j].easeType===3) low=j;
      else break;
    }
    for (let j=index+1;j<moves.length;j++) {
      high=j;
      if (moves[j].easeType!==3) break;
    }
    let sum=0;
    for (let j=low;j<=high;j++) {
      let value=moves[j].change*4096;
      for (let k=low;k<=high;k++) {
        if (j!==k) value*=(frame-moves[k].frame)/(moves[j].frame-moves[k].frame);
      }
      sum+=value;
    }
    return Math.floor(sum/4096);
  }

  function updateAnimation(animation,frame,parts,rotate) {
    if (rotate) frame=frame%(animation.max+1);
    if (frame===0) parts.forEach(part=>part.setValue());
    for (const animPart of animation.parts) {
      const moves=animPart.moves, n=moves.length;
      if (!n) continue;
      const loop=animPart.loop, smax=animPart.last, first=animPart.first, loopLength=smax-first;
      const prot=rotate || loop===-1;
      const modulus=loop===-1?smax:animation.max+1;
      let f=prot ? (modulus===0?0:(frame+animPart.offset)%modulus) : frame+animPart.offset;
      if (loop>0 && loopLength!==0) {
        if (f>first+loop*loopLength) {
          parts[animPart.modelID]?.alter(animPart.modificationType,moves[n-1].change);
          continue;
        }
        if (f>first && f<first+loop*loopLength) f=first+(f-first)%loopLength;
        else if (f>=first+loop*loopLength) f=smax;
      }
      const part=parts[animPart.modelID];
      if (!part) continue;
      let handled=false;
      for (let i=0;i<n;i++) {
        const move=moves[i];
        if (f===move.frame) { part.alter(animPart.modificationType,move.change); handled=true; break; }
        if (i<n-1 && f>move.frame && f<moves[i+1].frame) {
          if (animPart.modificationType>1) {
            const next=moves[i+1], f0=move.frame, f1=next.frame;
            const realFrame=f1-f0===1 ? Math.trunc(f) : f;
            let t=(realFrame-f0)/(f1-f0);
            if (move.easeType===1 || animPart.modificationType===13 || animPart.modificationType===14) t=0;
            else if (move.easeType===2) {
              if (move.easePower>=0) t=1-Math.sqrt(1-Math.pow(t,move.easePower));
              else t=Math.sqrt(1-Math.pow(1-t,-move.easePower));
            } else if (move.easeType===3) {
              part.alter(animPart.modificationType,easePolynomial(moves,i,realFrame));
              handled=true;
              break;
            } else if (move.easeType===4) {
              if (move.easePower>0) t=1-Math.cos(t*Math.PI/2);
              else if (move.easePower<0) t=Math.sin(t*Math.PI/2);
              else t=(1-Math.cos(t*Math.PI))/2;
            }
            let value=(next.change-move.change)*t+move.change;
            if (animPart.modificationType===2 && next.change-move.change<0) value=Math.ceil(value);
            part.alter(animPart.modificationType,Math.floor(value));
          } else if (animPart.modificationType===0) part.alter(animPart.modificationType,move.change);
          handled=true; break;
        }
      }
      if (!handled && f>moves[n-1].frame) part.alter(animPart.modificationType,moves[n-1].change);
    }
  }

  function parseCharacter(data,atlas) {
    const cut=parseImgCut(data[0]);
    const model=parseModel(data[1]);
    const animations=data.slice(2).map(parseAnimation);
    const parts=model.parts.map((args,index,all)=>null);
    const liveParts=[];
    for (let i=0;i<model.parts.length;i++) liveParts.push(new AnimationPart(model,model.parts[i],i,liveParts));
    return {cut,model,animations,parts:liveParts,atlas,frame:-1,mode:-1};
  }

  async function fetchJson(url) {
    const response=await fetch(url,{mode:'cors',cache:'force-cache'});
    if (!response.ok) throw new Error('動畫資料讀取失敗：HTTP '+response.status);
    return response.json();
  }
  function loadImage(url) {
    return new Promise((resolve,reject)=>{
      const image=new Image();
      image.crossOrigin='anonymous';
      image.onload=()=>resolve(image);
      image.onerror=()=>reject(new Error('角色圖集載入失敗：'+url));
      image.src=url;
    });
  }
  async function loadForm(config) {
    const formIndex=config.type==='enemy'?0:(config.form||0);
    const embeddedKey=config.type+':'+config.id+':'+formIndex;
    const embedded=assetManifest && assetManifest[embeddedKey];
    let data, atlas;
    if (embedded && Array.isArray(embedded.descriptor) && typeof embedded.atlasData==='string' && embedded.atlasData.startsWith('data:image/')) {
      data=embedded.descriptor;
      atlas=await loadImage(embedded.atlasData);
    } else {
      const folder=config.type==='enemy'?'e':'u';
      const descriptor=await fetchJson(DATA_ROOT+'/'+folder+'/'+config.id+'/a');
      let imageUrl;
      if (config.type==='enemy') {
        data=descriptor;
        imageUrl=DATA_ROOT+'/e/'+config.id+'/c.png';
      } else {
        data=descriptor[config.form||0];
        imageUrl=DATA_ROOT+'/u/'+config.id+'/c'+(config.form||0)+'.png';
      }
      atlas=await loadImage(imageUrl);
    }
    if (!Array.isArray(data) || data.length<3) throw new Error('找不到此角色的動畫資料：'+config.type+'/'+config.id+'/'+(config.form||0));
    return parseCharacter(data,atlas);
  }
  function normalizeConfig(raw) {
    if (!raw || typeof raw!=='object') return null;
    const type=raw.type==='enemy'?'enemy':'unit';
    const id=Math.max(0,Math.floor(Number(raw.id)||0));
    const form=Math.max(0,Math.floor(Number(raw.form)||0));
    const variants={};
    if (raw.variants && typeof raw.variants==='object') {
      for (const [name,value] of Object.entries(raw.variants)) {
        if (!value || typeof value!=='object') continue;
        variants[name]={type:value.type==='enemy'?'enemy':'unit',id:Math.max(0,Math.floor(Number(value.id)||0)),form:Math.max(0,Math.floor(Number(value.form)||0)),direction:Number(value.direction)<0?-1:1};
      }
    }
    const direction=Number(raw.direction)<0?-1:1;
    return {type,id,form,direction,variants};
  }
  function configForObject(obj) {
    const base=obj.battleCatsAnimation;
    if (!base) return null;
    const formName=obj._pcBunGame && obj._pcBunGame.form;
    return (formName && base.variants && base.variants[formName])
      ? {...base.variants[formName],variants:null}
      : base;
  }
  function modeForKey(key) {
    if (key==='__PC_STATE_WALK__') return 0;
    if (key==='__PC_STATE_ATTACK__') return 2;
    if (key==='__PC_STATE_KNOCKBACK__') return 3;
    return 1;
  }
  function draw(ctx,obj,x,y,stateKey) {
    const config=configForObject(obj);
    if (!config) return false;
    let mode=modeForKey(stateKey);
    const key=config.type+':'+config.id+':'+config.form;
    let state=obj._pcBattleCatsAnimation;
    if (!state || state.key!==key) {
      state={key,mode:-1,startedAt:performance.now(),form:null,loading:true,baseWidth:Number(obj.width)||64,baseHeight:Number(obj.height)||64};
      obj._pcBattleCatsAnimation=state;
      let promise=cache.get(key);
      if (!promise) {
        promise=loadForm(config).catch(error=>{cache.delete(key);throw error;});
        cache.set(key,promise);
      }
      promise.then(form=>{state.form=form;state.loading=false;state.mode=-1;state.startedAt=performance.now();})
        .catch(error=>{state.error=String(error && error.message || error);state.loading=false;});
      return false;
    }
    if (!state.form) return false;
    const now=performance.now();
    const previousMode=state.mode;
    if (mode===1 && (previousMode===2 || previousMode===3) && state.form.animations[previousMode]) {
      const previousDuration=state.form.animations[previousMode].max/30;
      if ((now-state.startedAt)/1000 < previousDuration) mode=previousMode;
    }
    if (state.mode!==mode) { state.mode=mode; state.startedAt=now; }
    const anim=state.form.animations[mode] || state.form.animations[1] || state.form.animations[0];
    if (!anim) return false;
    const elapsed=Math.max(0,(now-state.startedAt)/1000);
    const frame=elapsed*30;
    const baseScale=Math.max(0.12,Math.min(state.baseWidth/115,state.baseHeight/150));
    const direction=Number(obj._pcFacing)||Number(obj._pcBunGame?.facing)||Number(obj._pcEnemyAnim?.facing)||Number(config.direction)||1;
    ctx.save();
    ctx.translate(x+state.baseWidth/2,y+state.baseHeight*0.44);
    ctx.scale(baseScale*(direction<0?-1:1),baseScale);
    updateAnimation(anim,frame,state.form.parts,mode===2 || mode===4 || mode===5 || mode===7 || mode===8);
    state.form.parts.slice().sort((a,b)=>a.zOrder-b.zOrder).forEach(part=>part.draw(ctx,state.form.atlas,state.form.cut.cuts,{x:1,y:1}));
    ctx.restore();
    return true;
  }

  root.PlumeBattleCatsAnimation={
    normalize:normalizeConfig,
    draw,
    setAssetManifest(manifest) {
      assetManifest = manifest && typeof manifest==='object' && !Array.isArray(manifest) ? manifest : null;
      cache.clear();
    },
    getAssetManifest() { return assetManifest; },
    clear(obj) { if (obj) delete obj._pcBattleCatsAnimation; },
    source:DATA_ROOT
  };
})(window);
