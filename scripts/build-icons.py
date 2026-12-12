# Builds src/lib/icons.json from Phosphor Icons (MIT): a curated set of news
# icons in the duotone style. Each icon is { fill: [paths], line: [paths] } on a
# 256x256 grid: "fill" is the soft inner shape, "line" the solid outline.
import json, re, os, sys
NAMES = {
 "person": "user", "people": "users", "crowd": "users-three", "building": "buildings", "capitol": "bank", "courthouse": "bank",
 "gavel": "gavel", "scale": "scales", "ballot": "check-square", "check": "check-circle", "x": "x-circle", "dollar": "currency-dollar",
 "money": "money", "chart-up": "trend-up", "chart-down": "trend-down", "flag": "flag", "globe": "globe-hemisphere-west", "map-pin": "map-pin",
 "plane": "airplane-tilt", "car": "car", "train": "train", "ship": "boat", "document": "file-text", "contract": "scroll", "clock": "clock",
 "calendar": "calendar-blank", "shield": "shield", "police": "shield-warning", "handcuffs": "link", "lock": "lock", "unlock": "lock-open",
 "house": "house", "school": "graduation-cap", "hospital": "first-aid", "factory": "factory", "fuel": "gas-pump", "zap": "lightning", "flame": "fire",
 "warning": "warning", "info": "info", "phone": "phone", "mail": "envelope", "message": "chat-text", "megaphone": "megaphone",
 "mic": "microphone", "camera": "camera", "video": "video-camera", "tv": "television", "newspaper": "newspaper", "search": "magnifying-glass", "eye": "eye",
 "key": "key", "door": "door-open", "exit": "sign-out", "footprints": "footprints", "route": "path", "target": "crosshair",
 "bomb": "bomb", "rocket": "rocket", "swords": "sword", "heart": "heart", "pill": "pill", "syringe": "syringe", "wheat": "grains",
 "briefcase": "briefcase", "handshake": "handshake", "users-x": "user-minus", "user-check": "user-check", "baby": "baby",
 "arrow-right": "arrow-right", "arrow-up": "arrow-up", "arrow-down": "arrow-down", "percent": "percent", "hourglass": "hourglass",
 "fence": "fence", "tent": "tent", "siren": "siren", "fingerprint": "fingerprint", "id-card": "identification-card", "shirt": "t-shirt",
 "vote": "envelope-simple", "prison": "lock-key", "court": "gavel", "cctv": "security-camera", "passport": "identification-badge",
 "oil": "drop", "chart": "chart-bar", "pie": "chart-pie", "crown": "crown", "church": "church", "virus": "virus", "tank": "truck",
 "memorial": "flower-tulip", "ambulance": "ambulance", "injury": "bandaids", "grief": "heart-break", "assault": "hand-fist", "knife": "knife", "medical": "first-aid-kit",
}
root = "node_modules/@phosphor-icons/core/assets/duotone"
icons = {}
for k, n in NAMES.items():
    p = os.path.join(root, n + "-duotone.svg")
    if not os.path.exists(p): print("missing", k, n, file=sys.stderr); continue
    svg = open(p).read()
    fill, line = [], []
    for attrs in re.findall(r"<path\s([^>]*)/?>", svg):
        d = re.search(r'\sd="([^"]*)"', " " + attrs).group(1)
        (fill if 'opacity="0.2"' in attrs else line).append(d)
    icons[k] = {"fill": fill, "line": line}
json.dump(icons, open("src/lib/icons.json", "w"), separators=(",", ":"))
print(len(icons), "icons", os.path.getsize("src/lib/icons.json"), "bytes")
