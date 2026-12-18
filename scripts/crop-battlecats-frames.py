import json, math, subprocess
from pathlib import Path
from PIL import Image

ROOT=Path.cwd()
RAW=ROOT/"tmp"/"battlecats-animation-frames"
OUT=ROOT/"game-assets"/"battlecats"/"characters"
results=json.loads((ROOT/"tmp"/"battlecats-render-results.json").read_text(encoding="utf-8"))
valid=[r for r in results if r.get("frames") and not r.get("error")]
bychar={}
for row in valid:
    bychar.setdefault(row["slug"],[]).append(row)

for slug, rows in bychar.items():
    dirs=[RAW/slug/row["state"] for row in rows]
    bbox=None
    for folder in dirs:
        for fp in sorted(folder.glob("*.png")):
            im=Image.open(fp).convert("RGBA")
            b=im.getchannel("A").getbbox()
            if b:
                bbox=b if bbox is None else (min(bbox[0],b[0]),min(bbox[1],b[1]),max(bbox[2],b[2]),max(bbox[3],b[3]))
    if not bbox:
        print("Skip empty animation:",slug)
        continue
    pad=10
    left=max(0,bbox[0]-pad); top=max(0,bbox[1]-pad)
    right=min(512,bbox[2]+pad); bottom=min(512,bbox[3]+pad)
    width=right-left; height=bottom-top
    # Use one crop for all four action states so the PlumeCore object never changes aspect ratio.
    for row in rows:
        source=RAW/slug/row["state"]
        dest=OUT/slug/row["state"]+"_frames"
        dest.mkdir(parents=True,exist_ok=True)
        files=sorted(source.glob("*.png"))
        for n,fp in enumerate(files):
            im=Image.open(fp).convert("RGBA").crop((left,top,right,bottom))
            # Downscale oversized assets without altering the original proportions.
            if max(im.size)>320:
                scale=320/max(im.size)
                im=im.resize((max(1,round(im.width*scale)),max(1,round(im.height*scale))),Image.Resampling.LANCZOS)
            im.save(dest/(str(n).zfill(4)+".png"),optimize=True)
        gif=OUT/slug/(row["state"]+".gif")
        gif.parent.mkdir(parents=True,exist_ok=True)
        fps=max(1.0,float(row["fps"]))
        # Palette-aware GIF with transparency retained.
        pattern=str(dest/"%04d.png")
        cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-framerate",f"{fps:.6f}","-i",pattern,
             "-filter_complex","[0:v]split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=diff[p];[b][p]paletteuse=alpha_threshold=128",
             "-loop","0",str(gif)]
        subprocess.run(cmd,check=True)
        # Delete temporary frames after GIF is confirmed.
        if gif.stat().st_size < 100:
            raise RuntimeError(f"Invalid GIF generated: {gif}")
        for fp in dest.glob("*.png"): fp.unlink()
        dest.rmdir()
        row["output"]=str(gif.relative_to(ROOT)).replace("\\","/")
        row["bytes"]=gif.stat().st_size
        row["crop"]={"x":left,"y":top,"width":width,"height":height}
        print(row["name"],row["state"],gif.stat().st_size,"bytes")

manifest={
  "source":"https://battlecatsinfo.github.io/anim.html",
  "renderer":"battlecatsinfo/battlecats-animation-typescript (MIT-licensed renderer)",
  "fpsSource":30,
  "states":{"idle":"idle.gif","walk":"walk.gif","attack":"attack.gif","knockback":"knockback.gif"},
  "characters":bychar,
  "notes":["Character animation data and atlases are from BattleCatsInfo's public image repository.","Original character artwork and game assets remain the property of PONOS.","Fan project; not affiliated with or endorsed by PONOS."]
}
(OUT.parent/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
