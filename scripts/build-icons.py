# Builds src/lib/icons.json from lucide-static (ISC licence): a curated set of
# news icons, each as a list of SVG path strings on a 24x24 grid.
import json, re, os, sys
NAMES = {
 "person": "user", "people": "users", "crowd": "users-round", "building": "building-2", "capitol": "landmark", "courthouse": "landmark",
 "gavel": "gavel", "scale": "scale", "ballot": "vote", "check": "check", "x": "x", "dollar": "dollar-sign", "money": "banknote",
 "chart-up": "trending-up", "chart-down": "trending-down", "flag": "flag", "globe": "globe", "map-pin": "map-pin", "plane": "plane",
 "car": "car", "train": "train-front", "ship": "ship", "document": "file-text", "contract": "scroll-text", "clock": "clock",
 "calendar": "calendar", "shield": "shield", "police": "shield-alert", "handcuffs": "link-2", "lock": "lock", "unlock": "lock-open",
 "house": "house", "school": "school", "hospital": "hospital", "factory": "factory", "fuel": "fuel", "zap": "zap", "flame": "flame",
 "warning": "triangle-alert", "info": "info", "phone": "phone", "mail": "mail", "message": "message-square", "megaphone": "megaphone",
 "mic": "mic", "camera": "camera", "video": "video", "tv": "tv", "newspaper": "newspaper", "search": "search", "eye": "eye",
 "key": "key", "door": "door-open", "exit": "log-out", "footprints": "footprints", "route": "route", "target": "crosshair",
 "bomb": "bomb", "rocket": "rocket", "swords": "swords", "heart": "heart", "pill": "pill", "syringe": "syringe", "wheat": "wheat",
 "briefcase": "briefcase", "handshake": "handshake", "users-x": "user-x", "user-check": "user-check", "baby": "baby",
 "arrow-right": "arrow-right", "arrow-up": "arrow-up", "arrow-down": "arrow-down", "percent": "percent", "hourglass": "hourglass",
 "fence": "fence", "tent": "tent", "siren": "siren", "fingerprint": "fingerprint", "id-card": "id-card", "shirt": "shirt",
}
root = "node_modules/lucide-static/icons"
def to_paths(svg):
    out = []
    for tag, attrs in re.findall(r"<(path|circle|rect|line|polyline|polygon|ellipse)\s([^>]*)/?>", svg):
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', attrs))
        f = lambda k, d=0: float(a.get(k, d))
        if tag == "path": out.append(a["d"])
        elif tag == "circle":
            cx, cy, r = f("cx"), f("cy"), f("r"); out.append(f"M{cx-r} {cy}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0")
        elif tag == "ellipse":
            cx, cy, rx, ry = f("cx"), f("cy"), f("rx"), f("ry"); out.append(f"M{cx-rx} {cy}a{rx} {ry} 0 1 0 {2*rx} 0a{rx} {ry} 0 1 0 {-2*rx} 0")
        elif tag == "rect":
            x, y, w, h, r = f("x"), f("y"), f("width"), f("height"), f("rx")
            if r: out.append(f"M{x+r} {y}h{w-2*r}a{r} {r} 0 0 1 {r} {r}v{h-2*r}a{r} {r} 0 0 1 {-r} {r}h{-(w-2*r)}a{r} {r} 0 0 1 {-r} {-r}v{-(h-2*r)}a{r} {r} 0 0 1 {r} {-r}z")
            else: out.append(f"M{x} {y}h{w}v{h}h{-w}z")
        elif tag == "line": out.append(f"M{f('x1')} {f('y1')}L{f('x2')} {f('y2')}")
        elif tag in ("polyline", "polygon"):
            pts = a["points"].replace(",", " ").split(); d = "M" + " L".join(f"{pts[i]} {pts[i+1]}" for i in range(0, len(pts), 2))
            out.append(d + ("z" if tag == "polygon" else ""))
    return out
icons = {}
for k, n in NAMES.items():
    p = os.path.join(root, n + ".svg")
    if not os.path.exists(p): print("missing", n, file=sys.stderr); continue
    icons[k] = to_paths(open(p).read())
json.dump(icons, open("src/lib/icons.json", "w"), separators=(",", ":"))
print(len(icons), "icons", os.path.getsize("src/lib/icons.json"), "bytes")
