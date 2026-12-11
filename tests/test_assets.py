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

    def test_builder_previews_fundraiser_top_donors_and_recent_donations_as_separate_sources(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        builder = (ROOT / "assets" / "builder.js").read_text(encoding="utf-8")
        overlay = (ROOT / "assets" / "overlay.js").read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "material-ui.css").read_text(encoding="utf-8")
        for element_id in ["preview-goal-title", "preview-goal-current", "preview-goal-target", "preview-goal-currency", "preview-top-title", "preview-top-period", "preview-top-limit", "preview-top-currency", "preview-top-metric", "preview-top-layout", "preview-recent-title", "preview-recent-limit", "preview-recent-layout"]:
            self.assertIn(f'id="{element_id}"', index)
        for mode in ["alerts", "fundraiser", "top-donors", "recent-donations"]:
            self.assertIn(f'data-preview-mode="{mode}"', index)
        self.assertIn("const fundraiserPreview = preview && previewMode === 'fundraiser';", builder)
        self.assertIn("const topDonorsPreview = preview && previewMode === 'top-donors';", builder)
        self.assertIn("const recentDonationsPreview = preview && previewMode === 'recent-donations';", builder)
        self.assertIn("params.set('type', fundraiserPreview ? 'fundraiser' : topDonorsPreview ? 'top-donors' : recentDonationsPreview ? 'recent-donations' : 'alerts')", builder)
        self.assertIn("params.set('recentLimit', byId('preview-recent-limit').value)", builder)
        self.assertIn("params.set('recentTitle', byId('preview-recent-title').value.trim().slice(0, 80) || 'Последние донаты')", builder)
        self.assertIn("params.set('recentLayout', byId('preview-recent-layout').value)", builder)
        self.assertIn("params.set('goalAuto', '0')", builder)
        self.assertIn("params.set('topPeriod', byId('preview-top-period').value)", builder)
        self.assertIn("params.set('topLimit', byId('preview-top-limit').value)", builder)
        self.assertIn("params.set('topCurrency', byId('preview-top-currency').value.trim().slice(0, 8) || '₽')", builder)
        self.assertIn("params.set('topTitle', byId('preview-top-title').value.trim().slice(0, 80) || 'Топ донатеров')", builder)
        self.assertIn("params.set('topMetric', byId('preview-top-metric').value)", builder)
        self.assertIn("params.set('topLayout', byId('preview-top-layout').value)", builder)
        self.assertIn("params.set('sourceMode', preview ? 'providers' : 'both')", builder)
        self.assertIn("const demoEnabled = topDonorsPreview ? false : preview || byId('demo-mode').checked;", builder)
        self.assertIn(".top-donors-preview-fields[hidden]", styles)
        self.assertIn(".recent-donations-preview-fields[hidden]", styles)
        self.assertIn("testButtons.hidden = previewMode !== 'alerts'", builder)
        self.assertIn("topDonorsPreviewFields.hidden = !isTopDonors", builder)
        self.assertIn("recentDonationsPreviewFields.hidden = !isRecentDonations", builder)
        self.assertIn("if (config.preview) seedPreviewDonorLeaderboard();", overlay)
        self.assertIn("function seedPreviewDonorLeaderboard()", overlay)
        self.assertIn("donorLeaderboard.recordDonation", overlay)
        self.assertIn("if (config.preview) seedPreviewRecentDonations();", overlay)
        self.assertIn("function seedPreviewRecentDonations()", overlay)
        self.assertIn("recentDonations.recordDonation", overlay)
        self.assertIn("const initialState = config.demo || previewingTopDonors", overlay)
        self.assertIn("providerOnly ? 'provider-only' : 'connecting'", overlay)

    def test_alert_animation_designer_offers_fifteen_families_and_three_substyles(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        builder = (ROOT / "assets" / "builder.js").read_text(encoding="utf-8")
        dock = (ROOT / "assets" / "obs-panel.js").read_text(encoding="utf-8")
        designer = (ROOT / "assets" / "animation-designer.js").read_text(encoding="utf-8")
        engine = (ROOT / "assets" / "engine.js").read_text(encoding="utf-8")
        animation_css = (ROOT / "assets" / "alert-animations.css").read_text(encoding="utf-8")
        self.assertIn('id="animation-customizations"', index)
        self.assertIn('id="alert-animation-settings"', panel)
        self.assertIn('assets/animation-designer.js', index)
        self.assertIn('assets/animation-designer.js', panel)
        self.assertIn('assets/animation-designer.css', index)
        self.assertIn('assets/animation-designer.css', panel)
        self.assertIn('assets/alert-animations.css', (ROOT / "overlay.html").read_text(encoding="utf-8"))
        self.assertIn("animationDesigner.writeParams(params, animationCustomizations)", builder)
        self.assertIn("AnimationDesigner.writeParams(params, byId('alert-animation-settings'))", dock)
        self.assertIn("data-kind-animation", designer)
        self.assertIn("data-kind-animation-variant", designer)
        self.assertIn("const ALERT_ANIMATIONS = Object.freeze([", engine)
        animation_ids = ["flash", "cloud", "lightning", "slide", "drop", "rise", "pop", "zoom", "glitch", "spin", "flip", "ripple", "dissolve", "bounce", "spotlight"]
        for animation_id in animation_ids:
            self.assertIn(f"id: '{animation_id}'", engine)
            self.assertIn(f'data-animation="{animation_id}"', animation_css)
            self.assertIn(f'alert-enter-{animation_id}', animation_css)
            self.assertIn(f'alert-exit-{animation_id}', animation_css)

    def test_alert_card_layouts_and_content_controls_are_integrated_end_to_end(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        builder = (ROOT / "assets" / "builder.js").read_text(encoding="utf-8")
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        dock = (ROOT / "assets" / "obs-panel.js").read_text(encoding="utf-8")
        overlay = (ROOT / "assets" / "overlay.js").read_text(encoding="utf-8")
        engine = (ROOT / "assets" / "engine.js").read_text(encoding="utf-8")
        layouts = (ROOT / "assets" / "alert-layouts.css").read_text(encoding="utf-8")
        editor_css = (ROOT / "assets" / "card-editor.css").read_text(encoding="utf-8")
        overlay_html = (ROOT / "overlay.html").read_text(encoding="utf-8")

        layout_ids = ["classic", "compact", "banner", "centered", "bubble", "minimal", "poster", "split", "glass", "ticket", "terminal", "stacked"]
        self.assertIn('id="alert-layout-picker"', index)
        self.assertIn('id="alert-surface-picker"', index)
        self.assertIn('assets/card-editor.css', index)
        self.assertRegex(index, r'href="assets/card-editor\.css\?v=[^"]+"')
        self.assertRegex(index, r'<script src="assets/engine\.js\?v=[^"]+"')
        self.assertRegex(index, r'<script src="assets/builder\.js\?v=[^"]+"')
        self.assertIn('class="alert-layout-rail"', index)
        self.assertIn('role="tablist" aria-label="Параметры карточки"', index)
        self.assertIn(".alert-layout-rail { display: flex", editor_css)
        self.assertIn("Engine.ALERT_LAYOUTS.forEach((layout, index)", builder)
        for layout_id in layout_ids:
            self.assertIn(f'id: \'{layout_id}\'', engine)
            self.assertIn(f'value="{layout_id}"', panel)
            if layout_id != "classic":
                self.assertIn(f'data-alert-layout="{layout_id}"', layouts)
        self.assertRegex(overlay_html, r'href="assets/alert-layouts\.css\?v=[^"]+"')
        self.assertRegex(overlay_html, r'<script src="assets/overlay\.js\?v=[^"]+"')
        self.assertIn("params.set('previewBuild', 'four-widgets-preview-1')", builder)

        for element_id in ["alert-layout-count", "alert-layout-prev", "alert-layout-next", "alert-layout-selected-title", "alert-design-tab-appearance", "alert-design-tab-content", "alert-width", "alert-radius", "alert-radius-auto", "alert-padding", "alert-padding-auto", "alert-show-message", "alert-show-amount", "alert-show-badge", "alert-show-footer", "alert-show-brand", "alert-show-eyebrow"]:
            self.assertIn(f'id="{element_id}"', index)
        for element_id in ["alert-layout", "alert-surface", "alert-width", "alert-radius", "alert-radius-auto", "alert-padding", "alert-padding-auto", "alert-show-message", "alert-show-amount", "alert-show-badge", "alert-show-footer", "alert-show-brand", "alert-show-eyebrow"]:
            self.assertIn(f'id="{element_id}"', panel)
        for parameter in ["alertLayout", "alertWidth", "alertSurface", "alertRadius", "alertPadding", "showAlertMessage", "showAlertAmount", "showAlertBadge", "showAlertFooter", "showAlertBrand", "showAlertEyebrow"]:
            self.assertIn(f"params.set('{parameter}'", builder)
            self.assertIn(f"params.set('{parameter}'", dock)
        self.assertIn("config.alertLayout || 'classic'", overlay)
        self.assertIn("config.alertShowMessage ? '1' : '0'", overlay)
        self.assertIn('data-show-message="0"', layouts)
        self.assertIn('data-show-amount="0"', layouts)
        self.assertIn('data-show-badge="0"', layouts)
        self.assertIn('data-show-footer="0"', layouts)
        self.assertIn('data-show-brand="0"', layouts)
        self.assertIn('data-show-eyebrow="0"', layouts)
        self.assertIn("type: 'alert-design'", builder)
        self.assertIn("type === 'alert-design'", overlay)
        self.assertIn("scheduleCardUpdate()", builder)
        self.assertIn("if (cardOnly && previewReady && previewFrame.contentWindow)", builder)

    def test_builder_alert_design_tabs_support_roving_focus_and_keyboard_navigation(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        builder = (ROOT / "assets" / "builder.js").read_text(encoding="utf-8")

        self.assertRegex(
            index,
            r'<button id="alert-design-tab-appearance"[^>]*tabindex="0"[^>]*aria-selected="true"[^>]*aria-controls="alert-design-panel-appearance"',
        )
        self.assertRegex(
            index,
            r'<button id="alert-design-tab-content"[^>]*tabindex="-1"[^>]*aria-selected="false"[^>]*aria-controls="alert-design-panel-content"',
        )
        self.assertIn("['ArrowLeft', 'ArrowRight', 'Home', 'End']", builder)
        self.assertIn("(index + 1) % buttons.length", builder)
        self.assertIn("(index - 1 + buttons.length) % buttons.length", builder)
        self.assertIn("button.tabIndex = active ? 0 : -1", builder)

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

    def test_direct_platform_connection_is_discoverable_and_can_disable_minichat(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        controller = (ROOT / "assets" / "obs-panel.js").read_text(encoding="utf-8")
        engine = (ROOT / "assets" / "engine.js").read_text(encoding="utf-8")
        overlay = (ROOT / "assets" / "overlay.js").read_text(encoding="utf-8")
        server = (ROOT / "scripts" / "obs-control-server.js").read_text(encoding="utf-8")
        self.assertIn('id="connect-providers-link"', index)
        self.assertIn('http://127.0.0.1:8765/obs-panel.html#donation-sources', index)
        self.assertIn('id="header-open-providers"', panel)
        self.assertIn('id="donation-sources"', panel)
        self.assertIn("БЕЗ MINICHAT", panel)
        self.assertIn('id="event-source-mode"', panel)
        self.assertIn('value="providers">Только платформы — без MiniChat', panel)
        self.assertIn("eventSourceMode: widgetType === 'top-donors'", engine)
        self.assertIn("params.set('sourceMode', eventSourceMode)", controller)
        self.assertIn("if (config.widgetType === 'top-donors' || config.eventSourceMode === 'providers') return", overlay)
        self.assertIn("if (config.eventSourceMode === 'minichat'", overlay)
        self.assertIn("'provider-only'", server)

    def test_all_widgets_share_settings_design_tabs_and_synthetic_preview(self):
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        controller = (ROOT / "assets" / "obs-panel.js").read_text(encoding="utf-8")
        overlay = (ROOT / "assets" / "overlay.js").read_text(encoding="utf-8")
        engine = (ROOT / "assets" / "engine.js").read_text(encoding="utf-8")
        overlay_css = (ROOT / "assets" / "overlay.css").read_text(encoding="utf-8")

        self.assertIn('role="tablist" aria-label="Настройки и дизайн виджета"', panel)
        self.assertIn('data-control-tab="settings"', panel)
        self.assertIn('data-control-tab="design"', panel)
        for widget_id in ["alerts-settings", "fundraiser-settings", "top-donors-settings", "recent-donations-settings"]:
            self.assertIn(f'id="{widget_id}"', panel)
        self.assertIn("function selectControlTab(tabName)", controller)
        self.assertIn("function updateGoalPreview()", controller)
        self.assertIn("params.set('sourceMode', 'providers')", controller)
        self.assertIn("params.set('demo', '1')", controller)
        self.assertIn("params.set('preview', '1')", controller)
        self.assertIn("if (config.preview) return false", overlay)
        self.assertIn("topDonorsMetric", engine)
        self.assertIn("recentDonationsLayout", engine)
        self.assertIn("data-layout=\"cards\"", overlay_css)
        self.assertIn("data-layout=\"minimal\"", overlay_css)
        self.assertIn("статичным списком, не тикером", panel)

    def test_obs_dock_tablists_support_roving_focus_and_keyboard_navigation(self):
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        controller = (ROOT / "assets" / "obs-panel.js").read_text(encoding="utf-8")

        self.assertIn("function handleTabListKeydown(event, selector, onSelect)", controller)
        for selector in ["[data-module-tab]", "[data-control-tab]", "[data-goal-tab]"]:
            self.assertIn(f"'{selector}'", controller)
        self.assertIn("['ArrowLeft', 'ArrowRight', 'Home', 'End']", controller)
        self.assertIn("(currentIndex + 1) % tabs.length", controller)
        self.assertIn("(currentIndex - 1 + tabs.length) % tabs.length", controller)
        self.assertIn("button.tabIndex = active ? 0 : -1", controller)

        goal_tabs = ["elements", "indicator", "fonts", "design"]
        for tab_name in goal_tabs:
            self.assertRegex(
                panel,
                rf'<button id="goal-tab-trigger-{tab_name}"[^>]*aria-controls="goal-tab-{tab_name}"[^>]*data-goal-tab="{tab_name}"',
            )
            self.assertRegex(
                panel,
                rf'<div id="goal-tab-{tab_name}"[^>]*aria-labelledby="goal-tab-trigger-{tab_name}"[^>]*data-goal-panel="{tab_name}"',
            )

    def test_obs_dock_exposes_size_position_and_audio_controls(self):
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        controller = (ROOT / "assets" / "obs-panel.js").read_text(encoding="utf-8")
        overlay = (ROOT / "assets" / "overlay.js").read_text(encoding="utf-8")
        overlay_css = (ROOT / "assets" / "overlay.css").read_text(encoding="utf-8")
        overlay_html = (ROOT / "overlay.html").read_text(encoding="utf-8")
        for element_id in ["source-width", "source-height", "alert-scale", "alert-position", "alert-align", "sound-volume", "test-sound", "overlay-mode", "module-tab-alerts", "module-tab-fundraiser", "module-tab-top-donors", "module-tab-recent-donations", "overlay-source-alerts", "overlay-source-fundraiser", "overlay-source-top-donors", "overlay-source-recent-donations", "module-url-alerts", "module-url-fundraiser", "module-url-top-donors", "module-url-recent-donations", "copy-module-url-alerts", "copy-module-url-fundraiser", "copy-module-url-top-donors", "copy-module-url-recent-donations", "recent-donations-limit", "recent-donations-title", "recent-donations-layout", "recent-donations-test", "recent-donations-reset", "top-donors-period", "top-donors-limit", "top-donors-currency", "top-donors-title", "top-donors-metric", "top-donors-layout", "top-donors-show-rank", "top-donors-show-count", "top-donors-test", "top-donors-reset", "active-module-description", "control-tab-settings", "control-tab-design", "control-panel-settings", "control-panel-design", "widget-preview-caption", "goal-target", "goal-current", "goal-auto", "goal-design", "goal-layout", "goal-title-position", "goal-value-format", "goal-countdown-mode", "goal-indicator-height", "goal-indicator-border-color", "goal-title-font", "goal-value-font", "goal-preset-list", "goal-preview-frame", "goal-preview-stage", "goal-preview-game-background", "export-goal-presets", "import-goal-presets", "goal-preset-file", "donation-sources-heading", "da-client-id", "da-client-secret", "connect-donationalerts", "donatepay-api-token", "connect-donatepay", "twitch-client-id", "twitch-client-secret", "twitch-channel-login", "connect-twitch", "twitch-redirect-uri", "ignore-minichat-donations", "copy-obs-url", "setup-wizard", "setup-wizard-toggle", "setup-wizard-progress", "setup-step-obs", "setup-step-provider", "setup-step-url", "setup-provider-detail", "wizard-open-obs", "wizard-open-providers", "wizard-copy-obs-url", "donationalerts-advanced", "donatepay-advanced", "twitch-advanced", "disconnect-twitch", "vklive-client-id", "vklive-client-secret", "connect-vklive", "disconnect-vklive", "vklive-webhook-key", "save-vklive-webhook-key", "vklive-webhook-target", "provider-event-heading", "provider-event-count", "provider-event-empty", "provider-event-list"]:
            self.assertIn(f'id="{element_id}"', panel)
        panel_ids = re.findall(r'\bid="([^"]+)"', panel)
        self.assertEqual(len(panel_ids), len(set(panel_ids)), "Dock element IDs must remain unique")
        for module_id in ["alerts", "fundraiser", "top-donors", "recent-donations"]:
            self.assertIn(f'data-module-tab="{module_id}"', panel)
            self.assertIn(f'data-module-source="{module_id}"', panel)
            self.assertIn(f'data-module-panel="{module_id}"', panel)
        for setting in ["alertScale", "alertPosition", "alertAlign", "volume", "goalTarget", "goalCurrent", "goalAuto", "ignoreMinichatDonations", "topPeriod", "topLimit", "topCurrency", "topTitle", "topMetric", "topLayout", "topRank", "topCount", "recentLimit", "recentTitle", "recentLayout"]:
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
        self.assertIn("function renderProviderEventLog(events)", controller)
        self.assertIn("function createProviderEventRow(event)", controller)
        self.assertIn("event.kind === 'donation' && ['donationalerts', 'donatepay'].includes(event.provider)", controller)
        self.assertIn("const providerIds = ['donationalerts', 'donatepay', 'twitch', 'vklive']", controller)
        self.assertIn("async function connectTwitch()", controller)
        self.assertIn("async function disconnectTwitch()", controller)
        self.assertIn("new URL(loginUrl.searchParams.get('redirectTo') || '')", controller)
        self.assertIn("http://localhost:42424/DonationAlerts", panel)
        self.assertIn("http://localhost:42424/Twitch", panel)
        self.assertIn("byId('donationalerts-advanced').open = true", controller)
        self.assertIn("byId('donatepay-advanced').open = true", controller)
        self.assertIn("byId('twitch-advanced').open = true", controller)
        self.assertIn("params.set('type', widgetType)", controller)
        self.assertIn("type: 'alerts'", controller)
        self.assertIn("type: 'fundraiser'", controller)
        self.assertIn("type: 'top-donors'", controller)
        self.assertIn("'top-donors': { id: 'top-donors'", controller)
        self.assertIn("type: 'recent-donations'", controller)
        self.assertIn("'recent-donations': { id: 'recent-donations'", controller)
        self.assertIn('id="fundraiser-widget"', overlay_html)
        self.assertIn('id="top-donors-widget"', overlay_html)
        self.assertIn('id="recent-donations-widget"', overlay_html)
        self.assertIn("if (source === 'provider') recordTopDonorDonation(event)", overlay)
        self.assertIn("if (event.kind === 'donation') recordRecentDonation(event)", overlay)
        self.assertIn("if (config.widgetType === 'top-donors' || config.eventSourceMode === 'providers') return", overlay)
        self.assertIn("new Engine.DonorLeaderboard()", overlay)
        self.assertIn("new Engine.RecentDonations()", overlay)
        engine = (ROOT / "assets" / "engine.js").read_text(encoding="utf-8")
        self.assertIn("class DonorLeaderboard", engine)
        self.assertIn("class RecentDonations", engine)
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
        self.assertIn("const MAX_RECENT_PROVIDER_EVENTS = 30", control_server)
        self.assertIn("recentEvents: recentProviderEvents", control_server)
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
        preview_builder = controller[controller.index("function updateGoalPreview()") : controller.index("function scheduleGoalPreview()")]
        self.assertNotIn("params.set('controlId'", preview_builder)
        self.assertIn("params.set('sourceMode', 'providers')", preview_builder)
        self.assertIn("designPreviewMode", controller)
        self.assertIn('data-game-background="on"', panel)
        self.assertTrue((ROOT / "assets" / "game-preview-bg.jpg").is_file())
        self.assertIn("formatFundraiserSummary", overlay)
        self.assertIn("--goal-progress-fill", overlay_css)
        self.assertIn("card.style.removeProperty(property)", overlay)
        self.assertIn("goalCountdownMode", (ROOT / "assets" / "engine.js").read_text(encoding="utf-8"))

    def test_builder_and_obs_dock_use_the_shared_material_ui_layer(self):
        builder = (ROOT / "index.html").read_text(encoding="utf-8")
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "material-ui.css").read_text(encoding="utf-8")
        self.assertRegex(builder, r'href="assets/material-ui\.css\?v=[^"]+"')
        self.assertRegex(panel, r'href="assets/material-ui\.css(?:\?v=[^"]+)?"')
        self.assertRegex(panel, r'href="assets/obs-panel\.css\?v=[^"]+"')
        self.assertLess(builder.index('assets/builder.css'), builder.index('assets/material-ui.css'))
        self.assertLess(panel.index('assets/obs-panel.css'), panel.index('assets/material-ui.css'))
        self.assertIn("--md-primary: #c3c6ff", styles)
        self.assertIn(".panel-card", styles)
        self.assertIn(".module-tab.is-active", styles)
        self.assertIn("@media (prefers-reduced-motion: reduce)", styles)

    def test_builder_uses_compact_native_disclosures_and_shows_author_links(self):
        builder = (ROOT / "index.html").read_text(encoding="utf-8")
        panel = (ROOT / "obs-panel.html").read_text(encoding="utf-8")
        builder_js = (ROOT / "assets" / "builder.js").read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "material-ui.css").read_text(encoding="utf-8")
        panel_styles = (ROOT / "assets" / "obs-panel.css").read_text(encoding="utf-8")

        for section_id in ["theme-heading", "source-heading", "event-heading", "animation-heading", "effects-heading", "link-heading"]:
            self.assertRegex(builder, rf'<details class="[^"]*control-disclosure[^"]*" aria-labelledby="{section_id}">')
        self.assertIn("id=\"theme-current-label\"", builder)
        self.assertIn("byId('theme-current-label')", builder_js)
        self.assertIn(".control-disclosure__body", styles)
        self.assertIn(".control-disclosure > .control-disclosure__summary", styles)
        self.assertIn(".creator-links", styles)
        self.assertIn(".panel-social-links", panel_styles)

        expected_links = {
            "https://www.twitch.tv/dedworkshop",
            "https://dalink.to/dedworkshop",
            "https://t.me/cherdakmd",
            "https://github.com/cherdakmd",
        }
        for page in [builder, panel]:
            for url in expected_links:
                self.assertIn(f'href="{url}" target="_blank" rel="noopener noreferrer"', page)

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
