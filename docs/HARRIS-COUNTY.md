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

## Include free Clerk PDFs

The [Clerk offers free watermarked copies](https://www.cclerk.hctx.net/PublicRecords.aspx) for eligible filings. The optional download mode needs the Python package `pypdf` as well as Playwright and Chrome. Use a private local folder. For a watchlist already set up above, run the first command once, then use the second command for subsequent checks.

```sh
python3 scripts/harris_county.py --workspace "$folder" --sign-in
python3 scripts/harris_county.py --workspace "$folder" --pdfs
```

Sign in directly on the [Clerk's site](https://www.cclerk.hctx.net/Applications/WebSearch/Registration/Login.aspx) in the Chrome window. The interactive command waits up to 15 minutes and includes PDF collection. The Clerk offers a remember-me option and states an hour of inactivity may end the login. Chrome manages sign-in for this dedicated profile in `~/Library/Application Support/EvilTwin/Harris/`, keyed by the absolute folder path. Keep that profile private. Moving the workspace changes the profile. The monitor selects **Download PDFs** in the dedicated profile. This setting requires the English Chrome label.

The repeat command runs without prompting. It checks previously downloaded files locally and follows the Clerk's numbered document link for missing copies with exact index matches. It saves a file when the Clerk delivers a free PDF download. It never places an order. A sign-in request stops further viewer requests during that pass. If access expires, reconnect once with `--sign-in`. A fully cached run does not establish whether a new download would succeed.

Each accepted file must parse as a PDF, have the expected page count and contain a content stream on every page. The file number comes from the clicked link. The check does not independently identify the document text or certify the copy. A second number returning identical bytes, a changed local file, a missing receipt, a viewer without a PDF download, or a mismatch requires review. The monitor leaves existing files untouched. PDF mode exits nonzero if expected copies remain unresolved. The report links to checked copies, and `pdf-receipts.json` records file numbers, page counts and SHA-256 hashes. Each run saves its own receipt and PDF status snapshots.

## What stays in the folder

- `checks.csv` distinguishes a complete search, an explicit empty response and a failed search. A failed search preserves prior filings.
- `filings.csv` keeps one entry per normalized legal description and file number. Renaming a label preserves the history. Several lots may share a document. `index-copies/` holds public metadata extracts without party names. An exact index match does not establish title, ownership or document contents.
- `review.csv` lists changed fields, prior hits no longer returned, uncertain matches, search failures and outstanding originals. Changes are relative to the previous observation. Earlier snapshots remain under `runs/`. Removed lots and out-of-window filings stay in history outside the current review queue.
- `expected-pdfs.txt` lists distinct expected filenames. Index-only mode checks the viewer once when a link is available. Save manually obtained files as `originals/FILE-NUMBER.pdf`. In index-only mode a PDF header marks the file present and unchecked. Verify the contents separately. In PDF mode a local file without a matching download receipt still needs review.
- `summary.json` and the CSVs describe the latest run. `runs/<UTC timestamp>/` retains each summary, CSV set and expected filename list. Keep `history.json` and `period.json` for the next run. Edit only the watchlist and originals. Generated reports are replaced.

Run the offline regression tests with `python3 -B tests/test_harris_county.py`.
