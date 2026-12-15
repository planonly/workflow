# Builds public/bespoke-icons.json: every Phosphor duotone icon (MIT), under its
# Phosphor name, for the custom animations Clip Studio designs. Loaded only when
# such an animation is drawn. Same shape as icons.json: { fill, line } paths on
# a 256x256 grid.
import json, re, os
root = "node_modules/@phosphor-icons/core/assets/duotone"
out = {}
for f in sorted(os.listdir(root)):
    if not f.endswith("-duotone.svg"): continue
    name = f[:-len("-duotone.svg")]
    svg = open(os.path.join(root, f)).read()
    fill, line = [], []
    for attrs in re.findall(r"<path\s([^>]*)/?>", svg):
        m = re.search(r'\sd="([^"]*)"', " " + attrs)
        if not m: continue
        (fill if 'opacity="0.2"' in attrs else line).append(m.group(1))
    out[name] = {"fill": fill, "line": line}
# the house names too, so either works
out.update(json.load(open("src/lib/icons.json")))
json.dump(out, open("public/bespoke-icons.json", "w"), separators=(",", ":"))
print(len(out), "icons", os.path.getsize("public/bespoke-icons.json"), "bytes")
