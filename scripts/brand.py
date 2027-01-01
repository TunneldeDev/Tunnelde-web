# /// script
# requires-python = ">=3.11,<3.12"
# dependencies = ["bpy==4.5.3", "numpy==1.26.4", "pillow==13.0.0"]
# ///
"""Optional offline renderer for the illustrations shipped with the sites."""

from argparse import ArgumentParser
from math import cos, pi, radians, sin
from pathlib import Path
from shutil import copyfile

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1]
media = root / "apps/site/public/media"
out = root / ".tmp/artwork"
out.mkdir(parents=True, exist_ok=True)
sizes = {"hero": (2400, 96), "download": (1360, 64), "laptop": (768, 24), "server": (768, 24)}
scenes = ("laptop", "server", "folder", "desktop", "relay", "dock")
sizes.update({s: (960, 32) for s in scenes[2:]})
parser = ArgumentParser(description=__doc__)
parser.add_argument("model", choices=sizes)
parser.add_argument(
    "--desktop",
    type=Path,
    default=root.parent / "Tunnelde",
    help="Desktop checkout for the hero and site icons",
)
args = parser.parse_args()
model = args.model
brand = args.desktop / "assets/brand"
source = brand / "tunnelde-mark-1024.png"
if model == "hero":
    for file, side in [(source, 1024), (brand / "128x128.png", 128)]:
        with Image.open(file) as img:
            if img.size != (side, side) or "A" not in img.getbands():
                parser.error(f"Expected a {side} px square with alpha in {file}")

W, samples = sizes[model]
H = W if model in scenes else W * 3 // 4
rendered = out / (model + ".png")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.transmission_bounces = 7
scene.cycles.transparent_max_bounces = 8
scene.cycles.sample_clamp_indirect = 3.5
scene.render.resolution_percentage = 100
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = str(rendered)
scene.view_settings.view_transform = "Khronos PBR Neutral"
scene.view_settings.exposure = -0.5
world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
world.node_tree.nodes.get("Background").inputs[0].default_value = (0.10, 0.17, 0.34, 1)
world.node_tree.nodes.get("Background").inputs[1].default_value = 0.40
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    if any(d.use for d in prefs.devices):
        scene.cycles.device = "GPU"
except (KeyError, TypeError, RuntimeError) as e:
    print("OptiX unavailable. Using CPU.", e)
print("device", scene.cycles.device)


def point(obj, pos, target):
    obj.location = pos
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def light(name, power, color, size, pos, target, rect=None):
    l = bpy.data.lights.new(name, "AREA")
    l.energy = power
    l.color = color
    l.shape = "RECTANGLE" if rect else "DISK"
    l.size = size
    if rect:
        l.size_y = rect
    obj = bpy.data.objects.new(name, l)
    scene.collection.objects.link(obj)
    point(obj, pos, target)


def material(name, base, rough=0.23, metal=0.5, trans=0, emit=None, strength=0, coat=0.35):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    for node, value in [
        ("Base Color", (*base, 1)),
        ("Roughness", rough),
        ("Metallic", metal),
        ("Transmission Weight", trans),
        ("Coat Weight", coat),
        ("Coat Roughness", 0.1),
        ("IOR", 1.46),
    ]:
        bsdf.inputs[node].default_value = value
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


frost = material("Frost", (0.135, 0.44, 0.79), 0.135, 0.23, 0.69)
sapphire = material("Sapphire", (0.018, 0.129, 0.52), 0.135, 0.18, 0.6)
midnight = material("Midnight", (0.011, 0.025, 0.066), 0.225, 0.58)
anodized = material("Anodized", (0.11, 0.21, 0.38), 0.26, 0.88)
ice = material("Ice", (0.55, 0.80, 1), 0.14, 0.84)
white = material("Opal", (0.78, 0.94, 0.99), 0.17, 0.42, 0, (0.46, 0.89, 1), 1.5)
edge = material("Light guide", (0.18, 0.72, 1), 0.14, 0.34, 0, (0.065, 0.45, 1), 1.4)
cobalt = material("Ultramarine", (0.026, 0.12, 1), 0.12, 0.43, 0, (0.001, 0.054, 1), 1.68)
blue = material("Signal blue", (0.08, 0.43, 1), 0.14, 0.12, 0, (0.002, 0.27, 1), 2.0)
aqua = material("Arctic", (0.05, 0.84, 1), 0.13, 0.24, 0, (0.004, 0.84, 1), 2.1)
teal = material("Teal", (0.07, 1, 0.63), 0.15, 0.2, 0, (0.01, 1, 0.56), 1.78)
black = material("Onyx", (0.008, 0.02, 0.063), 0.31, 0.68)
violet = material("Lilac", (0.22, 0.11, 0.77), 0.2, 0.35, 0, (0.15, 0.02, 0.99), 1.46)


def mesh(name, verts, faces, mat, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    data.materials.append(mat)
    if bevel:
        b = obj.modifiers.new("Polished edges", "BEVEL")
        b.width = bevel
        b.segments = 5
        b.limit_method = "ANGLE"
        b.angle_limit = 0.26
        b.use_clamp_overlap = False
        b.harden_normals = True
        no = obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
        no.keep_sharp = True
    return obj


def extrude(name, poly, front, depth, mat, bevel=0.04):
    n = len(poly)
    verts = [(x, y, z) for y in [front, front + depth] for x, z in poly]
    area = sum(x * poly[(i + 1) % n][1] - z * poly[(i + 1) % n][0] for i, (x, z) in enumerate(poly))
    faces = [list(range(n)), list(reversed(range(n, 2 * n)))]
    faces += [[i, i + n, (i + 1) % n + n, (i + 1) % n] for i in range(n)]
    if area < 0:
        faces = [f[::-1] for f in faces]
    return mesh(name, verts, faces, mat, bevel)


def path(name, pts, r, mat, loop=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 2
    curve.bevel_depth = r
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    spline = curve.splines.new("POLY")
    spline.points.add(len(pts) - 1)
    for p, c in zip(spline.points, pts):
        p.co = (*c, 1)
    spline.use_cyclic_u = loop
    o = bpy.data.objects.new(name, curve)
    curve.materials.append(mat)
    scene.collection.objects.link(o)
    return o


def arc(x, z, r, a, b, n=16):
    return [
        (x + r * cos(radians(a + (b - a) * i / n)), z + r * sin(radians(a + (b - a) * i / n)))
        for i in range(n + 1)
    ]


def circle(x, z, r, n=48):
    return arc(x, z, r, 0, 360, n)[:-1]


def rounded(x0, z0, x1, z1, r):
    return (
        arc(x0 + r, z0 + r, r, 180, 270)
        + arc(x1 - r, z0 + r, r, 270, 360)
        + arc(x1 - r, z1 - r, r, 0, 90)
        + arc(x0 + r, z1 - r, r, 90, 180)
    )


def tile(name, x, y, w, d, z, h, r, mat, bevel):
    obj = extrude(name, rounded(-w, -d, w, d, r), -h, h, mat, bevel)
    obj.rotation_euler[0] = pi / 2
    obj.location = (x, y, z)


def server():
    for n in range(3):
        z = 1.37 * n
        tile("Frame", 0, 0, 2.32, 1.75, z, 1.09, 0.41, anodized, 0.113)
        tile("Cover", 0, 0, 2.32, 1.75, z + 0.8, 0.36, 0.41, frost, 0.085)
        tile("Gap", 0, 0, 2.01, 1.52, z + 1.14, 0.19, 0.28, midnight, 0.052)
        tile("Glow", 0, 0, 1.96, 1.52, z + 1.18, 0.07, 0.27, blue, 0.026)
        extrude("Panel", rounded(-1.97, z + 0.1, 1.97, z + 0.97, 0.21), -1.82, 0.2, midnight, 0.078)
        for i, mat in enumerate([teal, aqua]):
            x = -1.52 + 0.45 * i
            extrude("Lamp", circle(x, z + 0.535, 0.118), -1.865, 0.1, mat, 0.045)
        for i in range(6):
            x = 0.13 + 0.285 * i
            path("Vent", [(x, -1.84, z + 0.36), (x, -1.84, z + 0.71)], 0.046, ice)
    tile("Lid", 0, 0, 2.31, 1.74, 3.78, 0.33, 0.4, sapphire, 0.098)
    path("Status", [(x, y, 4.11) for x, y in rounded(-2.05, -1.5, 2.05, 1.5, 0.35)], 0.032, edge, True)
    for n in [-1, 0, 1]:
        tile("Relay", n * 0.56, 0, 0.17, 0.35 + 0.25 * n, 4.12, 0.067, 0.14, edge, 0.029)


def laptop():
    tile("Base", 0, -0.15, 2.86, 1.94, 0, 0.28, 0.32, anodized, 0.096)
    tile("Plate", 0, -0.15, 2.86, 1.94, 0.19, 0.163, 0.32, frost, 0.067)
    tile("Keyboard", 0, 0.31, 2.52, 1.025, 0.35, 0.036, 0.16, midnight, 0.015)
    for i in range(11):
        for j in range(4):
            tile(
                "Key",
                (i - 5) * 0.437,
                j * 0.46 - 0.365,
                0.185,
                0.179,
                0.38,
                0.052,
                0.07,
                ice if i == 1 and j == 2 else anodized,
                0.024,
            )
    tile("Touchpad", 0, -1.37, 0.95, 0.421, 0.346, 0.065, 0.13, ice, 0.024)
    tile("Latch", 0, -2.08, 0.63, 0.032, 0.145, 0.066, 0.03, edge, 0.018)
    extrude("Case", rounded(-2.81, 0.32, 2.81, 4.08, 0.35), 1.38, 0.28, frost, 0.083)
    extrude("Bezel", rounded(-2.685, 0.47, 2.685, 3.94, 0.26), 1.34, 0.12, sapphire, 0.044)
    extrude("Screen", rounded(-2.6, 0.54, 2.6, 3.86, 0.23), 1.30, 0.10, midnight, 0.035)
    path("Rim", [(x, 1.28, z) for x, z in rounded(-2.67, 0.49, 2.67, 3.92, 0.25)], 0.02, edge, True)
    for i, mat in enumerate([white, aqua, blue]):
        extrude("Tab", circle(-2.12 + 0.34 * i, 3.41, 0.091), 1.27, 0.064, mat, 0.023)
    path("Divider", [(-2.6, 1.28, 3.05), (2.6, 1.28, 3.05)], 0.019, ice)
    path("Prompt", [(-1.28, 1.26, 2.49), (-0.46, 1.26, 1.81), (-1.28, 1.26, 1.13)], 0.132, white)
    path("Cursor", [(-0.06, 1.26, 1.15), (1.08, 1.26, 1.15)], 0.135, aqua)


def download():
    def plate(name, w, z, depth, r, mat):
        o = extrude(name, rounded(-w, -w, w, w, r), -depth, depth, mat, 0.07)
        o.rotation_euler[0] = pi / 2
        o.location.z = z

    def rim(name, w, z, r, mat, weight):
        path(name, [(x, y, z) for x, y in rounded(-w, -w, w, w, r)], weight, mat, True)

    plate("Foot", 2.14, 0.0, 0.35, 0.53, anodized)
    rim("Emitter", 2.073, 0.34, 0.51, blue, 0.04)
    plate("Riser", 1.95, 0.37, 0.25, 0.53, midnight)
    plate("Shell", 2.18, 0.64, 0.37, 0.57, sapphire)
    rim("Seam", 2.14, 0.92, 0.54, aqua, 0.021)
    plate("Suspension", 1.95, 1.02, 0.33, 0.45, anodized)
    plate("Glass", 2.18, 1.31, 0.44, 0.54, frost)
    plate("Inset", 2.00, 1.58, 0.195, 0.42, midnight)
    rim("Line", 2.021, 1.767, 0.43, edge, 0.023)
    for i, m in enumerate([white, aqua, blue]):
        x = -1.55 + 0.27 * i
        extrude("Port", circle(x, 0.814, 0.083), -2.19, 0.09, anodized, 0.012)
        extrude("Lamp", circle(x, 0.814, 0.052), -2.21, 0.034, m, 0.013)
    for i in range(9):
        x = 0.48 + 0.13 * i
        path("Slot", [(x, -2.19, 0.75), (x + 0.042, -2.19, 0.88)], 0.016, black)
    if model == "dock":
        for i, r in enumerate([0.88, 1.12, 1.22]):
            path("Induction", [(x, y, 1.82) for x, y in circle(0, 0, r)], 0.035 if i == 0 else 0.014, [aqua, edge, cobalt][i], True)
        return
    pts = [
        (-0.39, 5.56),
        (0.39, 5.56),
        (0.39, 3.60),
        (1.35, 3.60),
        (0, 2.27),
        (-1.35, 3.60),
        (-0.39, 3.60),
    ]
    extrude("Arrow", pts, -0.28, 0.61, edge, 0.09)
    extrude("Lens", pts, -0.37, 0.17, white, 0.063)
    for i in range(3):
        w = 1.69 - i * 0.29
        path(
            "Charge",
            [(x, y * 0.60, 1.81 + 0.022 * i) for x, y in rounded(-w, -w, w, w, 0.36)],
            0.025 if i == 0 else 0.011,
            [aqua, cobalt, teal][i],
            True,
        )
    light("Interior", 42, (0.04, 0.66, 1), 2.2, (0, 0, 3.3), (0, 0, 1.8), 0.4)


def folder():
    mint = material("Beryl", (0.015, 0.58, 0.49), 0.14, 0.3, 0.59, (0.003, 0.3, 0.29), 0.3)
    back = rounded(-2.48, 0, 2.48, 3.65, 0.35)
    back = back[:34] + arc(0.6, 4.02, 0.37, 270, 226) + arc(-0.4, 3.92, 0.5, 46, 90)
    back += arc(-2.08, 4.02, 0.40, 90, 180)
    extrude("Binder", back, 0.4, 0.38, mint, 0.08)
    for i, m in enumerate([edge, ice, white]):
        sheet = extrude("Document", rounded(-2.23, 0.26, 2.23, 3.48 + i * 0.39, 0.21), 0, 0.15, m, 0.055)
        sheet.rotation_euler[0] = radians(i * 6)
        sheet.rotation_euler[1] = radians((i - 1) * 7)
    front = rounded(-2.53, 0, 2.53, 3.24, 0.34)
    flap = extrude("Cover", front, -0.64, 0.36, mint, 0.074)
    rim = path("Flange", [(x, -0.65, z) for x, z in rounded(-2.4, 0.12, 2.4, 3.11, 0.23)], 0.023, teal, True)
    arrow = [(-0.22, 0.72), (0.22, 0.72), (0.22, 1.75), (0.92, 1.75), (0, 2.63), (-0.92, 1.75), (-0.22, 1.75)]
    label = extrude("Upload", arrow, -0.82, 0.22, white, 0.058)
    for obj in [flap, rim, label]:
        obj.rotation_euler[0] = radians(16)


def desktop():
    plum = material("Amethyst", (0.19, 0.075, 0.55), 0.17, 0.46, 0.17)
    pearl = material("Pearl", (0.97, 0.76, 0.5), 0.21, 0, 0, (1, 0.59, 0.23), 2)
    tile("Foot", 0, 0.24, 1.66, 0.83, -0.23, 0.21, 0.31, ice, 0.066)
    extrude("Stand", rounded(-0.58, -0.1, 0.58, 1.33, 0.15), 0.01, 0.42, anodized, 0.058)
    for y, x, z, m in [(0, 2.98, 2.01, plum), (-0.12, 2.93, 1.96, ice), (-0.21, 2.88, 1.91, midnight)]:
        extrude("Display", rounded(-x, 2.79 - z, x, 2.79 + z, 0.35), y, 0.27, m, 0.065)
    extrude("Sun", circle(0.94, 3.38, 0.63), -0.29, 0.09, pearl, 0.024)
    for n, m in enumerate([violet, plum, cobalt, sapphire, midnight]):
        ridge = [(-2.68, 1.18), (2.68, 1.18)]
        for i in range(65):
            x = 2.68 - 5.36 * i / 64
            z = 3.1 - n * 0.31 + 0.35 * sin(x * 1.45 + n * 1.55) + 0.16 * cos(x * 2.64 - n)
            ridge.append((x, z))
        extrude("Dusk", ridge, -0.32 - 0.062 * n, 0.074, m, 0.018)
    path("Bezel", [(x, -0.29, z) for x, z in rounded(-2.72, 1.14, 2.72, 4.53, 0.22)], 0.028, edge, True)
    light("Sunset", 32, (1, 0.16, 0.54), 2, (0.83, -0.91, 3.57), (0.85, 0, 3.15))


def relay():
    coral = material("Copper", (1, 0.32, 0.08), 0.17, 0.59, 0, (1, 0.17, 0.02), 0.58)
    amber = material("Amber", (1, 0.63, 0.21), 0.14, 0.2, 0, (1, 0.49, 0.1), 1.52)
    for x in [-1.22, 1.22]:
        for i, m in enumerate([anodized, frost, edge]):
            path("Gate", [(x, y, z) for y, z in circle(0, 2, 2.05 - i * 0.158, 96)], [0.19, 0.108, 0.032][i], m, True)
    for side, m, cap in [(1, coral, amber), (-1, sapphire, aqua)]:
        arrow = [(-2.85, -0.31), (1.36, -0.31), (1.36, -0.87), (2.93, 0), (1.36, 0.87), (1.36, 0.31), (-2.85, 0.31)]
        points = [(x * side, z + 2 + 0.85 * side) for x, z in arrow]
        extrude("Shank", points, -0.31, 0.72, m, 0.096)
        extrude("Polish", points, -0.42, 0.19, cap, 0.07)


def shell(r):
    # Coordinates of the rim in the original square artboard.
    points = arc(-183, -135, 76 - r, 180, 270) + arc(179, -143, 68 - r, 270, 360)
    points += arc(178, 93, 69 - r, 0, 90)
    points += arc(18, 190, 28 + r, 270, 228)
    points += arc(-64, 158, 52 - r, 48, 90)
    points += arc(-177, 145, 65 - r, 90, 180)
    return [(x / 80, y / 80) for x, y in points]


def bez(a, b, c, d, f):
    g = 1 - f
    return tuple(
        g**3 * x + 3 * g * g * f * y + 3 * g * f * f * z + f**3 * w for x, y, z, w in zip(a, b, c, d)
    )


def line(i):
    h = i / 12 - 0.5
    z = -3.03 + 0.069 * sin(h * 6)
    A = (-0.53 + h * 1.23, 0.63, z)
    B = (-0.49 + h * 1.74, -2.75, z + 0.03)
    C = (-1.7 + h * 1.74, -4.75 + h * 1.27, z + 0.09)
    D = (-3.45 + h * 1.36, -4.23 + h * 1.46, z + 0.2)
    E = (-5.45 + h * 0.48, -3.63 + h * 1.78, z + 0.3)
    F = (-6.20, -4.62 + h * 1.92, z + 0.1)
    G = (-9.3, -7.41 + h * 2.02, z + 0.17)
    J = (0.4, 1.4 + h, -2.05)
    K = (1.4, 4.25 + h * 1.8, -1.9)
    L = (4.55, 5.88 + h * 1.87, -1.05)
    M = (6.95, 3.58 + h * 1.92, -0.82)
    return (
        [bez(G, F, E, D, j / 60) for j in range(60)]
        + [bez(D, C, B, A, j / 65) for j in range(66)]
        + [bez(J, K, L, M, j / 62) for j in range(63)]
    )


def hero():
    enamel = material("Enamel", (0.017, 0.027, 0.049), 0.20, 0.63)
    extrude("Chassis", shell(-4), -0.47, 0.99, anodized, 0.105)
    extrude("Satin edge", shell(-4.2), -0.47, 0.28, ice, 0.083)
    extrude("Black reveal", shell(-1), -0.505, 0.17, enamel, 0.043)
    extrude("Back rim", shell(-3), 0.42, 0.19, ice, 0.07)
    for depth, mat, radius in [(-0.18, midnight, 0.033), (0.285, blue, 0.031), (0.35, cobalt, 0.014)]:
        path("Trim", [(x, depth, z) for x, z in shell(-4.5)], radius, mat, True)
    # Place the transparent artwork on a planar UV layer directly above the rim.
    front = material("Official desktop mark", (0.002, 0.003, 0.006), 0.4, 0.995, coat=0.012)
    nt = front.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    img = nt.nodes.new("ShaderNodeTexImage")
    img.image = bpy.data.images.load(str(source.resolve()))
    nt.links.new(img.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.485
    nt.links.new(img.outputs["Alpha"], bsdf.inputs["Alpha"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.65
    bump.inputs["Distance"].default_value = 0.048
    nt.links.new(img.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    face = mesh(
        "Face",
        [(-3.5, -0.515, -3.5), (3.5, -0.515, -3.5), (3.5, -0.515, 3.5), (-3.5, -0.515, 3.5)],
        [[0, 1, 2, 3]],
        front,
    )
    uv = face.data.uv_layers.new()
    for i, p in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = p
    palette = [violet, cobalt, blue, edge, cobalt, blue, aqua, white, teal, blue, aqua, cobalt, blue]
    for i in range(13):
        path(
            "Fibre",
            line(i),
            [0.011, 0.014, 0.035, 0.009, 0.011, 0.02, 0.018, 0.033, 0.017, 0.012, 0.029, 0.011, 0.015][
                i
            ],
            palette[i],
        )


def optical_paths():
    """Project the six visible pulse tracks onto the 1200 × 900 SVG artboard."""
    tracks = []
    for strand, first, last in [(i, 45, 116) for i in [0, 4, 8, 11]] + [(i, 145, 172) for i in [2, 10]]:
        points = line(strand)
        locations = []
        for j in [*range(first, last, 4), last]:
            point = world_to_camera_view(scene, cam, Vector(points[j]))
            locations.append(f"{round(point.x * 1200)} {round((1 - point.y) * 900)}")
        tracks.append("M" + "L".join(locations))
    (out / "paths.txt").write_text("\n".join(tracks) + "\n", encoding="utf8")


def export_hero(core):
    """Add the optical bloom, feather the trail ends and export responsive sources."""
    W, H = core.size

    def emit(source, tint, opacity, radii):
        img = Image.new("RGBA", core.size, tint)
        img.putalpha(source.filter(ImageFilter.GaussianBlur(radii)).point(lambda x: int(x * opacity)))
        return img

    def composite():
        glow = core.getchannel("A")
        body = np.asarray(core).astype(float)
        tint = np.clip((body[:, :, 2] - body[:, :, 0] - 26) / 55, 0, 1)
        body[:, :, 3] *= tint
        bright = Image.fromarray(
            (body[:, :, 3] * np.clip((body[:, :, 2] - 175) / 80, 0, 1) ** 2).astype("uint8")
        )
        detail = Image.fromarray(
            (body[:, :, 3] * np.clip((body[:, :, 1] - 186) / 69, 0, 1) ** 2).astype("uint8")
        )
        # Translucent glass is lit from the inside.
        base = emit(glow, "#1247a5", 0.48, 102)
        for layer, col, s, r in [
            (bright, "#2769ff", 1.12, 78),
            (detail, "#36baff", 1.65, 28),
            (bright, "#43d7ff", 0.78, 8),
        ]:
            base = Image.alpha_composite(base, emit(layer, col, s, r))
        base = Image.alpha_composite(base, core)
        data = np.array(base)
        x = np.linspace(0, 1, W)
        y = np.linspace(0, 1, H)

        def smooth(a):
            a = np.clip(a, 0, 1)
            return a * a * (3 - 2 * a)

        data[:, :, 3] = (
            data[:, :, 3]
            * smooth(x / 0.22)
            * smooth((1 - x) / 0.19)
            * smooth(y[:, None] / 0.056)
            * smooth((1 - y[:, None]) / 0.11)
        )
        return Image.fromarray(data)

    render = composite()
    for width in [840, 1120, 1680]:
        frame = render.resize((width, width * 3 // 4), Image.Resampling.LANCZOS)
        frame.save(
            media / f"tunnel-{width}.avif", quality=72, subsampling="4:4:4", speed=5, max_threads=6
        )
        if width == 1120:
            frame.save(media / "tunnel-1120.webp", quality=87, method=6, alpha_quality=84)
    # Keep the same framing on the mesh as on the offline render.
    with Image.open(source) as mark:
        mark.convert("RGBA").resize((896, 896), Image.Resampling.LANCZOS).save(
            media / "emblem.webp", quality=92, method=6
        )
    for app in ["site", "docs", "hub"]:
        copyfile(brand / "128x128.png", root / "apps" / app / "public/mark.png")


draw = (hero, download, laptop, server, folder, desktop, relay)
{**{f.__name__: f for f in draw}, "dock": download}[model]()
# Faceted studio and rim lighting.
light("Key", 515, (0.82, 0.95, 1), 6, (-4, -5, 9), (0, 0, 2), 4.5)
light("Flag", 530, (0.16, 0.44, 1), 5.0, (-6, -2, 2), (0, 0, 1), 0.52)
light("Strip", 530, (0.26, 0.68, 1), 4, (3, 1, 7), (0, 0, 3), 0.43)
light("Rim", 995, (0.12, 0.36, 1), 5, (-1, 5.5, 5), (0, 0, 2), 2)
light("Turquoise", 590, (0.07, 0.83, 1), 3, (6, 2, 3), (1, 0, 2), 1.3)
light("Lift", 210, (0.13, 0.34, 1), 4, (-2, -1, -2), (0, 0, 1), 2)
light("White strip", 390, (0.76, 0.93, 1), 4.3, (5, -4, 5), (0, 0, 2), 0.36)
bpy.ops.object.camera_add()
cam = scene.camera = bpy.context.object
cam.data.type = "ORTHO"
if model == "hero":
    point(cam, (8.6, -18, 6.72), (0, 0, -0.55))
    cam.data.ortho_scale = 11.8
elif model == "download":
    point(cam, (10, -16, 11.8), (0, 0, 2.24))
    cam.data.ortho_scale = 9.68
elif model in ("relay", "folder", "desktop", "dock"):
    x, z, h, scale = {"folder": (-8, 8, 2.05, 7.1), "desktop": (8, 7, 2.33, 7.12),
                       "relay": (-9, 10, 2, 6.84), "dock": (10, 14, 0.92, 6.95)}[model]
    point(cam, (x, -17, z), (0, 0, h))
    cam.data.ortho_scale = scale
else:
    point(cam, (-9 if model == "laptop" else 9, -17, 11), (0, 0, 1.9 if model == "laptop" else 1.55))
    cam.data.ortho_scale = 7.5 if model == "laptop" else 7.95

bpy.context.view_layer.update()
bpy.ops.render.render(write_still=True)
core = Image.open(rendered).convert("RGBA")
if model == "hero":
    optical_paths()
    export_hero(core)
else:
    if model == "download":
        core = core.crop(((W - H) // 2, 0, (W + H) // 2, H))
        path_out = media / "download.webp"
        side = 460
    elif model in ("laptop", "server"):
        path_out = root / "apps/docs/public" / (model + ".webp")
        side = 256
    if model in ("download", "laptop", "server"):
        core.resize((side, side), Image.Resampling.LANCZOS).save(path_out, quality=94, method=6)
    if model in scenes:
        side = 512 if model in ("laptop", "server", "dock") else 352
        full = core.resize((side, side), Image.Resampling.LANCZOS)
        full.save(media / f"{model}.webp", quality=88, alpha_quality=89, method=6)
        for width in [256 if side == 512 else 192, side]:
            frame = core.resize((width, width), Image.Resampling.LANCZOS)
            frame.save(
                media / f"{model}-{width}.avif", quality=60, speed=5, subsampling="4:4:4", max_threads=4
            )
