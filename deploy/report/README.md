# report/ — the Studio scoreboard

`eviltwin report --client --out report.html` builds one self-contained HTML page
from the run transcripts in `~/.local/state/eviltwin/runs/` (or `--runs DIR`).
This folder holds its assets and a demo:

| path | what |
|---|---|
| `armature/` | vendored copy of the Armature kit (`tokens.css`, `base.css`, `components.css`, `effects.css`, `armature.js`) — version 1.0.0, MIT, <https://armature.midnightdev.dev>. Inlined into every report so the output works offline and keeps Armature's credit. |
| `sample-runs/` | 21 synthetic transcripts (Dec 25–31, 2026, three workflows, two failures) used to build the demo. Not real client data. |
| `demo.html` | `bin/eviltwin report --runs report/sample-runs --client "Smile Dental Studio" --manual-minutes 15 --example --out report/demo.html` — labelled example data (sample runs, not a customer result); live at <https://eviltwin.midnightdev.dev/report/demo.html> |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | Evil Twin mark (from `assets/brand/logo.svg` / `logo-512.png`) — inlined into every report as data URIs |
| `og-card.html`, `og.png` | Source and rendered 1200×630 OG/Twitter card (`report/og.png`, served at <https://eviltwin.midnightdev.dev/report/og.png>). `render_report` defaults `og:image` to that URL; override with `--og-image`. |

Refresh the OG card after editing `og-card.html` — open it at exactly 1200×630
and save the PNG as `report/og.png`:

```bash
# any headless Chrome / Playwright / browser tool at viewport 1200x630
```

Refresh the demo after changing the report code:

```bash
bin/eviltwin report --runs report/sample-runs --client "Smile Dental Studio" --manual-minutes 15 --example --out report/demo.html
```

Refreshing Armature (fixes belong to the Armature repo, not here):

```bash
cp ~/projects/armature-kit/src/css/{tokens,base,components,effects}.css report/armature/
cp ~/projects/armature-kit/src/js/armature.js report/armature/
```

The generated page keeps Armature's MIT notice in the inlined CSS header and in
the footer ("Styled with Armature · MIT"); `NOTICE.md` lists it as a bundled
design system.
