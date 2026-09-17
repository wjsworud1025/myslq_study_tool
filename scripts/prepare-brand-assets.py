from PIL import Image, ImageOps
from pathlib import Path
root = Path(__file__).resolve().parent.parent / 'build'
icon = Image.open(root / 'icon-source.png').convert('RGBA')
icon.save(root / 'icon.ico', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
icon.resize((256,256), Image.Resampling.LANCZOS).save(root / 'icon.png')
art = Image.open(root / 'installer-source.png').convert('RGB')
ImageOps.fit(art, (164,314), method=Image.Resampling.LANCZOS).save(root / 'installerSidebar.bmp')
print('Icon ICO/PNG and NSIS 164x314 RGB bitmap ready')
