import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = process.cwd();
const rawRoot = path.join(root, "tmp", "battlecats-animation-frames");
const viewer = "https://battlecatsinfo.github.io/anim.html";
const chars = [
  { slug:"teacher-bun-bun", name:"噴噴老師", id:-25, form:0 },
  { slug:"cat", name:"貓咪", id:0, form:0 },
  { slug:"tank-cat", name:"坦克貓", id:1, form:0 },
  { slug:"battle-cat", name:"勇者貓", id:2, form:1 },
  { slug:"gross-cat", name:"筋肉美腿貓", id:3, form:2 },
  { slug:"lion-cat", name:"獅子貓", id:4, form:2 },
  { slug:"island-cat", name:"島貓", id:6, form:2 },
  { slug:"giant-cat", name:"巨人貓", id:8, form:1 },
  { slug:"bahamut-cat", name:"姆特貓", id:25, form:0 },
  { slug:"valkyrie-cat", name:"瓦爾基麗貓・聖", id:24, form:2 },
  { slug:"pirate-cat", name:"海賊貓", id:48, form:0 },
  { slug:"jurassic-cat", name:"侏羅貓", id:46, form:0 },
  { slug:"can-can-cat", name:"康康舞貓", id:32, form:2 },
  { slug:"sanada-yukimura", name:"真田幸村", id:71, form:0 },
  { slug:"balrog-cat", name:"鬼神喵魔", id:44, form:1 },
  { slug:"musashi-cat", name:"無雙劍神・宮本武藏", id:448, form:2 }
];
const states = [
  { key:"walk", mode:0 },
  { key:"idle", mode:1 },
  { key:"attack", mode:2 },
  { key:"knockback", mode:3 }
];
const maxFrames = 90;
const browser = await chromium.launch({ headless:true, args:["--no-sandbox","--disable-dev-shm-usage"] });
const results = [];
try {
  for (const char of chars) {
    const page = await browser.newPage({ viewport:{width:512,height:512}, deviceScaleFactor:1 });
    try {
      await page.addInitScript(() => {
        try { localStorage.setItem("engine", "Canvas2D"); } catch {}
        const original = CanvasRenderingContext2D.prototype.fillRect;
        CanvasRenderingContext2D.prototype.fillRect = function(...args) {
          if (Object.prototype.toString.call(this.fillStyle) === "[object CanvasGradient]") return;
          return original.apply(this, args);
        };
      });
      const u = new URL(viewer);
      u.searchParams.set("id", String(char.id));
      await page.goto(u.href, {waitUntil:"domcontentloaded", timeout:90000});
      await page.waitForFunction(() => {
        const loading=document.getElementById("loading");
        const canvas=document.getElementById("canvas");
        return loading && loading.hidden && canvas && canvas.width>0 && canvas.height>0;
      }, {timeout:90000});
      if (char.id >= 0 && char.form > 0) {
        await page.waitForFunction((form) => {
          const icon=document.querySelector('#icons img[data-i="'+form+'"]');
          return icon && !icon.hidden;
        }, char.form, {timeout:30000});
        await page.locator('#icons img[data-i="'+char.form+'"]').evaluate(el=>el.click());
        await page.waitForTimeout(120);
      }
      const engineValue = await page.locator("#engine").inputValue().catch(()=>"");
      if (engineValue !== "Canvas2D") {
        await page.locator("#engine").selectOption("Canvas2D").catch(()=>{});
        await page.waitForTimeout(150);
      }
      for (const state of states) {
        const selector = page.locator("#animtype");
        await selector.evaluate((el,mode)=>{
          el.selectedIndex=mode;
          el.dispatchEvent(new Event("input",{bubbles:true}));
        }, state.mode);
        await page.waitForTimeout(100);
        await page.locator("#pause").evaluate(el=>el.click());
        await page.waitForTimeout(30);
        const maximum = await page.locator("#range").evaluate(el=>Math.max(0,Number(el.max)||0));
        const stride = Math.max(1, Math.ceil((maximum+1)/maxFrames));
        const indices = [];
        for (let i=0;i<=maximum;i+=stride) indices.push(i);
        if (indices[indices.length-1]!==maximum) indices.push(maximum);
        const dir = path.join(rawRoot,char.slug,state.key);
        await fs.mkdir(dir,{recursive:true});
        let saved=0;
        for (const frame of indices) {
          const data = await page.locator("#range").evaluate((el,n)=>{
            el.value=String(n);
            el.dispatchEvent(new Event("input",{bubbles:true}));
            const canvas=document.getElementById("canvas");
            return canvas.toDataURL("image/png").split(",")[1];
          },frame);
          await fs.writeFile(path.join(dir,String(saved).padStart(4,"0")+".png"),Buffer.from(data,"base64"));
          saved++;
        }
        results.push({slug:char.slug,name:char.name,id:char.id,form:char.form,state:state.key,mode:state.mode,maxFrame:maximum,stride,fps:30/stride,frames:saved});
        console.log(char.name,state.key,"frames",saved,"range",maximum);
        await page.locator("#pause").evaluate(el=>el.click());
      }
    } catch (error) {
      console.error("Character failed:",char.name,error?.stack||error);
      results.push({slug:char.slug,name:char.name,id:char.id,form:char.form,error:String(error)});
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
await fs.mkdir(path.join(root,"game-assets","battlecats"),{recursive:true});
await fs.writeFile(path.join(root,"tmp","battlecats-render-results.json"),JSON.stringify(results,null,2));
const okay=results.filter(x=>x.frames);
if (okay.length < 16) {
  console.error("Animation export incomplete:",okay.length,"of",chars.length*states.length,"state clips.");
}
if (okay.length === 0) throw new Error("No Battle Cats animation clips could be rendered.");

// Workflow source marker: built from the PlumeCore Battle Cats asset pipeline.
