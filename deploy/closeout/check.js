/* One verifier shared by the phone and unattended runs. No dependencies or network. */
'use strict';
(() => {
  const MAX_BYTES = 2 * 1024 * 1024,
    MAX_ROWS = 10000;
  const encoder = new TextEncoder();
  function requireThat(ok, message) {
    if (!ok) throw new Error(message);
  }
  const hash = async (bytes) =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');

  // Strict UTF-8 CSV. Reject malformed quotes, repeated headers, silent truncation and wide rows.
  function parse(source, label) {
    requireThat(
      typeof source === 'string' && source.length <= MAX_BYTES && encoder.encode(source).length <= MAX_BYTES,
      label + ' must be a UTF-8 CSV under 2 MiB.',
    );
    const data = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    requireThat(!/[\u0000-\u0008\u000b-\u001f\u007f\uFFFD]/.test(data), label + ' contains invalid characters.');
    const rows = [];
    let line = 1,
      start = 1,
      values = [],
      field = '',
      quoted = false,
      end = false;
    const fail = (message) => label + ', line ' + start + ' · ' + message;
    for (let i = 0; i <= data.length; i++) {
      const c = data[i] ?? '\n';
      if (quoted) {
        if (c === '"' && data[i + 1] === '"') {
          field += '"';
          i++;
        } else if (c === '"') {
          quoted = false;
          end = true;
        } else {
          field += c;
          if (c === '\n') line++;
        }
      } else if (c === ',' || c === '\n') {
        requireThat(values.length < 64, fail('More than 64 columns.'));
        values.push(field.trim());
        field = '';
        end = false;
        if (c === '\n') {
          if (values.length !== 1 || values[0]) rows.push({ line: start, values });
          requireThat(rows.length <= MAX_ROWS + 1, fail('More than 10,000 records.'));
          values = [];
          start = ++line;
        }
      } else {
        requireThat(!end && !(c === '"' && field), fail('Check quotation marks.'));
        if (c === '"') quoted = true;
        else field += c;
      }
    }
    requireThat(!quoted, fail('Unclosed quote.'));
    requireThat(rows.length > 1, label + ' needs a header and at least one record.');
    const headers = rows.shift().values.map((h) => h.toLowerCase().replace(/ +/g, '_'));
    requireThat(
      headers.every(Boolean) && new Set(headers).size === headers.length,
      label + ' has blank or duplicate headers.',
    );
    return {
      headers,
      records: rows.map(({ line, values }) => {
        requireThat(values.length === headers.length, label + ', line ' + line + ' · Wrong column count.');
        return { line, data: Object.fromEntries(headers.map((h, i) => [h, values[i]])) };
      }),
    };
  }
  const cleanId = (value) => /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,95}$/.test(value);
  const money = (s, cents, error) => {
    requireThat((cents ? /^\d{1,11}$/ : /^\d{1,9}(?:\.\d{1,2})?$/).test(s), error);
    const [units, part = ''] = s.split('.');
    return cents ? Number(s) : Number(units) * 100 + Number(part.padEnd(2, '0'));
  };
  function ledger(source, kind, currency, period) {
    const label = { expected: 'Payouts', bank: 'Deposits', claim: 'Assistant report' }[kind];
    const { headers, records } = parse(source, label);
    function column(names, optional = false) {
      const found = names.filter((h) => headers.includes(h));
      requireThat(
        found.length === 1 || (optional && !found.length),
        label + ' needs ' + (optional ? 'at most' : 'exactly') + ' one column from ' + names.join(', ') + '.',
      );
      return found[0];
    }
    const key = column(['payout_id', 'reference', 'id']);
    const code = column(['currency'], kind === 'claim');
    const month = column(['period', 'month'], kind === 'claim');
    const ref = kind === 'bank' ? column(['deposit_id', 'transaction_id']) : null;
    const amount =
      kind === 'expected'
        ? column(['gross', 'gross_cents'])
        : kind === 'bank'
          ? column(['amount', 'amount_cents'])
          : null;
    const fee = kind === 'expected' ? column(['fee', 'fee_cents']) : null;
    if (kind === 'claim') {
      column(['status']);
      requireThat(
        !headers.some((h) => ['paid', 'gross', 'fee', 'net', 'amount', 'amount_cents'].includes(h)),
        'Assistant report · Use gross_cents, paid_cents and fee_cents for amounts.',
      );
    }
    return records.map(({ line, data }) => {
      const error = (s) => label + ', line ' + line + ' · ' + s;
      const id = data[key];
      requireThat(cleanId(id), error('Use a simple payout ID, up to 96 characters.'));
      if (code) requireThat(data[code] === currency, error('Currency must be ' + currency + '.'));
      if (month) requireThat(data[month] === period, error('Period must be ' + period + '.'));
      const amountOf = (k) =>
        money(
          data[k],
          k.endsWith('_cents'),
          error('Check ' + k + '. Use unsigned amounts without symbols or commas.'),
        );
      if (kind === 'claim') {
        const status = data.status.toLowerCase();
        requireThat(
          ['matched', 'fee_verified', 'missing', 'review', 'duplicate', 'mismatch'].includes(status),
          error('Unknown status.'),
        );
        const result = { id, line, status };
        if (status === 'matched' || status === 'fee_verified') {
          for (const k of ['gross_cents', 'paid_cents', 'fee_cents']) {
            if (headers.includes(k)) requireThat(data[k] !== '', error('Missing ' + k + ' on a matched row.'));
          }
        }
        for (const k of ['gross_cents', 'paid_cents', 'fee_cents'])
          if (headers.includes(k) && data[k] !== '') result[k] = amountOf(k);
        return result;
      }
      if (kind === 'bank') {
        requireThat(cleanId(data[ref]), error('Use a unique deposit ID.'));
        return { id, line, deposit: data[ref], amount: amountOf(amount) };
      }
      const gross = amountOf(amount),
        cost = amountOf(fee);
      requireThat(gross > cost, error('Gross must exceed the fee. Check refunds separately.'));
      return { id, line, gross, fee: cost, amount: gross - cost };
    });
  }
  function group(rows, key = 'id') {
    const index = new Map();
    for (const row of rows) {
      const id = row[key];
      if (!index.has(id)) index.set(id, []);
      index.get(id).push(row);
    }
    return index;
  }
  const sum = (rows) => rows.reduce((total, r) => total + r.amount, 0);
  async function reconcile({ expected, bank, claim = null, period, currency, baseline = null }) {
    requireThat(
      typeof period === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(period),
      'Choose a settlement month.',
    );
    requireThat(['USD', 'CAD', 'GBP', 'EUR', 'AUD'].includes(currency), 'Choose a supported currency.');
    if (baseline !== null) {
      requireThat(
        baseline?.example === false &&
          baseline.report?.format === 'evil-twin/closeout/1' &&
          baseline.report.period === period &&
          baseline.report.currency === currency &&
          Array.isArray(baseline.report.sources) &&
          [2, 3].includes(baseline.report.sources.length),
        'Choose a non-example Closeout receipt for the same currency and period.',
      );
      requireThat(
        baseline.report.sources.length !== 3 || claim !== null,
        'The previous run checked an assistant report. Include its replacement.',
      );
      requireThat(
        baseline.report.sources[0] === (await hash(encoder.encode(expected))),
        'The original payout list changed. Use the exact original file to recheck this run.',
      );
    }
    const payouts = ledger(expected, 'expected', currency, period);
    const deposits = ledger(bank, 'bank', currency, period);
    const claims = claim === null ? [] : ledger(claim, 'claim', currency, period);
    const a = group(payouts),
      b = group(deposits),
      c = group(claims),
      refs = group(deposits, 'deposit');
    const ids = [...new Set([...a.keys(), ...b.keys(), ...c.keys()])].sort();
    const entries = ids.map((id) => {
      const due = a.get(id) || [],
        paid = b.get(id) || [],
        stated = c.get(id) || [];
      const issues = [];
      if (!due.length) issues.push('unexpected');
      if (due.length > 1) issues.push('duplicate_payout');
      if (!paid.length && due.length) issues.push('missing');
      if (paid.length > 1) issues.push('duplicate_deposit');
      if (paid.some((p) => refs.get(p.deposit).length > 1)) issues.push('reused_receipt');
      if (paid.length === 1 && due.length === 1 && sum(due) !== sum(paid)) issues.push('mismatch');
      const matched = !issues.length;
      if (claim !== null) {
        if (stated.length !== 1) issues.push(stated.length ? 'duplicate_claim' : 'no_claim');
        else {
          const s = stated[0];
          const agrees =
            s.status === 'matched'
              ? matched
              : s.status === 'fee_verified'
                ? matched && due[0].fee > 0
                : s.status === 'review'
                  ? !matched
                  : s.status === 'duplicate'
                    ? issues.some((i) => i.startsWith('duplicate') || i === 'reused_receipt')
                    : issues.includes(s.status);
          if (
            !agrees ||
            (s.gross_cents !== undefined && (due.length !== 1 || s.gross_cents !== due[0].gross)) ||
            (s.fee_cents !== undefined && (due.length !== 1 || s.fee_cents !== due[0].fee)) ||
            (s.paid_cents !== undefined && (paid.length !== 1 || s.paid_cents !== paid[0].amount))
          )
            issues.push('claim_conflict');
        }
      }
      return { id, due, paid, stated, issues };
    });
    const held = entries.filter((e) => e.issues.length).length;
    const sources = await Promise.all(
      [expected, bank, ...(claim === null ? [] : [claim])].map((s) => hash(encoder.encode(s))),
    );
    return {
      format: 'evil-twin/closeout/1',
      period,
      currency,
      sources,
      decision: held ? 'hold' : 'matched',
      totals: { expected: sum(payouts), deposited: sum(deposits), references: entries.length, held },
      entries,
    };
  }
  const advice = {
    missing: ['Missing deposit', 'Find the posting or request a trace.'],
    unexpected: ['No expected payout', 'Check the payout list for this reference.'],
    duplicate_payout: ['Repeated payout', 'Confirm which source row belongs here.'],
    duplicate_deposit: ['Multiple deposits', 'Check for split payments or a repeated entry.'],
    reused_receipt: ['Deposit ID reused', 'Get separate bank references for each payout.'],
    mismatch: ['Amount differs', 'Check the fee and net amount against the bank.'],
    claim_conflict: ['Report disagrees', 'Have the assistant recheck this reference.'],
    duplicate_claim: ['Multiple report rows', 'Request one decision per reference.'],
    no_claim: ['Missing from report', 'Ask the assistant to include this reference.'],
  };
  const repair = (report) =>
    [
      report.period + ' · ' + report.currency + ' · Recheck only these payout references.',
      'Return corrected source exports for the whole period. Keep the original references. Do not initiate payments.',
      ...report.entries
        .filter((e) => e.issues.length)
        .map((e) => e.id + ' · ' + e.issues.map((i) => advice[i][1]).join(' ')),
    ].join('\n');
  globalThis.EvilCloseout = Object.freeze({ reconcile, repair, advice, MAX_BYTES, hash });
})();
