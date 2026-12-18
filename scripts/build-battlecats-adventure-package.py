#!/usr/bin/env python3
"""Build an offline-capable PlumeCore project package with Battle Cats image assets."""
from __future__ import annotations

import base64
import json
import os
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path("dist/噴噴大冒險_素材與左上角UI_專案")
ASSET_ROOT = ROOT / "assets"
UNIT_IDS = [0, 1, 2, 3, 4, 6, 8, 25, 24, 48, 46, 32, 71, 44, 448]
ENEMY_IDS = [24, 49, 50, 406, 211, 714]
BACKGROUND_URLS = {
    "Bg000": "https://static.wikia.nocookie.net/battle-cats/images/1/14/Bg000.png/revision/latest/scale-to-width-down/770?cb=20160217191222",
    "Bg001": "https://static.wikia.nocookie.net/battle-cats/images/c/cc/Bg001.png/revision/latest/scale-to-width-down/770?cb=20160217191329",
    "Bg006": "https://static.wikia.nocookie.net/battle-cats/images/c/ca/Bg006.png/revision/latest/scale-to-width-down/770?cb=20160217191746",
}
RAW = "https://raw.githubusercontent.com/battlecatsinfo/img/master"
USER_AGENT = "Mozilla/5.0 (compatible; PlumeCoreBattleCatsAssetBuilder/1.0)"

def download(url: str, expect_png: bool = False) -> bytes:
    last_error = None
    for attempt in range(5):
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": USER_AGENT,
                "Accept": "image/png,image/*;q=0.9,*/*;q=0.8",
                "Referer": "https://battle-cats.fandom.com/",
            })
            with urllib.request.urlopen(request, timeout=45) as response:
                data = response.read()
            if not data:
                raise RuntimeError("empty response")
            if expect_png and not data.startswith(b"\x89PNG\r\n\x1a\n"):
                raise RuntimeError(f"response is not a PNG (first bytes: {data[:16].hex()}, preview: {data[:100].decode('utf-8', errors='replace').replace(chr(10), ' ')})")
            return data
        except Exception as error:
            last_error = error
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"download failed: {url} ({last_error})")

def save_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

def image_mime(data: bytes) -> str:
    if data.startswith(bytes([137]) + b"PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(bytes([255, 216, 255])):
        return "image/jpeg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    raise RuntimeError(f"unsupported image format: {data[:16].hex()}")

def image_extension(data: bytes) -> str:
    return {"image/png":"png","image/webp":"webp","image/jpeg":"jpg","image/gif":"gif"}[image_mime(data)]

def data_url(data: bytes, mime: str | None = None) -> str:
    actual_mime = mime or image_mime(data)
    return f"data:{actual_mime};base64," + base64.b64encode(data).decode("ascii")

def common_object(object_id, name, node_type, x=0, y=0, width=40, height=40, **extra):
    result = {
        "id": object_id, "parentId": None, "name": name, "nodeType": node_type,
        "x": x, "y": y, "width": width, "height": height, "color": "#47a3ff",
        "visible": True, "locked": False, "isGlobal": False, "renderLayer": 0,
        "scriptText": "", "commandText": ""
    }
    result.update(extra)
    return result

def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    (ASSET_ROOT / "battlecats" / "units").mkdir(parents=True, exist_ok=True)
    (ASSET_ROOT / "battlecats" / "enemies").mkdir(parents=True, exist_ok=True)
    (ASSET_ROOT / "backgrounds").mkdir(parents=True, exist_ok=True)

    embedded_assets = {}
    all_unit_forms = {}

    # Preserve every unit form as real PNG files in the ZIP. The first form of
    # each unit is also embedded in the project JSON for reliable offline import.
    for unit_id in UNIT_IDS:
        descriptor_bytes = download(f"{RAW}/u/{unit_id}/a")
        descriptor = json.loads(descriptor_bytes.decode("utf-8"))
        if not isinstance(descriptor, list) or len(descriptor) < 3:
            raise RuntimeError(f"invalid unit descriptor: {unit_id}")
        all_unit_forms[str(unit_id)] = len(descriptor)
        for form in range(min(3, len(descriptor))):
            image_bytes = download(f"{RAW}/u/{unit_id}/c{form}.png", expect_png=True)
            folder = ASSET_ROOT / "battlecats" / "units" / str(unit_id) / f"form-{form}"
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "atlas.png").write_bytes(image_bytes)
            save_json(folder / "animation.json", descriptor[form])
            if form == 0:
                embedded_assets[f"unit:{unit_id}:0"] = {
                    "descriptor": descriptor[form],
                    "atlasData": data_url(image_bytes)
                }

    # All requested Bun Bun variants are packaged, including the playable base form.
    for enemy_id in ENEMY_IDS:
        descriptor_bytes = download(f"{RAW}/e/{enemy_id}/a")
        descriptor = json.loads(descriptor_bytes.decode("utf-8"))
        if not isinstance(descriptor, list) or len(descriptor) < 3:
            raise RuntimeError(f"invalid enemy descriptor: {enemy_id}")
        image_bytes = download(f"{RAW}/e/{enemy_id}/c.png", expect_png=True)
        folder = ASSET_ROOT / "battlecats" / "enemies" / str(enemy_id)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "atlas.png").write_bytes(image_bytes)
        save_json(folder / "animation.json", descriptor)
        embedded_assets[f"enemy:{enemy_id}:0"] = {
            "descriptor": descriptor,
            "atlasData": data_url(image_bytes)
        }

    # Original Battle Cats stage background PNGs are included locally.
    background_data = {}
    for base_name, url in BACKGROUND_URLS.items():
        image_bytes = download(url)
        extension = image_extension(image_bytes)
        filename = f"{base_name}.{extension}"
        (ASSET_ROOT / "backgrounds" / filename).write_bytes(image_bytes)
        background_data[base_name] = data_url(image_bytes)

    objects = []
    # Stage background. It is a world sprite; UI elements below are screen-space.
    objects.append(common_object(
        "stage-background", "貓戰原作背景 BG000", "shape_sprite",
        0, 0, 2200, 340, srcData=background_data["Bg000"],
        renderLayer=-1000, isGlobal=False
    ))
    objects.append(common_object(
        "ground", "草地地面", "rect", 0, 300, 2600, 40,
        color="#61482f", renderLayer=-20
    ))
    objects.append(common_object(
        "ground-collider", "地面碰撞", "wall_collider",
        parentId="ground", renderLayer=-19
    ))

    # Player: Teacher Bun Bun (enemy #24), with movement/jump/HP components.
    player = common_object(
        "player-bunbun", "玩家：噴噴老師", "rect",
        110, 142, 126, 150, color="#ffffff", objectType="Player",
        renderLayer=10,
        battleCatsAnimation={
            "type": "enemy", "id": 24, "form": 0, "direction": 1,
            "variants": {
                "red": {"type": "enemy", "id": 49, "form": 0, "direction": 1},
                "black": {"type": "enemy", "id": 50, "form": 0, "direction": 1},
                "parasite": {"type": "enemy", "id": 211, "form": 0, "direction": 1},
                "relic": {"type": "enemy", "id": 406, "form": 0, "direction": 1},
                "beast": {"type": "enemy", "id": 714, "form": 0, "direction": 1}
            }
        }
    )
    objects.append(player)
    objects.extend([
        common_object("player-wasd", "WASD 移動", "wasd", parentId="player-bunbun", speed=185, moveLeft="A", moveRight="D", moveUp="W", moveDown="S"),
        common_object("player-gravity", "重力", "gravity", parentId="player-bunbun", gravity=700),
        common_object("player-jump", "跳躍", "jump", parentId="player-bunbun", jumpForce=370, jumpKeys="Space,W,ArrowUp"),
        common_object("player-collider", "玩家碰撞箱", "wall_collider", parentId="player-bunbun"),
        common_object("player-life", "玩家生命值", "life", parentId="player-bunbun", maxHP=1000, currentHP=1000)
    ])

    # Place the fifteen Battle Cats unit sprites along the first stretch of the world.
    # This makes the included cat atlases visible immediately rather than leaving them
    # only as unused files in the ZIP.
    for index, unit_id in enumerate(UNIT_IDS):
        objects.append(common_object(
            f"cat-unit-{unit_id}", f"貓咪角色素材 #{unit_id}", "rect",
            430 + index * 126, 222, 72, 72, color="#ffffff",
            renderLayer=5,
            battleCatsAnimation={"type": "unit", "id": unit_id, "form": 0, "direction": -1}
        ))

    # Evolution/reference forms are also visible near the far side of the test map.
    for index, enemy_id in enumerate([49, 50, 211, 406, 714]):
        objects.append(common_object(
            f"bunbun-form-{enemy_id}", f"噴噴進化型態 #{enemy_id}", "rect",
            2050 + index * 112, 210, 82, 88, color="#ffffff",
            renderLayer=6,
            battleCatsAnimation={"type": "enemy", "id": enemy_id, "form": 0, "direction": -1}
        ))

    # Screen-space UI: the UI Canvas and every child use the top-left anchor.
    objects.append(common_object(
        "ui-root", "遊戲 UI 畫布", "ui_canvas",
        0, 0, 520, 340,
        designWidth=520, designHeight=340, inputEnabled=True,
        visible=True, isGlobal=True, renderLayer=10000
    ))
    objects.append(common_object(
        "ui-status-panel", "左上角狀態面板", "ui_panel",
        14, 14, 240, 94, parentId="ui-root",
        backgroundColor="#111a24", borderColor="#8ca6b5",
        borderWidth=2, radius=8, opacity=0.9,
        anchor="top-left", zIndex=0, isGlobal=True, renderLayer=10001
    ))
    objects.append(common_object(
        "ui-title", "遊戲標題", "ui_text",
        12, 8, 216, 22, parentId="ui-status-panel",
        text="噴噴大冒險", fontSize=17, color="#ffffff",
        wrapText=False, align="left", anchor="top-left",
        opacity=1, zIndex=10, isGlobal=True, renderLayer=10002
    ))
    objects.append(common_object(
        "ui-player-name", "角色名稱", "ui_text",
        12, 32, 216, 20, parentId="ui-status-panel",
        text="玩家：噴噴老師", fontSize=13, color="#e4edf3",
        wrapText=False, align="left", anchor="top-left",
        opacity=1, zIndex=11, isGlobal=True, renderLayer=10002
    ))
    objects.append(common_object(
        "ui-hp", "玩家血條", "ui_health_bar",
        12, 58, 216, 19, parentId="ui-status-panel",
        label="HP", targetName="玩家：噴噴老師",
        value=1000, maxValue=1000, showText=True,
        fillColor="#d94c45", backgroundColor="#3a444b",
        borderColor="#e7e7e7", borderWidth=1, radius=4,
        anchor="top-left", zIndex=12, isGlobal=True, renderLayer=10002
    ))
    objects.append(common_object(
        "ui-money", "金錢顯示", "ui_text",
        12, 78, 216, 18, parentId="ui-status-panel",
        text="金錢：0", fontSize=13, color="#ffd36a",
        wrapText=False, align="left", anchor="top-left",
        opacity=1, zIndex=13, isGlobal=True, renderLayer=10002
    ))

    project = {
        "name": "噴噴大冒險｜原作素材版",
        "engineType": "2d",
        "version": "12.6.18",
        "activeRoomId": "room-1",
        "rooms": [],
        "battleCatsAssets": embedded_assets,
        "objects": objects,
        "renderSettings": {},
        "cameraSettings": {"editorZoom": 1, "gameZoom": 1},
        "actionMap": {},
        "postProcessSettings": {"enabled": False, "intensity": 1, "effects": []}
    }
    project_path = ROOT / "噴噴大冒險.json"
    save_json(project_path, project)

    readme = """噴噴大冒險｜原作素材版
=========================

這個 ZIP 內含：
- 噴噴大冒險.json：可直接從 PlumeCore「開啟專案（JSON）」載入。
- assets/battlecats/units：15 個貓咪角色、各自最多三個型態的動畫資料與 PNG 圖集。
- assets/battlecats/enemies：噴噴老師及五種進化／特殊型態的動畫資料與 PNG 圖集。
- assets/backgrounds：貓戰原作 BG000、BG001、BG006 背景圖（依來源 CDN 格式保存 PNG／WebP）。
- JSON 同時內嵌目前角色動畫所需的圖集，載入時不必依賴 ZIP 資料夾路徑或即時網路。

載入方式：
1. 先將整個 ZIP 解壓縮。
2. 打開 PlumeCore 引擎工作區。
3. 按「開啟專案（JSON）」並選擇「噴噴大冒險.json」。
4. 按 Play。玩家噴噴老師使用 A/D 移動、W/空白鍵跳躍。
5. 左上角狀態面板固定於遊戲畫面，不會跟著攝影機移動。

目前這是一份角色／背景素材整合測試專案：已放入角色外觀、地圖背景及左上角 UI；金錢數字仍是展示欄位，完整戰鬥掉落與升級系統尚未接上。

素材與授權說明：
- 角色動畫資料和 PNG 圖集來源：BattleCatsInfo 公開圖片資料庫（battlecatsinfo/img）。
- 動畫解析器改編自 battlecatsinfo/battlecats-animation-typescript（MIT）。
- BG000、BG001、BG006 來源為 Battle Cats Wiki 的原作背景圖。
- 《貓咪大戰爭》角色、背景、美術與相關遊戲資料仍屬 PONOS 及其權利人；本專案是非官方粉絲工具／測試，不代表 PONOS 官方授權或背書。
"""
    (ROOT / "使用說明.txt").write_text(readme, encoding="utf-8")

    # A small manifest helps locate the real PNG files without opening the project JSON.
    save_json(ROOT / "assets" / "battlecats" / "asset-index.json", {
        "source": "https://github.com/battlecatsinfo/img",
        "unitIds": UNIT_IDS,
        "unitForms": all_unit_forms,
        "enemyIds": ENEMY_IDS,
        "backgrounds": [p.name for p in (ASSET_ROOT / "backgrounds").glob("*")],
        "embeddedInProject": sorted(embedded_assets.keys())
    })

    zip_path = Path("dist/噴噴大冒險_素材與左上角UI_專案.zip")
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=8) as archive:
        for file in ROOT.rglob("*"):
            if file.is_file():
                archive.write(file, file.relative_to(ROOT.parent))
    print(f"Created {zip_path} ({zip_path.stat().st_size:,} bytes)")
    print(f"Project JSON: {project_path.stat().st_size:,} bytes")
    print(f"Character atlas manifest entries: {len(embedded_assets)}")

if __name__ == "__main__":
    main()
