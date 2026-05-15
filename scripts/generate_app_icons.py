#!/usr/bin/env python
# 图标生成脚本：把原始角色图去白底后重新放大主体占比，并导出前端与 Windows 打包共用的图标资源

from collections import deque
from pathlib import Path
import shutil

from PIL import Image, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE_IMAGE = ROOT / "菲比啾比.png"
ASSET_DIR = ROOT / "src" / "assets" / "app-icon"
BUILD_ICON_DIR = ROOT / "build" / "icons"
MASTER_SIZE = 1024
SUBJECT_PADDING = 10
ICON_SIZES = [256, 128, 64, 48, 32, 24, 16]


# 判断像素是否属于与边缘连通的近白背景
def is_edge_background(pixel: tuple[int, int, int, int]) -> bool:
    r, g, b, a = pixel
    return a > 0 and r >= 235 and g >= 235 and b >= 235


# 从边缘漫灌抠除白底，避免误删主体内部高光
def remove_connected_white_background(image: Image.Image) -> Image.Image:
    rgba = image.convert("RGBA")
    width, height = rgba.size
    pixels = rgba.load()
    visited = [[False] * height for _ in range(width)]
    queue: deque[tuple[int, int]] = deque()

    for x in range(width):
        queue.append((x, 0))
        queue.append((x, height - 1))
    for y in range(height):
        queue.append((0, y))
        queue.append((width - 1, y))

    while queue:
        x, y = queue.popleft()
        if x < 0 or x >= width or y < 0 or y >= height or visited[x][y]:
            continue

        visited[x][y] = True
        if not is_edge_background(pixels[x, y]):
            continue

        r, g, b, _a = pixels[x, y]
        pixels[x, y] = (r, g, b, 0)
        queue.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))

    alpha = rgba.getchannel("A").filter(ImageFilter.GaussianBlur(0.6))
    rgba.putalpha(alpha)
    return rgba


# 将抠图后的主体按更高填充率居中铺到新的主画布上
def compose_master_icon(image: Image.Image) -> Image.Image:
    bbox = image.getbbox()
    if not bbox:
        raise ValueError("去白底后没有可见主体，无法生成图标。")

    subject = image.crop(bbox)
    canvas = Image.new("RGBA", (MASTER_SIZE, MASTER_SIZE), (0, 0, 0, 0))
    usable_size = MASTER_SIZE - SUBJECT_PADDING * 2
    scale = min(usable_size / subject.width, usable_size / subject.height)
    target_size = (
        max(1, round(subject.width * scale)),
        max(1, round(subject.height * scale)),
    )
    fitted = subject.resize(target_size, Image.Resampling.LANCZOS)
    left = (MASTER_SIZE - fitted.width) // 2
    top = (MASTER_SIZE - fitted.height) // 2
    canvas.alpha_composite(fitted, (left, top))
    return canvas


# 导出多尺寸 PNG、ICO，以及前端直接使用的小图资源
def export_icon_family(master_icon: Image.Image) -> None:
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    BUILD_ICON_DIR.mkdir(parents=True, exist_ok=True)

    master_icon.save(ASSET_DIR / "opalpeg-icon-master.png")

    for size in ICON_SIZES:
        resized = master_icon.resize((size, size), Image.Resampling.LANCZOS)
        if size <= 32:
            resized = resized.filter(ImageFilter.UnsharpMask(radius=1.2, percent=140, threshold=2))
        resized.save(ASSET_DIR / f"opalpeg-icon-{size}.png")

    master_icon.resize((40, 40), Image.Resampling.LANCZOS).save(ASSET_DIR / "opalpeg-icon-titlebar.png")
    master_icon.resize((72, 72), Image.Resampling.LANCZOS).save(ASSET_DIR / "opalpeg-icon-sidebar.png")

    ico_path = ASSET_DIR / "opalpeg-icon.ico"
    master_icon.save(ico_path, sizes=[(size, size) for size in ICON_SIZES])
    master_icon.save(BUILD_ICON_DIR / "opalpeg-icon.png")
    shutil.copy2(ico_path, BUILD_ICON_DIR / "opalpeg-icon.ico")


# 执行整套图标生成流程
def main() -> None:
    if not SOURCE_IMAGE.exists():
        raise FileNotFoundError(f"未找到原始图标源文件：{SOURCE_IMAGE}")

    source = Image.open(SOURCE_IMAGE)
    transparent = remove_connected_white_background(source)
    master = compose_master_icon(transparent)
    export_icon_family(master)
    print(f"Generated icon assets in {ASSET_DIR}")


if __name__ == "__main__":
    main()
