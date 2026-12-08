import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "sync_themes.py"
spec = importlib.util.spec_from_file_location("sync_themes", SCRIPT)
sync_themes = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(sync_themes)


class ThemeSyncParsingTests(unittest.TestCase):
    def test_reads_manifest_defaults_and_font_from_css(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            theme = root / "TestTheme"
            theme.mkdir()
            (theme / "manifest.json").write_text(json.dumps({
                "Name": "Test Theme",
                "Properties": {
                    "AccentColor": {"Value": "#12ABEF"},
                    "BackgroundColor": {"Value": "#010203"},
                    "BackgroundOpacity": {"Value": 64},
                    "Color": {"Value": "#FFFFFF"},
                },
            }), encoding="utf-8")
            (theme / "style.css").write_text(":root { --font: 'Local Display', Arial, sans-serif; --glow: 4; }", encoding="utf-8")

            result = sync_themes.read_theme(root, "TestTheme")
            self.assertEqual(result["name"], "Test Theme")
            self.assertEqual(result["accentColor"], "#12ABEF")
            self.assertEqual(result["backgroundOpacity"], 64)
            self.assertEqual(result["fontFamily"], "'Local Display', Arial, sans-serif")
            self.assertEqual(result["rootVariables"]["--glow"], "4")
            self.assertEqual(result["themeCss"], "themes/TestTheme/style.css")

    def test_missing_optional_properties_fall_back_safely(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            theme = root / "Bare"
            theme.mkdir()
            (theme / "manifest.json").write_text('{"Properties":{}}', encoding="utf-8")
            (theme / "style.css").write_text(".text { color: white; }", encoding="utf-8")

            result = sync_themes.read_theme(root, "Bare")
            self.assertEqual(result["accentColor"], "#7C5CFC")
            self.assertEqual(result["backgroundColor"], "#10131E")
            self.assertEqual(result["fontFamily"], "Arial, sans-serif")

    def test_safe_ids_and_root_variables(self):
        self.assertTrue(sync_themes._safe_id("Neon_2"))
        self.assertFalse(sync_themes._safe_id("../Neon"))
        self.assertFalse(sync_themes._safe_id("Neon/Bad"))
        parsed = sync_themes._root_variables("body{} :root { --font: Arial, sans-serif; --weight: 700; }")
        self.assertEqual(parsed, {"--font": "Arial, sans-serif", "--weight": "700"})

    def test_default_set_is_six_distinct_theme_ids(self):
        self.assertEqual(len(sync_themes.DEFAULT_THEMES), 6)
        self.assertEqual(len(set(sync_themes.DEFAULT_THEMES)), 6)

    def test_all_catalog_keeps_first_phase_themes_in_front(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            theme_ids = ["Zulu", "Arcade", "Matrix", "Neon", "Alpha", "CRT", "Cyberpunk", "Space"]
            for theme_id in theme_ids:
                theme = root / theme_id
                theme.mkdir()
                (theme / "manifest.json").write_text("{}", encoding="utf-8")

            ordered = sync_themes._available(root)
            first_phase = [theme_id for theme_id in sync_themes.DEFAULT_THEMES if theme_id in theme_ids]
            remaining = sorted(set(theme_ids) - set(first_phase))
            self.assertEqual(ordered, first_phase + remaining)


if __name__ == "__main__":
    unittest.main()
