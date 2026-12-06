from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"

SIZE = 1024

BACKGROUND = "#D8EBDD"
ACCENT = "#347A53"
WHITE = "#FFFFFF"


def point(x, y):
    return (
        round(x * SIZE / 100),
        round(y * SIZE / 100),
    )


def bezier(start, control1, control2, end, steps=100):
    points = []

    for index in range(steps + 1):
        t = index / steps
        inverse = 1 - t

        x = (
            inverse**3 * start[0]
            + 3 * inverse**2 * t * control1[0]
            + 3 * inverse * t**2 * control2[0]
            + t**3 * end[0]
        )

        y = (
            inverse**3 * start[1]
            + 3 * inverse**2 * t * control1[1]
            + 3 * inverse * t**2 * control2[1]
            + t**3 * end[1]
        )

        points.append(point(x, y))

    return points


def draw_rounded_line(draw, points, color, width):
    draw.line(
        points,
        fill=color,
        width=width,
        joint="curve",
    )

    half = width / 2

    for x, y in (points[0], points[-1]):
        draw.ellipse(
            (
                round(x - half),
                round(y - half),
                round(x + half),
                round(y + half),
            ),
            fill=color,
        )


def draw_symbol(image, color):
    draw = ImageDraw.Draw(image)
    width = round(SIZE * 0.065)

    upper_curve = bezier(
        (64, 36),
        (53, 27),
        (35, 29),
        (35, 42),
    )

    middle_curve = bezier(
        (35, 42),
        (35, 54),
        (65, 46),
        (65, 59),
    )

    lower_curve = bezier(
        (65, 59),
        (65, 73),
        (45, 75),
        (36, 65),
    )

    symbol = upper_curve + middle_curve + lower_curve

    draw_rounded_line(
        draw,
        symbol,
        color,
        width,
    )

    draw_rounded_line(
        draw,
        [point(50, 23), point(50, 77)],
        color,
        round(SIZE * 0.043),
    )


def create_symbol(color):
    image = Image.new(
        "RGBA",
        (SIZE, SIZE),
        (0, 0, 0, 0),
    )

    draw_symbol(image, color)

    return image


def create_icon():
    image = Image.new(
        "RGB",
        (SIZE, SIZE),
        BACKGROUND,
    )

    draw_symbol(image, ACCENT)

    return image


def create_logo():
    image = Image.new(
        "RGBA",
        (SIZE, SIZE),
        (0, 0, 0, 0),
    )

    draw = ImageDraw.Draw(image)

    draw.rounded_rectangle(
        (0, 0, SIZE - 1, SIZE - 1),
        radius=round(SIZE * 0.25),
        fill=BACKGROUND,
    )

    draw_symbol(image, ACCENT)

    return image.resize(
        (512, 512),
        Image.Resampling.LANCZOS,
    )


def main():
    ASSETS.mkdir(parents=True, exist_ok=True)

    icon = create_icon()

    icon.save(ASSETS / "icon.png")

    icon.resize(
        (64, 64),
        Image.Resampling.LANCZOS,
    ).save(ASSETS / "favicon.png")

    create_logo().save(
        ASSETS / "logo.png"
    )

    create_symbol(ACCENT).save(
        ASSETS / "android-icon-foreground.png"
    )

    Image.new(
        "RGB",
        (SIZE, SIZE),
        BACKGROUND,
    ).save(
        ASSETS / "android-icon-background.png"
    )

    create_symbol(WHITE).save(
        ASSETS / "android-icon-monochrome.png"
    )

    create_symbol(ACCENT).save(
        ASSETS / "splash-icon.png"
    )

    print("Recursos visuais gerados com sucesso.")

    for path in sorted(ASSETS.glob("*.png")):
        with Image.open(path) as image:
            print(
                f"{path.name}: "
                f"{image.width}x{image.height} "
                f"({image.mode})"
            )


if __name__ == "__main__":
    main()
