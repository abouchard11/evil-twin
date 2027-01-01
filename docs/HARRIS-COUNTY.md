# Harris County recording watch

Check a short list of subdivided lots against the [Harris County Clerk real property index](https://www.cclerk.hctx.net/Applications/WebSearch/RP.aspx). Open `report.html` to see new filings, changes and outstanding work. The monitor searches by legal description. An address or appraisal account alone is insufficient.

## Try two real searches

Use Python 3.9+ with the Playwright Python package and installed Google Chrome on macOS. From the repository root, choose a fresh private folder outside the checkout. Both commands query the live site.

```sh
folder="$HOME/Documents/Harris-demo"
python3 scripts/harris_county.py --workspace "$folder" --demo
python3 scripts/harris_county.py --workspace "$folder"
open "$folder/report.html"
```

The first command creates a five-lot sample for June 1–30, 2025. The second reuses the saved dates and list. Use `--demo` once. An unchanged rerun shows zero new filings and keeps pending work visible. A fixed historical window tests repeatability. It cannot show whether next week's recordings will arrive on time.

## Watch your own lots

Create a separate folder with a UTF-8 `watchlist.csv`. Use the Clerk's subdivision text. Keep leading zeros. Block and section can be empty. Use distinct labels and distinct legal descriptions. Additional columns stay in the source.

```csv
label,subdivision,lot,block,section
East,BELLEAU WOOD,28,2,
```

Run `python3 scripts/harris_county.py --workspace "$HOME/Documents/My-lots"` with your folder. On first use the start defaults to seven days before today in Houston. The monitor saves that start and rereads through the current Houston date on each run. The Clerk says indexing can take one to two business days. Rechecking the window catches late entries.

- `--from YYYY-MM-DD` saves a new start and returns to a moving end date.
- `--to YYYY-MM-DD` saves a fixed inclusive cutoff. Omit both flags to reuse the saved settings.
- Review incomplete searches before advancing the start. Results with pagination, 20 or more rows, unexpected format or failed requests require review. Try a shorter period. The process returns a nonzero exit status for incomplete searches or setup failures. Check the latest run ID before using a previously generated report.

## What stays in the folder

- `checks.csv` distinguishes a complete search, an explicit empty response and a failed search. A failed search preserves prior filings.
- `filings.csv` keeps one entry per normalized legal description and file number. Renaming a label preserves the history. Several lots may share a document. `index-copies/` holds public metadata extracts without party names. An exact index match does not establish title, ownership or document contents.
- `review.csv` lists changed fields, prior hits no longer returned, uncertain matches, search failures and outstanding originals. Changes are relative to the previous observation. Earlier snapshots remain under `runs/`. Removed lots and out-of-window filings stay in history outside the current review queue.
- `expected-pdfs.txt` lists distinct expected filenames. The monitor checks the viewer once when a document link is available. The [Clerk requires registered access](https://www.cclerk.hctx.net/Applications/WebSearch/Registration/Login.aspx) to view images. The monitor does not sign in, download originals or order copies. Save authorized files as `originals/FILE-NUMBER.pdf`. On the next run a PDF header marks a file present and unchecked. Verify its identity and completeness separately.
- `summary.json` and the CSVs describe the latest run. `runs/<UTC timestamp>/` retains each summary, CSV set and expected filename list. Keep `history.json` and `period.json` for the next run. Edit only the watchlist and originals. Generated reports are replaced.

Run the offline regression tests with `python3 -B tests/test_harris_county.py`.
