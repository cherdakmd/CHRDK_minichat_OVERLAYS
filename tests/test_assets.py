import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class GeneratedThemeAssetsTests(unittest.TestCase):
    def test_first_phase_catalog_points_to_local_assets(self):
        generated = (ROOT / "assets" / "themes.generated.js").read_text(encoding="utf-8")
        match = re.search(r"window\.MINICHAT_OVERLAY_THEMES\s*=\s*(\[.*\]);\s*$", generated, re.DOTALL)
        self.assertIsNotNone(match)
        themes = json.loads(match.group(1))
        self.assertEqual([theme["id"] for theme in themes], ["Neon", "CRT", "Space", "Cyberpunk", "Arcade", "Matrix"])
        for theme in themes:
            self.assertTrue((ROOT / theme["themeCss"]).is_file(), theme["themeCss"])
            self.assertTrue((ROOT / theme["icon"]).is_file(), theme["icon"])
            if theme["fontCss"]:
                self.assertTrue((ROOT / theme["fontCss"]).is_file(), theme["fontCss"])

    def test_readme_cover_and_theme_gallery_assets_exist(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn('src="docs/cover.svg"', readme)
        self.assertTrue((ROOT / "docs" / "cover.svg").is_file())
        for theme_id in ["Neon", "CRT", "Space", "Cyberpunk", "Arcade", "Matrix"]:
            self.assertIn(f'src="themes/{theme_id}/icon.svg"', readme)
            self.assertTrue((ROOT / "themes" / theme_id / "icon.svg").is_file())

    def test_upstream_and_font_license_files_are_bundled(self):
        self.assertTrue((ROOT / "themes" / "MINICHAT_THEMES-LICENSE.txt").is_file())
        for name in ["Russo-One-LICENSE.txt", "Orbitron-LICENSE.txt", "Play-LICENSE.txt", "Press-Start-2P-LICENSE.txt"]:
            self.assertTrue((ROOT / "themes" / "FONT-LICENSES" / name).is_file(), name)


if __name__ == "__main__":
    unittest.main()
