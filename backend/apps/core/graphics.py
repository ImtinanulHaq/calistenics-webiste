"""Original neutral pictograms for slots where no licensed photograph matched."""

from PIL import Image, ImageDraw

# Head centre, shoulder, elbow or hand, hip, knee or foot.
POSES = {
    "planche": [(240, 347), (342, 375), [(455, 574)], (590, 366), [(955, 350)]],
    "front-lever": [(240, 460), (343, 460), [(525, 205)], (605, 460), [(980, 460)]],
    "back-lever": [(240, 450), (345, 450), [(520, 195)], (605, 450), [(980, 450)]],
    "handstand-push-up": [
        (550, 590),
        (565, 487),
        [(710, 556), (690, 663)],
        (572, 307),
        [(570, 92)],
    ],
    "90-degree-push-up": [
        (220, 440),
        (320, 425),
        [(495, 458), (485, 612)],
        (580, 405),
        [(956, 385)],
    ],
    "muscle-up": [(540, 130), (540, 230), [(620, 446)], (563, 410), [(640, 690)]],
    "human-flag": [(385, 390), (473, 396), [(312, 156)], (700, 398), [(1000, 400)]],
    "l-sit": [(407, 182), (407, 281), [(365, 576)], (424, 504), [(855, 504)]],
    "v-sit": [(315, 278), (375, 357), [(435, 605)], (518, 534), [(804, 223)]],
    "pistol-squat": [
        (590, 202),
        (547, 300),
        [(835, 270)],
        (404, 492),
        [(639, 442), (521, 638)],
    ],
    "squats": [
        (644, 180),
        (607, 280),
        [(900, 275)],
        (450, 474),
        [(700, 474), (625, 660)],
    ],
    "planks": [
        (205, 367),
        (308, 395),
        [(329, 570), (183, 570)],
        (605, 464),
        [(998, 570)],
    ],
}
PRODUCTS = ["parallettes", "pull-up-bars", "resistance-bands", "apparel", "accessories"]


def diagram(slot):
    name = slot.partition("-")[2]
    if name not in POSES and name not in PRODUCTS:
        return None
    bg = "#18213b" if name not in PRODUCTS else "#253451"
    gold = "#f2a71b"
    white = "#eeefea"
    im = Image.new("RGB", (1200, 800), bg)
    pen = ImageDraw.Draw(im)
    for radius in (220, 320):
        pen.ellipse(
            (600 - radius, 400 - radius, 600 + radius, 400 + radius),
            outline="#38435b",
            width=3,
        )
    for i in range(160, 1041, 40):
        pen.line([(i, 400), (i + 12, 400)], fill="#44506a", width=3)

    def dot(p, r, c):
        x, y = p
        pen.ellipse((x - r, y - r, x + r, y + r), fill=c)

    def line(*points, c=white, w=36):
        pen.line(points, fill=c, width=w, joint="curve")
        for p in points:
            dot(p, w // 2, c)

    if name in POSES:
        head, shoulder, arms, hip, legs = POSES[name]
        if name in ["front-lever", "back-lever"]:
            y = arms[-1][1]
            line((373, y), (700, y), c=gold, w=18)
            if name == "back-lever":
                head = (240, 495)
        elif name == "human-flag":
            line((312, 86), (312, 706), c=gold, w=18)
            line(shoulder, (312, 635))
        elif name == "muscle-up":
            line((292, 446), (896, 446), c=gold, w=18)
        else:
            y = max(arms[-1][1], legs[-1][1]) + 20
            line((190, y), (1010, y), c=gold, w=15)
        if name == "pistol-squat":
            line(hip, (956, 492), c="#a9baf0")
        dot(head, 53, white)
        line(shoulder, hip, w=64)
        line(shoulder, *arms)
        line(hip, *legs, w=42)
        for p in [shoulder, hip, *legs[:-1], *arms[:-1]]:
            dot(p, 12, gold)
    elif name == "parallettes":
        for x, y in [(340, 355), (495, 510)]:
            for end in [x, x + 370]:
                line((end - 70, y + 138), (end + 70, y + 102), c=gold, w=24)
                line((end, y + 120), (end, y - 24))
            line((x, y - 24), (x + 370, y - 24))
    elif name == "pull-up-bars":
        for x in [350, 850]:
            line((x, 200), (x, 574), (x + 80, 635), c=gold)
        line((225, 266), (975, 266))
    elif name == "resistance-bands":
        for i in range(3):
            x = 290 + i * 140
            pen.ellipse(
                (x, 172, x + 340, 635), outline=gold if i == 1 else white, width=24
            )
    elif name == "apparel":
        line(
            (485, 166),
            (360, 223),
            (246, 380),
            (380, 440),
            (415, 390),
            (415, 643),
            (785, 643),
            (785, 390),
            (820, 440),
            (954, 380),
            (840, 223),
            (715, 166),
            w=24,
        )
        pen.arc((482, 76, 718, 260), 0, 180, fill=gold, width=25)
    else:
        pen.rounded_rectangle((407, 180, 793, 620), radius=65, outline=white, width=30)
        line((415, 304), (784, 304), c=gold, w=24)
        line((597, 307), (597, 550), c=gold, w=20)
    return im
