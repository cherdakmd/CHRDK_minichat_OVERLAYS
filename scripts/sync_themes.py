#!/usr/bin/env python3
"""Sync Minichat theme presentation assets into this static OBS overlay project.

The script is deliberately offline-first: clone minichat_THEMES separately, then
point this script at that checkout. Only generated theme folders are replaced.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
THEMES_OUT = ROOT / "themes"
CATALOG_OUT = ROOT / "assets" / "themes.generated.js"
THEMEFX_JS_OUT = ROOT / "assets" / "themefx.js"
THEMEFX_CSS_OUT = ROOT / "assets" / "themefx.css"
LICENSE_OUT = THEMES_OUT / "MINICHAT_THEMES-LICENSE.txt"

# The first milestone deliberately ships six contrasting styles. `--all` can
# generate the remaining catalog without changing the overlay engine.
DEFAULT_THEMES = ["Neon", "CRT", "Space", "Cyberpunk", "Arcade", "Matrix"]
PREVIEW_COPY = {
    "Neon": "Неоновая стеклянная плашка",
    "CRT": "Телетекст и тёплое свечение",
    "Space": "Миссионный HUD и телеметрия",
    "Cyberpunk": "Срезанные углы и ночной неон",
    "Arcade": "Пиксельная аркада",
    "Matrix": "Зелёный терминал",
}


def _safe_id(value: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9_-]+", value))


def _value(properties: dict[str, Any], name: str, fallback: Any = None) -> Any:
    item = properties.get(name)
    if isinstance(item, dict):
        value = item.get("Value", fallback)
        return fallback if value in (None, "") else value
    return fallback


def _root_variables(css: str) -> dict[str, str]:
    """Read the first :root custom-property block without evaluating CSS."""
    variables: dict[str, str] = {}
    for match in re.finditer(r":root\s*\{([^}]*)\}", css, flags=re.IGNORECASE | re.DOTALL):
        for declaration in re.finditer(r"(--[\w-]+)\s*:\s*([^;]+)\s*;", match.group(1)):
            variables[declaration.group(1)] = declaration.group(2).strip()
        if variables:
            break
    return variables


def read_theme(source: Path, theme_id: str) -> dict[str, Any]:
    theme_dir = source / theme_id
    manifest_path = theme_dir / "manifest.json"
    style_path = theme_dir / "style.css"
    if not manifest_path.is_file() or not style_path.is_file():
        raise ValueError(f"{theme_id}: нужны manifest.json и style.css")

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"{manifest_path}: не удалось прочитать JSON: {exc}") from exc

    properties = manifest.get("Properties", {})
    css = style_path.read_text(encoding="utf-8-sig")
    variables = _root_variables(css)
    font = _value(properties, "Font") or variables.get("--font", "Arial, sans-serif")

    return {
        "id": theme_id,
        "name": manifest.get("Name") or theme_id,
        "description": PREVIEW_COPY.get(theme_id, "Стиль из темы Minichat"),
        "accentColor": _value(properties, "AccentColor", "#7C5CFC"),
        "backgroundColor": _value(properties, "BackgroundColor", "#10131E"),
        "backgroundOpacity": _value(properties, "BackgroundOpacity", 72),
        "textColor": _value(properties, "Color", "#F5F7FF"),
        "usernameColor": _value(properties, "ColorUserName", "#FFFFFF"),
        "borderRadius": _value(properties, "BorderRadius", 8),
        "borderWidth": _value(properties, "BorderWidth", 1),
        "fontFamily": str(font),
        "rootVariables": variables,
        "themeCss": f"themes/{theme_id}/style.css",
        "fontCss": f"themes/{theme_id}/fonts/fonts.css" if (theme_dir / "fonts" / "fonts.css").is_file() else "",
        "icon": f"themes/{theme_id}/icon.svg",
    }


def _copy_theme(source: Path, theme_id: str, target_root: Path) -> None:
    src = source / theme_id
    dest = target_root / theme_id
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)

    for name in ("manifest.json", "style.css", "icon.svg"):
        file = src / name
        if not file.is_file():
            continue
        if name == "manifest.json":
            # Upstream manifests may be CRLF; normalize generated JSON so
            # Git whitespace checks and diffs remain clean on all platforms.
            text = file.read_text(encoding="utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
            (dest / name).write_text(text, encoding="utf-8", newline="\n")
        else:
            shutil.copy2(file, dest / name)

    src_fonts = src / "fonts"
    if src_fonts.is_dir():
        shutil.copytree(src_fonts, dest / "fonts")
    # DOS stores its bundled FSEX font beside style.css; the theme stylesheet
    # uses a relative url(FSEX300.ttf), so preserve the original relative path.
    for font_file in src.iterdir():
        if font_file.is_file() and font_file.suffix.lower() in {".ttf", ".otf", ".woff", ".woff2"}:
            shutil.copy2(font_file, dest / font_file.name)


def _write_catalog(themes: list[dict[str, Any]], output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    js = "// Generated by scripts/sync_themes.py. Do not edit by hand.\n"
    js += "window.MINICHAT_OVERLAY_THEMES = "
    js += json.dumps(themes, ensure_ascii=False, indent=2)
    js += ";\n"
    output.write_text(js, encoding="utf-8")


def sync(source: Path, theme_ids: list[str], target_root: Path = THEMES_OUT,
         catalog_out: Path = CATALOG_OUT, clean: bool = False) -> list[dict[str, Any]]:
    source = source.resolve()
    if not source.is_dir():
        raise ValueError(f"Папка с minichat_THEMES не найдена: {source}")
    if not (source / "LICENSE").is_file():
        raise ValueError(f"В {source} нет LICENSE — проверьте путь к minichat_THEMES")

    unique_ids = list(dict.fromkeys(theme_ids))
    for theme_id in unique_ids:
        if not _safe_id(theme_id):
            raise ValueError(f"Недопустимый id темы: {theme_id!r}")

    catalog = [read_theme(source, theme_id) for theme_id in unique_ids]
    target_root.mkdir(parents=True, exist_ok=True)
    if clean:
        selected = set(unique_ids)
        for existing in target_root.iterdir():
            if existing.is_dir() and existing.name not in selected and (existing / "manifest.json").exists():
                shutil.rmtree(existing)

    for theme_id in unique_ids:
        _copy_theme(source, theme_id, target_root)

    shutil.copy2(source / "LICENSE", target_root / "MINICHAT_THEMES-LICENSE.txt")

    # ThemeFX is shared by all themes in the upstream project. Keep one copy
    # and fail loudly if the selected themes unexpectedly ship different FX.
    fx_sources = [source / theme_id / "effects.js" for theme_id in unique_ids]
    fx_css_sources = [source / theme_id / "effects.css" for theme_id in unique_ids]
    first_js = next((path for path in fx_sources if path.is_file()), None)
    first_css = next((path for path in fx_css_sources if path.is_file()), None)
    if not first_js or not first_css:
        raise ValueError("В выбранных темах не найдены effects.js/effects.css (ThemeFX)")
    for other in fx_sources:
        if other.is_file() and other.read_bytes() != first_js.read_bytes():
            raise ValueError(f"ThemeFX отличается между темами: {first_js.parent.name} и {other.parent.name}")
    for other in fx_css_sources:
        if other.is_file() and other.read_bytes() != first_css.read_bytes():
            raise ValueError(f"ThemeFX CSS отличается между темами: {first_css.parent.name} и {other.parent.name}")

    THEMEFX_JS_OUT.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(first_js, THEMEFX_JS_OUT)
    shutil.copy2(first_css, THEMEFX_CSS_OUT)
    _write_catalog(catalog, catalog_out)
    return catalog


def _available(source: Path) -> list[str]:
    available = sorted(
        path.name for path in source.iterdir()
        if path.is_dir() and _safe_id(path.name) and (path / "manifest.json").is_file()
    )
    # Keep the six first-phase themes at the front of the full catalog so
    # expanding it never changes the default theme or the initial test set.
    first_phase = [theme_id for theme_id in DEFAULT_THEMES if theme_id in available]
    first_phase_set = set(first_phase)
    return first_phase + [theme_id for theme_id in available if theme_id not in first_phase_set]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True,
                        help="путь к локальному checkout cherdakmd/minichat_THEMES")
    selector = parser.add_mutually_exclusive_group()
    selector.add_argument("--all", action="store_true", help="синхронизировать все найденные темы")
    selector.add_argument("--themes", nargs="+", metavar="ID",
                          help="список id тем; по умолчанию Neon CRT Space Cyberpunk Arcade Matrix")
    parser.add_argument("--clean", action="store_true",
                        help="удалить другие уже сгенерированные папки тем перед синхронизацией")
    parser.add_argument("--output", type=Path, default=THEMES_OUT,
                        help="каталог сгенерированных тем (по умолчанию ./themes)")
    parser.add_argument("--catalog", type=Path, default=CATALOG_OUT,
                        help="путь к JS-каталогу (по умолчанию ./assets/themes.generated.js)")
    args = parser.parse_args(argv)

    source = args.source.resolve()
    try:
        if args.all:
            ids = _available(source)
            if not ids:
                raise ValueError(f"В {source} не найдены темы с manifest.json")
        elif args.themes:
            ids = args.themes
        else:
            ids = DEFAULT_THEMES
        catalog = sync(source, ids, args.output.resolve(), args.catalog.resolve(), args.clean)
    except (OSError, ValueError) as exc:
        print(f"Ошибка синхронизации: {exc}", file=sys.stderr)
        return 2

    print(f"Синхронизировано тем: {len(catalog)}")
    for theme in catalog:
        print(f"  {theme['id']}: {theme['name']} · {theme['accentColor']} · {theme['fontFamily']}")
    print(f"Каталог: {args.catalog.resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
