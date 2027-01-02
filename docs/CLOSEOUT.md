# Evil Twin Closeout

Use Closeout when an assistant says a payout batch is complete and you want a check against separate records. A missing $240 and an extra $240 cancel in a total. They still leave two references to investigate.

## Try it on a phone

Open the Marketplace payout reconciliation listing and choose **Check them on this device**, or load `site/closeout/index.html` directly in a current browser. For an offline copy, run `node scripts/closeout-offline.mjs /private/path/Closeout.html` and open that file in a browser with JavaScript enabled. Some mobile file previewers only show static documents. Serve the four files from `deploy/closeout/` over HTTPS for those devices.

1. In the fictional example, expand 9153. The two deposits have different bank IDs but point to one payout. Compare 8142, where no deposit appears. Try the correction and check all references again.
2. Choose **Use my files**. Get the original list and bank export independently from the person or agent being checked. Use complete, normalized CSVs covering the same settlement month. Add the assistant's claim file if you have one.
3. For a hold, open a reference to see source line numbers. Save recheck instructions if someone else needs to investigate. This file contains reference IDs. Review it before sharing.
4. Keep the JSON receipt in a private folder you control. Update evidence reuses the original payout file. After closing the tab, supply the original file and earlier receipt to lock the same bytes. A correction to the original list requires a new check.
5. **Check a receipt** compares the loaded result with a prior JSON output. The fingerprints identify bytes, including line endings. They do not authenticate the source. Someone who controls both exports and the receipt can change all three.

Nothing is posted to a server by the checker. Reset discards the current selection and results. Downloads remain on the device. No model billing, bank connection, saved browser access or payment action is involved.

## File contract

UTF-8 comma-delimited, one header and up to 10,000 data rows per file, 2 MiB per CSV. Quoted fields, doubled quotes, BOM and CRLF are supported. Headers ignore case and map spaces to underscores. The reference column may be called `id`, `payout_id` or `reference`. Use exactly one. IDs are case sensitive after trimming and keep leading zeros. Use 1–96 ASCII letters, digits, dots, underscores, colons, slashes or hyphens, starting with a letter or digit.

Payouts (gross minus fee must be positive)

```csv
period,currency,payout_id,gross,fee
2026-12,USD,4827,185.00,5.55
2026-12,USD,6931,712.00,0
```

Deposits (one posting and one unique bank reference per payout)

```csv
period,currency,payout_id,deposit_id,amount
2026-12,USD,4827,BK01,179.45
2026-12,USD,6931,BK02,712.00
```

Optional assistant report

```csv
id,status
4827,fee_verified
6931,matched
```

Use one two-decimal currency (USD, CAD, EUR, AUD or GBP). Both source files require period (or month) and currency. Use unsigned decimals up to 999999999.99 without symbols or separators. Alternatively supply gross_cents, fee_cents or amount_cents as integers. Deposit IDs may use transaction_id. Split payouts, refunds, FX conversion, reconstructed bank references and date inference are outside this contract. A legal split or partial payment still requires review.

Assistant statuses are matched, fee_verified, review, missing, duplicate and mismatch. Supplied gross_cents, fee_cents and paid_cents are compared independently. Other metadata, including the Jev trial's source and code, is ignored. A report without period or currency requires the operator to establish scope. A matching fee calculation cannot prove the fee was authorized. Unresolved source differences hold the job even when the assistant correctly called them out.

## Run from an existing automation

Node 22+ with no npm install or macOS APIs. The Python CLI delegates to the same Node entry point. The phone and CLI use the same comparison code. Give a worker read-only copies of the source files and a private output folder per customer. Supply data before starting the job using complete, stable files. Use a separate trusted location for the baseline receipt. Keep all exports, receipt files and generated packets outside the public site.

```sh
umask 077
bin/eviltwin closeout --deliver "$HOME/private/reviews" 2026-12 USD payouts.csv deposits.csv assistant.csv
# Or use the Node entry point, including on a Linux worker.
node scripts/closeout.mjs --deliver "$HOME/private/reviews" --against prior.json 2026-12 USD payouts.csv new-deposits.csv revised-assistant.csv
```

With --deliver, stdout contains only a packet ID, example marker, decision and count. The ID is the SHA-256 of receipt.json. The private directory named by this ID contains review.html (readable without scripts), receipt.json and, on holds, recheck.txt. Open review.html on the phone through the owner's existing private file service. Closeout does not upload the directory. Without --deliver, stdout is the full sensitive receipt. Keep it out of logs. --example labels fictional packets and makes them ineligible as baselines.

- Exit 0 means every supplied reference matches. A caller should require a fresh non-example matched decision from this invocation as well as exit 0.
- Exit 2 means hold. Inspect the packet. Other nonzero exits, malformed output or no output also stop processing. Never take a previous success from disk as evidence of this run.
- Publication uses a private staging directory and a same-filesystem rename. Simultaneous retries check an existing packet byte for byte. After a hard interruption an incomplete hidden .pending- directory may remain. Readers must ignore those directories. Remove abandoned staging directories only when no workers are running.
- Run one worker per isolated customer context. This is a file processor, with no public multi-tenant service, built-in schedule, cloud storage or source connectors. The operator owns access control, retention and the decision to act.

## Verification

Run `node --test tests/closeout.mjs`, then `(cd deploy && node build-market.mjs)`. With Playwright and the browser installed, run `python3 tests/closeout_browser.py` and `python3 tests/closeout_browser.py webkit`. The tests use fictional inputs only. Check that the generated marketplace page links to the tool. Roll back by reverting the feature commit and rebuilding the static bundle. There is no database migration.
