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

    def test_every_theme_has_a_dedicated_alert_and_fundraiser_skin(self):
        generated = (ROOT / "assets" / "themes.generated.js").read_text(encoding="utf-8")
        match = re.search(r"window\.MINICHAT_OVERLAY_THEMES\s*=\s*(\[.*\]);\s*$", generated, re.DOTALL)
        self.assertIsNotNone(match)
        theme_ids = {theme["id"] for theme in json.loads(match.group(1))}
        css = (ROOT / "assets" / "overlay.css").read_text(encoding="utf-8")
        skin_matches = re.findall(
            r'body\[data-theme="([^"]+)"\]\s+\.live_event\.alert-card,\s*'
            r'body\[data-theme="([^"]+)"\]\s+\.fundraiser-card\s*\{',
            css,
        )
        self.assertTrue(all(alert_id == fundraiser_id for alert_id, fundraiser_id in skin_matches))
        skin_ids = [alert_id for alert_id, _ in skin_matches]
        self.assertEqual(len(skin_ids), len(set(skin_ids)), "each theme should have exactly one shared card skin")
        self.assertEqual(set(skin_ids), theme_ids)

    def test_builder_previews_fundraiser_as_a_separate_source(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        builder = (ROOT / "assets" / "builder.js").read_text(encoding="utf-8")
        for element_id in ["preview-goal-title", "preview-goal-current", "preview-goal-target", "preview-goal-currency"]:
            self.assertIn(f'id="{element_id}"', index)
        self.assertIn('data-preview-mode="fundraiser"', index)
        self.assertIn("const fundraiserPreview = preview && previewMode === 'fundraiser';", builder)
        self.assertIn("params.set('type', fundraiserPreview ? 'fundraiser' : 'alerts')", builder)
        self.assertIn("params.set('goalAuto', '0')", builder)
        self.assertIn("testButtons.hidden = isFundraiser", builder)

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

    def test_obs_dock_exposes_size_position_and_audio_controls(self):
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        controller = (ROOT / "assets" / "obs-panel.js").read_text(encoding="utf-8")
        overlay = (ROOT / "assets" / "overlay.js").read_text(encoding="utf-8")
        overlay_css = (ROOT / "assets" / "overlay.css").read_text(encoding="utf-8")
        overlay_html = (ROOT / "overlay.html").read_text(encoding="utf-8")
        for element_id in ["source-width", "source-height", "alert-scale", "alert-position", "alert-align", "sound-volume", "test-sound", "overlay-mode", "module-tab-alerts", "module-tab-fundraiser", "module-tab-top-donors", "overlay-source-alerts", "overlay-source-fundraiser", "overlay-source-top-donors", "module-url-alerts", "module-url-fundraiser", "module-url-top-donors", "copy-module-url-alerts", "copy-module-url-fundraiser", "copy-module-url-top-donors", "top-donors-period", "top-donors-limit", "top-donors-currency", "top-donors-test", "top-donors-reset", "active-module-description", "goal-target", "goal-current", "goal-auto", "goal-design", "goal-layout", "goal-title-position", "goal-value-format", "goal-countdown-mode", "goal-indicator-height", "goal-indicator-border-color", "goal-title-font", "goal-value-font", "goal-preset-list", "goal-preview-frame", "goal-preview-stage", "goal-preview-game-background", "export-goal-presets", "import-goal-presets", "goal-preset-file", "donation-sources-heading", "da-client-id", "da-client-secret", "connect-donationalerts", "donatepay-api-token", "connect-donatepay", "twitch-client-id", "twitch-client-secret", "twitch-channel-login", "connect-twitch", "twitch-redirect-uri", "ignore-minichat-donations", "copy-obs-url", "setup-wizard", "setup-wizard-toggle", "setup-wizard-progress", "setup-step-obs", "setup-step-provider", "setup-step-url", "setup-provider-detail", "wizard-open-obs", "wizard-open-providers", "wizard-copy-obs-url", "donationalerts-advanced", "donatepay-advanced", "twitch-advanced", "disconnect-twitch", "vklive-client-id", "vklive-client-secret", "connect-vklive", "disconnect-vklive", "vklive-webhook-key", "save-vklive-webhook-key", "vklive-webhook-target"]:
            self.assertIn(f'id="{element_id}"', panel)
        panel_ids = re.findall(r'\bid="([^"]+)"', panel)
        self.assertEqual(len(panel_ids), len(set(panel_ids)), "Dock element IDs must remain unique")
        for module_id in ["alerts", "fundraiser", "top-donors"]:
            self.assertIn(f'data-module-tab="{module_id}"', panel)
            self.assertIn(f'data-module-source="{module_id}"', panel)
            self.assertIn(f'data-module-panel="{module_id}"', panel)
        for setting in ["alertScale", "alertPosition", "alertAlign", "volume", "goalTarget", "goalCurrent", "goalAuto", "ignoreMinichatDonations", "topPeriod", "topLimit", "topCurrency"]:
            self.assertIn(f"params.set('{setting}'", controller)
        self.assertIn('role="tablist" aria-label="Модули оверлея"', panel)
        self.assertIn("const MODULES = Object.freeze({", controller)
        self.assertIn("async function switchModule(moduleId)", controller)
        self.assertIn("function renderModuleAddress(moduleId", controller)
        self.assertIn("async function copyModuleUrl(moduleId", controller)
        self.assertIn("function renderSetupWizard()", controller)
        self.assertIn("writeLocalFlag(SETUP_WIZARD_COPIED_KEY, true)", controller)
        self.assertIn("aria-controls=\"setup-wizard\"", panel)
        self.assertIn("Скопировать ссылку OBS", panel)
        self.assertIn("function renderDonationProviderStatus(result)", controller)
        self.assertIn("const providerIds = ['donationalerts', 'donatepay', 'twitch', 'vklive']", controller)
        self.assertIn("async function connectTwitch()", controller)
        self.assertIn("async function disconnectTwitch()", controller)
        self.assertIn("byId('donationalerts-advanced').open = true", controller)
        self.assertIn("byId('donatepay-advanced').open = true", controller)
        self.assertIn("byId('twitch-advanced').open = true", controller)
        self.assertIn("params.set('type', widgetType)", controller)
        self.assertIn("type: 'alerts'", controller)
        self.assertIn("type: 'fundraiser'", controller)
        self.assertIn("type: 'top-donors'", controller)
        self.assertIn("'top-donors': { id: 'top-donors'", controller)
        self.assertIn('id="fundraiser-widget"', overlay_html)
        self.assertIn('id="top-donors-widget"', overlay_html)
        self.assertIn("if (source === 'provider') recordTopDonorDonation(event)", overlay)
        self.assertIn("if (config.widgetType === 'top-donors') return", overlay)
        self.assertIn("new Engine.DonorLeaderboard()", overlay)
        self.assertIn("class DonorLeaderboard", (ROOT / "assets" / "engine.js").read_text(encoding="utf-8"))
        self.assertEqual(panel.count('class="goal-currency-suffix"'), 3)
        self.assertIn('scale(var(--alert-scale, 1))', overlay_css)
        self.assertIn('scale(var(--alert-enter-scale, 0.96))', overlay_css)
        self.assertIn("themeFx.playSound('donation')", overlay)
        self.assertIn("countFundraiserDonation(event)", overlay)
        self.assertIn("function handleProviderEvent(raw)", overlay)
        self.assertIn("Engine.normalizeRoutedEvent(raw, 'minichat'", overlay)
        self.assertIn("Engine.normalizeRoutedEvent(raw, 'provider'", overlay)
        self.assertIn("poll?controlId=", overlay)
        self.assertIn("moduleBindings: Object.fromEntries(MODULE_IDS.map", controller)
        self.assertIn("if (!state.connected && !state.sourceName && !state.sourceUrl", controller)
        self.assertIn("sourceRefreshSequence", controller)
        self.assertIn("function isSourceAssignedElsewhere(sourceName, moduleId)", controller)
        provider_server = (ROOT / "scripts" / "donation-providers.js").read_text(encoding="utf-8")
        twitch_provider = (ROOT / "scripts" / "twitch-provider.js").read_text(encoding="utf-8")
        control_server = (ROOT / "scripts" / "obs-control-server.js").read_text(encoding="utf-8")
        self.assertIn("completeDonationAlertsOAuth", provider_server)
        self.assertIn("connectDonatePay", provider_server)
        self.assertIn("TwitchProviderManager", twitch_provider)
        self.assertIn("/api/donations/donationalerts/callback", control_server)
        self.assertIn("/api/providers/twitch/callback", control_server)
        self.assertIn("/api/control/poll", control_server)
        self.assertIn("не отправляй в чат", panel)
        self.assertIn('data-goal-tab="indicator"', panel)
        self.assertIn('data-goal-tab="fonts"', panel)
        self.assertIn('data-goal-tab="design"', panel)
        self.assertIn("const GOAL_PRESETS = [", controller)
        preset_block = controller.split("const GOAL_PRESETS = [", 1)[1].split("\n  ];", 1)[0]
        preset_ids = re.findall(r"\{ id: '[^']+'", preset_block) + re.findall(r"builtInGoalPreset\('[^']+'", preset_block)
        self.assertEqual(len(preset_ids), 18)
        self.assertIn("builtInGoalPreset('sunset-wide'", preset_block)
        self.assertIn("builtInGoalPreset('terminal-vertical'", preset_block)
        self.assertIn("function saveCurrentGoalPreset()", controller)
        self.assertIn("function renameGoalPreset(presetId)", controller)
        self.assertIn("function duplicateGoalPreset(presetId)", controller)
        self.assertIn("function deleteGoalPreset(presetId)", controller)
        self.assertIn("function exportGoalPresets()", controller)
        self.assertIn("function importGoalPresetFile(file)", controller)
        self.assertIn("GoalPresetStore.mergeImport", controller)
        self.assertIn("result.importedCount", controller)
        self.assertIn('assets/goal-presets.js', panel)
        self.assertLess(panel.index('assets/goal-presets.js'), panel.index('assets/obs-panel.js'))
        self.assertIn("function updateGoalPreview()", controller)
        self.assertIn("function setGoalPreviewGameBackground(enabled, persist)", controller)
        self.assertIn("params.set('controlId', 'goal-dock-preview')", controller)
        self.assertIn("designPreviewMode", controller)
        self.assertIn('data-game-background="on"', panel)
        self.assertTrue((ROOT / "assets" / "game-preview-bg.jpg").is_file())
        self.assertIn("formatFundraiserSummary", overlay)
        self.assertIn("--goal-progress-fill", overlay_css)
        self.assertIn("card.style.removeProperty(property)", overlay)
        self.assertIn("goalCountdownMode", (ROOT / "assets" / "engine.js").read_text(encoding="utf-8"))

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
