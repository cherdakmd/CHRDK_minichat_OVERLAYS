import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class GeneratedThemeAssetsTests(unittest.TestCase):
    def test_full_catalog_keeps_the_first_phase_themes_and_local_assets(self):
        generated = (ROOT / "assets" / "themes.generated.js").read_text(encoding="utf-8")
        match = re.search(r"window\.MINICHAT_OVERLAY_THEMES\s*=\s*(\[.*\]);\s*$", generated, re.DOTALL)
        self.assertIsNotNone(match)
        themes = json.loads(match.group(1))
        ids = [theme["id"] for theme in themes]
        first_phase = ["Neon", "CRT", "Space", "Cyberpunk", "Arcade", "Matrix"]
        self.assertEqual(len(ids), 39)
        self.assertEqual(len(set(ids)), len(ids))
        self.assertEqual(ids[:len(first_phase)], first_phase)

        bundled = sorted(
            path.name for path in (ROOT / "themes").iterdir()
            if path.is_dir() and (path / "manifest.json").is_file()
        )
        self.assertEqual(set(ids), set(bundled))
        for theme in themes:
            self.assertTrue(theme["name"], theme["id"])
            self.assertTrue((ROOT / theme["themeCss"]).is_file(), theme["themeCss"])
            self.assertTrue((ROOT / theme["icon"]).is_file(), theme["icon"])
            if theme["fontCss"]:
                self.assertTrue((ROOT / theme["fontCss"]).is_file(), theme["fontCss"])

            stylesheets = [theme["themeCss"]]
            if theme["fontCss"]:
                stylesheets.append(theme["fontCss"])
            for stylesheet in stylesheets:
                css_path = ROOT / stylesheet
                css = css_path.read_text(encoding="utf-8-sig")
                for raw_url in re.findall(r"url\(\s*[\"']?([^\"')]+)", css, re.IGNORECASE):
                    asset = raw_url.strip()
                    if asset.startswith(("data:", "#", "%23")):
                        continue
                    self.assertFalse(
                        asset.lower().startswith(("http://", "https://", "//")),
                        f"{theme['id']}: external CSS asset {asset}",
                    )
                    local_path = (css_path.parent / asset.split("?", 1)[0].split("#", 1)[0]).resolve()
                    self.assertTrue(local_path.is_relative_to(ROOT), f"{theme['id']}: CSS asset escapes repository: {asset}")
                    self.assertTrue(local_path.is_file(), f"{theme['id']}: missing CSS asset {asset}")

    def test_readme_cover_and_theme_gallery_assets_exist(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn('src="docs/cover.svg"', readme)
        self.assertTrue((ROOT / "docs" / "cover.svg").is_file())
        for theme_id in ["Neon", "CRT", "Space", "Cyberpunk", "Arcade", "Matrix"]:
            self.assertIn(f'src="themes/{theme_id}/icon.svg"', readme)
            self.assertTrue((ROOT / "themes" / theme_id / "icon.svg").is_file())

    def test_builder_loads_the_searchable_theme_catalog(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        builder = (ROOT / "assets" / "builder.js").read_text(encoding="utf-8")
        self.assertIn('id="theme-search"', index)
        self.assertIn('id="theme-count"', index)
        self.assertIn('assets/theme-catalog.js', index)
        self.assertIn('ThemeCatalog.search(themes, query)', builder)
        self.assertNotIn('id="overlay-type"', index)

    def test_upstream_and_font_license_files_are_bundled(self):
        self.assertTrue((ROOT / "themes" / "MINICHAT_THEMES-LICENSE.txt").is_file())
        for name in ["Russo-One-LICENSE.txt", "Orbitron-LICENSE.txt", "Play-LICENSE.txt", "Press-Start-2P-LICENSE.txt"]:
            self.assertTrue((ROOT / "themes" / "FONT-LICENSES" / name).is_file(), name)

    def test_windows_obs_dock_launcher_uses_crlf_and_starts_the_local_server(self):
        launcher_path = ROOT / "start.bat"
        content = launcher_path.read_bytes()
        self.assertIn(b"\r\n", content)
        self.assertEqual(content.count(b"\n"), content.count(b"\r\n"))
        launcher = launcher_path.read_text(encoding="utf-8")
        self.assertIn('set "HOST=127.0.0.1"', launcher)
        self.assertIn('set "PORT=8765"', launcher)
        self.assertIn(r"node scripts\obs-control-server.js", launcher)
        self.assertIn("process.versions.node", launcher)


if __name__ == "__main__":
    unittest.main()
