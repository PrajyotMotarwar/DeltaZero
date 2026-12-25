"""Extract all 22 F1 GLB models to public/assets/cars and build the Car Asset Registry."""
import json
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
F1_CARS_DIR = ROOT / "F1" / "F1 cars"
PUBLIC_CARS_DIR = ROOT / "public" / "assets" / "cars"
REGISTRY_PATH = ROOT / "assets" / "cars" / "registry.json"
PUBLIC_REGISTRY_PATH = PUBLIC_CARS_DIR / "registry.json"

FEATURED_SLUGS = {"2026-aston-martin-amr26", "2026-audi-r26", "2026-mclaren-mcl40"}


def main() -> None:
    PUBLIC_CARS_DIR.mkdir(parents=True, exist_ok=True)
    REGISTRY_PATH.parent.mkdir(parents=True, exist_ok=True)

    registry = []

    # 1. Standalone 2026 Red Bull RB22
    rb22_src = F1_CARS_DIR / "2026_redbull_rb22.glb"
    if rb22_src.exists():
        rb22_dst = PUBLIC_CARS_DIR / "2026_redbull_rb22.glb"
        if not rb22_dst.exists():
            shutil.copy2(rb22_src, rb22_dst)
        registry.append({
            "id": "2026-rb22",
            "name": "2026 Red Bull RB22",
            "team": "Red Bull Racing",
            "season": 2026,
            "format": "glb",
            "asset_type": "Visual 3D Mesh (GLB)",
            "url": "/assets/cars/2026_redbull_rb22.glb",
            "source_path": "F1/F1 cars/2026_redbull_rb22.glb",
            "size_bytes": rb22_src.stat().st_size,
            "featured": True,
            "coordinate_system": "glTF Right-Handed Y-Up (meters)",
            "license": "Unverified (check source page)",
            "attribution": "F1/F1 cars collection",
            "simulation_compatibility": "Visual mesh only; uses configurable DeltaZero physics profile",
            "specs": {"regulation_era": "2026", "dry_mass_kg": 768.0},
        })

    # 2. Extract every unique car .zip in F1/F1 cars/
    if F1_CARS_DIR.exists():
        for item in sorted(F1_CARS_DIR.iterdir()):
            if item.suffix.lower() != ".zip" or "(1)" in item.name:
                continue
            slug = item.stem
            with zipfile.ZipFile(item) as zf:
                glbs = [n for n in zf.namelist() if n.lower().endswith(".glb")]
                if not glbs:
                    continue
                inner_glb = glbs[0]
                out_filename = f"{slug}.glb"
                out_path = PUBLIC_CARS_DIR / out_filename
                if not out_path.exists():
                    with zf.open(inner_glb) as src, open(out_path, "wb") as dst:
                        shutil.copyfileobj(src, dst)

            year_prefix = int(slug[:4]) if slug[:4].isdigit() else None
            display_name = slug.replace("-", " ").title()
            registry.append({
                "id": slug,
                "name": display_name,
                "team": display_name,
                "season": year_prefix,
                "format": "glb",
                "asset_type": "Visual 3D Mesh (GLB)",
                "url": f"/assets/cars/{out_filename}",
                "source_path": f"F1/F1 cars/{item.name}",
                "size_bytes": out_path.stat().st_size,
                "featured": slug in FEATURED_SLUGS,
                "coordinate_system": "glTF Right-Handed Y-Up (meters)",
                "license": "CC BY (Sketchfab)",
                "attribution": "Dave Love (Sketchfab: Tyler_Dave)",
                "simulation_compatibility": "Visual mesh only; uses configurable DeltaZero physics profile",
                "specs": {"regulation_era": str(year_prefix) if year_prefix else "Special"},
            })

    # Sort newest first (2026 at top)
    registry.sort(key=lambda c: (-(c["season"] or 0), c["name"]))
    payload = json.dumps(registry, indent=2)
    REGISTRY_PATH.write_text(payload, encoding="utf-8")
    PUBLIC_REGISTRY_PATH.write_text(payload, encoding="utf-8")
    print(f"Extracted and registered {len(registry)} GLB car models to public/assets/cars/.")


if __name__ == "__main__":
    main()
