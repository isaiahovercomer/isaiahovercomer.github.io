#!/usr/bin/env python3
"""產生分享預覽圖（1200x630，LINE／FB／Twitter 卡片用）：
   img/og-image.png          首頁「網頁總覽」
   toolbox/img/og-image.png  台中全時間服事百寶箱
   python3 scripts/gen-og-images.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

root = Path(__file__).resolve().parent.parent
W, H = 1200, 630
SAFE = 60        # 平台裁切安全區
BAND = 18        # 上下色帶
TEXT_X = 452     # 右側文字起點

BG = '#F6F1E8'
PAPER = '#FFFCF7'
INK = '#2A2722'
MUTED = '#6F6A62'
SAGE = '#4F6548'
LINE = '#C9BFB0'

FONTS = '/usr/share/fonts/opentype/noto/'
def serif(size): return ImageFont.truetype(FONTS + 'NotoSerifCJK-Bold.ttc', size, index=2)   # TC
def sans(size): return ImageFont.truetype(FONTS + 'NotoSansCJK-Regular.ttc', size, index=2)
def sans_bold(size): return ImageFont.truetype(FONTS + 'NotoSansCJK-Bold.ttc', size, index=2)


def canvas():
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, BAND], fill=SAGE)
    d.rectangle([0, H - BAND, W, H], fill=SAGE)
    return img


def shadow(img, box, radius, blur=18, offset=10, alpha=34):
    """在 box 下方畫柔和陰影（同 .avatar 的 0 12px 28px rgba(42,39,34,.10)）。"""
    layer = Image.new('L', (W, H), 0)
    x0, y0, x1, y1 = box
    ImageDraw.Draw(layer).rounded_rectangle([x0, y0 + offset, x1, y1 + offset], radius, fill=alpha)
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    img.paste(Image.new('RGB', (W, H), INK), (0, 0), layer)


def smooth_mask(size, radius):
    """4 倍取樣畫圓角（或圓形）遮罩，邊緣不鋸齒。"""
    s = 4
    m = Image.new('L', (size * s, size * s), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size * s - 1, size * s - 1], radius * s, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def paste_round(img, src, xy, size, radius):
    src = src.convert('RGB').resize((size, size), Image.LANCZOS)
    img.paste(src, xy, smooth_mask(size, radius))


def avatar(img, cx, cy):
    """圓形頭像：白邊＋淺褐外環（同首頁 .avatar）。"""
    photo, white, tan = 256, 8, 5
    outer = photo + 2 * (white + tan)
    x0, y0 = cx - outer // 2, cy - outer // 2
    shadow(img, (x0, y0, x0 + outer, y0 + outer), outer // 2)
    img.paste(Image.new('RGB', (outer, outer), '#DED6C8'), (x0, y0), smooth_mask(outer, outer // 2))
    inner = outer - 2 * tan
    img.paste(Image.new('RGB', (inner, inner), '#FFFFFF'), (x0 + tan, y0 + tan), smooth_mask(inner, inner // 2))
    paste_round(img, Image.open(root / 'assets/avatar.jpg'), (cx - photo // 2, cy - photo // 2), photo, photo // 2)


def toolbox_icon(img, cx, cy):
    """百寶箱圖示放大、圓角，放在紙色卡片上。"""
    size, pad, radius = 268, 8, 64
    card = size + 2 * pad
    x0, y0 = cx - card // 2, cy - card // 2
    shadow(img, (x0, y0, x0 + card, y0 + card), radius + pad)
    img.paste(Image.new('RGB', (card, card), '#E3DCD0'), (x0, y0), smooth_mask(card, radius + pad))
    img.paste(Image.new('RGB', (card - 4, card - 4), PAPER), (x0 + 2, y0 + 2), smooth_mask(card - 4, radius + pad - 2))
    paste_round(img, Image.open(root / 'toolbox/img/icon-512.png'), (x0 + pad, y0 + pad), size, radius)


def write(d, xy, text, font, fill, spacing=0):
    """寫一行字，並確認整行落在安全區內（不被裁切）。"""
    x, y = xy
    if spacing:
        for ch in text:
            d.text((x, y), ch, font=font, fill=fill, anchor='ls')
            x += font.getlength(ch) + spacing
        right = x - spacing
    else:
        d.text((x, y), text, font=font, fill=fill, anchor='ls')
        right = x + font.getlength(text)
    _, top, _, bottom = d.textbbox(xy, text, font=font, anchor='ls')
    assert right <= W - SAFE, f'{text!r} 超出右側安全區：{right:.0f}'
    assert top >= BAND + 24 and bottom <= H - BAND - 24, f'{text!r} 超出上下範圍：{top}-{bottom}'
    for ch in text:
        assert font.getmask(ch).getbbox() or ch.isspace(), f'{ch!r} 字型缺字'
    return right


def rule(d, y, width=88):
    d.line([(TEXT_X + 2, y), (TEXT_X + 2 + width, y)], fill=LINE, width=2)


def home():
    img = canvas()
    d = ImageDraw.Draw(img)
    avatar(img, 248, H // 2)
    write(d, (TEXT_X, 218), '網頁總覽', sans_bold(28), SAGE, spacing=6)
    right = write(d, (TEXT_X, 342), '簡晨光', serif(112), INK)
    write(d, (right + 26, 340), 'Isaiah Chien', serif(42), MUTED)
    rule(d, 388)
    write(d, (TEXT_X, 450), '公開網頁與工具，依主題分類，方便分享與查閱。', sans(30), MUTED)
    return img, root / 'img/og-image.png'


def toolbox():
    img = canvas()
    d = ImageDraw.Draw(img)
    toolbox_icon(img, 248, H // 2)
    write(d, (TEXT_X, 220), '台中全時間', serif(92), INK)
    write(d, (TEXT_X, 334), '服事百寶箱', serif(92), INK)
    rule(d, 378)
    write(d, (TEXT_X, 438), '依分類彙整常用工具與連結，', sans(30), MUTED)
    write(d, (TEXT_X, 486), '可投稿、經審核後顯示。', sans(30), MUTED)
    return img, root / 'toolbox/img/og-image.png'


for make in (home, toolbox):
    img, out = make()
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, optimize=True)
    kb = out.stat().st_size / 1024
    assert img.size == (W, H) and kb < 300, f'{out} {img.size} {kb:.0f}KB'
    print(f'{out.relative_to(root)} {img.size[0]}x{img.size[1]} {kb:.0f}KB')
