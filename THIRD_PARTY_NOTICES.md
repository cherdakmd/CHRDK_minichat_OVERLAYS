# Third-party notices

## Electron desktop runtime

The optional Windows desktop application bundles Electron 45.7.0, including its Chromium and Node.js runtime. Electron is distributed under the MIT License; the bundled Electron distribution also includes `LICENSES.chromium.html` for Chromium and its third-party components. Keep the Electron and Chromium notices supplied with the installed application when redistributing it.

## Minichat themes and ThemeFX

All 39 bundled theme styles, icons and local font files, plus the shared ThemeFX library, are synchronized from [cherdakmd/minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES). Theme source code and ThemeFX are distributed under the upstream MIT License; see [`themes/MINICHAT_THEMES-LICENSE.txt`](themes/MINICHAT_THEMES-LICENSE.txt).

The catalog used for this bundle is upstream commit `695a967c2e3267eb6189e6ee72600312c15b328f`. Theme files are kept local so the OBS Browser Source does not need a font or asset CDN.

## Bundled fonts

Font binaries and their `fonts.css` files are copied from the upstream theme repository. Its [font table](https://github.com/cherdakmd/minichat_THEMES#-шрифты--все-свободные) identifies the font-family mappings and license categories. The bundled families are:

| Font family | Theme(s) | Upstream license category |
|---|---|---|
| FixedSys Excelsior (FSEX300) | CRT, DOS, Matrix | Described as a free font by upstream |
| Press Start 2P | Arcade | SIL Open Font License 1.1 |
| Russo One | Neon, Cyberpunk | SIL Open Font License 1.1 |
| Orbitron, Play | Space, Split-flap | SIL Open Font License 1.1 |
| W95FA, Pixelify Sans | Windows 95, Game Boy | SIL Open Font License 1.1 |
| Audiowide, Play | Vaporwave | SIL Open Font License 1.1 |
| Balsamiq Sans | Comic | SIL Open Font License 1.1 |
| Neucha | Halloween | SIL Open Font License 1.1 |
| Yeseva One, Play | New Year | SIL Open Font License 1.1 |
| Rubik | Neubrutalism | SIL Open Font License 1.1 |
| Comfortaa | Sakura, Valentine | SIL Open Font License 1.1 |
| Old Standard TT | Steampunk | SIL Open Font License 1.1 |
| Nunito | Ocean | SIL Open Font License 1.1 |
| Kurale | Fantasy | SIL Open Font License 1.1 |
| Exo 2 | Aurora | SIL Open Font License 1.1 |
| Caveat | Notebook | SIL Open Font License 1.1 |
| Ruslan Display, Lora | Wild West | SIL Open Font License 1.1 |
| JetBrains Mono | Blueprint | SIL Open Font License 1.1 |
| Inter | Messenger | SIL Open Font License 1.1 |
| Montserrat Alternates | Lo-fi | SIL Open Font License 1.1 |
| Marck Script | Valentine | SIL Open Font License 1.1 |
| Lobster, PT Sans | Autumn | SIL Open Font License 1.1 |
| Unbounded | Summer | SIL Open Font License 1.1 |
| Forum | Egypt | SIL Open Font License 1.1 |
| Pangolin | Manga | SIL Open Font License 1.1 |
| Oswald | Stadium | SIL Open Font License 1.1 |
| Playfair Display | Casino, Newspaper | SIL Open Font License 1.1 |
| Tektur | Racing | SIL Open Font License 1.1 |
| Jura | Tactical | SIL Open Font License 1.1 |
| PT Serif | Newspaper | SIL Open Font License 1.1 |
| Cousine | Noir | SIL Open Font License 1.1 |
| Golos Text | Metro | SIL Open Font License 1.1 |
| Philosopher, Manrope | Winter | SIL Open Font License 1.1 |
| Monocraft | Minecraft | SIL Open Font License 1.1; see [Monocraft](https://github.com/IdreesInc/Monocraft) |

The standalone SIL OFL 1.1 license text and copyright notices retained with the original six-theme bundle are in [`themes/FONT-LICENSES/`](themes/FONT-LICENSES/). Preserve applicable upstream font notices when redistributing the complete 39-theme bundle; the theme repository's README is the source of the full family-to-theme mapping.
