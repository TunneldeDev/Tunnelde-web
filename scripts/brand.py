"""Recreate the layered hero illustration from the original Encore artwork."""
from pathlib import Path
from sys import argv
from PIL import Image, ImageChops, ImageDraw, ImageFilter

assets = Path(__file__).resolve().parents[1] / "apps/site/public/media"
source = Image.open(Path(argv[1]) / "Tunnelde-Encore-Cover.jpg").convert("RGB")
image = source.crop((1840, 0, 3840, 2160)).resize((1389, 1500), Image.Resampling.LANCZOS)
# Cubic outline in the designer's 860 x 930 reference frame.
outline = [(121, 314)]
def curve(a, b, c):
    p = outline[-1]
    for n in range(1, 61):
        t = n / 60
        s = 1 - t
        outline.append(tuple(s**3*p[i]+3*t*s*s*a[i]+3*s*t*t*b[i]+t**3*c[i] for i in (0,1)))

curve((118,270), (159,228), (204,226))
curve((234,225), (318,222), (346,221))
curve((382,220), (396,251), (432,273))
curve((453,273), (584,264), (615,263))
curve((658,261), (702,300), (703,347))
curve((704,408), (706,568), (707,615))
curve((707,651), (679,685), (642,690))
curve((568,700), (288,736), (249,741))
curve((189,746), (143,710), (139,655))
curve((134,591), (126,489), (121,430))
curve((120,415), (123,409), (127,398))
curve((126,378), (122,327), (121,314))

mask = Image.new('L', (3440,3720))
ImageDraw.Draw(mask).polygon([(round(x*4),round(y*4)) for x,y in outline],fill=255)
mask = mask.resize(image.size,Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(1.1))
mark=image.copy()
mark.putalpha(mask)
mark.save(assets/'aurora.webp', quality=94, method=6)
# As the logo leaves the orbit, a flat silhouette would be visible behind it.
# Feather outwards from the cut and continue the surrounding blue haze underneath.
wide = mask.filter(ImageFilter.MaxFilter(19))
def blend(value):
    t = min(1, value / 95)
    return round(255 * t * t * (3 - 2 * t))

cover = ImageChops.lighter(wide, wide.filter(ImageFilter.GaussianBlur(76)).point(blend))
radial = Image.radial_gradient('L').resize(image.size, Image.Resampling.BICUBIC)
light = Image.composite(Image.new('RGB',image.size,'#0d213d'),
                        Image.new('RGB',image.size,'#235a87'), radial)
sky = Image.composite(light,image,cover)
sky.save(assets/'orbit.webp',quality=88,method=6)
