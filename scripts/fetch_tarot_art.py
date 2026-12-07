"""Download public-domain Rider-Waite-Smith (1909) card scans from Wikimedia Commons.
Run: python3 scripts/fetch_tarot_art.py   (throttled to respect Wikimedia rate limits)"""
import os, sys, time, urllib.request, urllib.parse
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "cards", "tarot")
MAJORS = ["Fool","Magician","High Priestess","Empress","Emperor","Hierophant","Lovers","Chariot","Strength","Hermit","Wheel of Fortune","Justice","Hanged Man","Death","Temperance","Devil","Tower","Star","Moon","Sun","Judgement","World"]
files = {f"major_{i:02d}": f"RWS Tarot {i:02d} {n}.jpg" for i, n in enumerate(MAJORS)}
for suit, prefix in [("wands","Wands"),("cups","Cups"),("swords","Swords"),("pentacles","Pents")]:
    for r in range(1, 15):
        files[f"{suit}_{r:02d}"] = f"{prefix}{r:02d}.jpg"
ALT = {"wands_09": "Tarot Nine of Wands.jpg"}
UA = {"User-Agent": "OraculoApp/0.1 (art fetch; contact: dev@example.com)"}
def get(name):
    url = "https://commons.wikimedia.org/wiki/Special:FilePath/" + urllib.parse.quote(name) + "?width=360"
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read()
failed = []
for key, name in files.items():
    path = os.path.join(OUT, key + ".jpg")
    if os.path.exists(path): continue
    for cand in [name, ALT.get(key)]:
        if not cand: continue
        try:
            data = get(cand); open(path, "wb").write(data); print("ok", key); break
        except Exception as e:
            print("fail", key, cand, e)
        finally:
            time.sleep(1.5)
    else:
        failed.append(key)
print("FAILED:", failed)
