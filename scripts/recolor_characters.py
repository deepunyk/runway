"""Extract Kenney urban characters and make exact-palette variants (Pillow only).

Run from any directory: python3 scripts/recolor_characters.py
Output: four direction columns, three rows per character, 16px tiles / 1px gaps.
The first six characters are unchanged. Palette entries below were sampled from
the source's idle and walking frames; shared source colours remain shared (for
example ginger hair and shoes). Outlines, eyes, helmets and transparency stay put.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "assets"
TILE, STEP, COUNT = 16, 17, 18

# Ordered light / shadow / hand-highlight skin entries, sampled from all frames.
LIGHT_SKIN = [(255, 201, 153), (241, 176, 137), (255, 200, 161)]
DARK_SKIN = [(180, 115, 74), (149, 95, 62), (113, 72, 47)]
# Per-character shirt and hair shades, preserving each original's pixel shading.
SHIRTS = [
    [(66, 163, 121), (54, 144, 105)],
    [(194, 80, 77), (165, 66, 64)],
    [(220, 134, 82), (197, 118, 82)],
    [(145, 142, 185), (122, 119, 164), (161, 157, 204)],
    [(170, 168, 189), (137, 140, 166)],
    [(199, 123, 71), (169, 103, 59)],
]
HAIR = [
    [(220, 134, 82), (197, 118, 82)],
    [(220, 134, 82), (197, 118, 82)],
    [(160, 156, 202), (122, 119, 164), (92, 98, 120)],
    [(96, 96, 90), (55, 55, 51)],
    [(220, 134, 82), (197, 118, 82)],
    [(96, 96, 90), (80, 80, 74), (55, 55, 51)],
]
SKINS = [
    [(245, 211, 182), (219, 176, 145), (250, 216, 188)],
    [(218, 163, 119), (187, 130, 91), (226, 174, 130)],
    [(187, 133, 92), (151, 101, 68), (199, 146, 104)],
    [(148, 99, 69), (114, 73, 51), (161, 113, 80)],
    [(110, 72, 53), (82, 51, 40), (124, 84, 63)],
    [(225, 181, 152), (193, 146, 119), (234, 191, 162)],
]
CLOTHES = [
    [(75, 126, 192), (53, 91, 147), (109, 155, 214)],
    [(157, 93, 165), (113, 64, 124), (186, 125, 194)],
    [(214, 169, 62), (172, 129, 43), (237, 195, 91)],
    [(58, 151, 156), (38, 109, 118), (90, 179, 179)],
    [(186, 91, 107), (143, 62, 80), (214, 125, 139)],
    [(109, 143, 82), (75, 104, 55), (143, 171, 112)],
]
HAIR_COLORS = [
    [(66, 49, 43), (43, 33, 31), (31, 26, 26)],
    [(112, 74, 49), (79, 51, 38), (55, 38, 31)],
    [(201, 173, 114), (158, 128, 78), (111, 86, 55)],
    [(161, 158, 151), (119, 116, 112), (80, 79, 77)],
    [(169, 96, 58), (126, 65, 40), (87, 45, 32)],
    [(48, 47, 49), (33, 32, 35), (25, 24, 27)],
]


def palette_swap(frame, character, variant):
    replacements = {}
    skin = SKINS[(character + variant * 3) % len(SKINS)]
    source_skin = DARK_SKIN if character == 3 else LIGHT_SKIN
    # Character 3's darkest shade is a face edge, not a hand highlight.
    target_skin = [skin[0], skin[1], tuple(round(v * 0.75) for v in skin[1])] if character == 3 else skin
    for source, target in zip(source_skin, target_skin):
        replacements[source] = target
    if character == 0:
        replacements[(226, 151, 121)] = skin[1]  # mouth's warm skin shade
    for source, target in zip(SHIRTS[character], CLOTHES[(character + variant * 2) % 6]):
        replacements[source] = target
    for source, target in zip(HAIR[character], HAIR_COLORS[(character + variant * 3) % 6]):
        replacements[source] = target
    pixels = frame.load()
    for y in range(TILE):
        for x in range(TILE):
            r, g, b, a = pixels[x, y]
            pixels[x, y] = (*replacements.get((r, g, b), (r, g, b)), a)
    return frame


def main():
    source = Image.open(ASSETS / "urban.png").convert("RGBA")
    sheet = Image.new("RGBA", (4 * STEP - 1, COUNT * 3 * STEP - 1))
    # Preview: six characters per row, all 12 frames visible for each character.
    preview = Image.new("RGBA", (6 * 4 * STEP, 3 * 3 * STEP), (30, 34, 43, 255))
    for char in range(COUNT):
        original, variant = char % 6, char // 6
        for row in range(3):
            for direction in range(4):
                x, y = (23 + direction) * STEP, (original * 3 + row) * STEP
                frame = source.crop((x, y, x + TILE, y + TILE))
                if variant:
                    frame = palette_swap(frame, original, variant - 1)
                sheet.paste(frame, (direction * STEP, (char * 3 + row) * STEP))
                preview.paste(frame, ((char % 6 * 4 + direction) * STEP, (char // 6 * 3 + row) * STEP), frame)
    sheet.save(ASSETS / "people.png")
    preview.resize((preview.width * 4, preview.height * 4), Image.Resampling.NEAREST).save(ASSETS / "people-preview.png")
    print(f"Generated {COUNT} characters: people.png {sheet.size}, preview at 4x")


if __name__ == "__main__":
    main()
