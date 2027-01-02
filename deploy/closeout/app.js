'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const { reconcile, repair, advice, MAX_BYTES } = globalThis.EvilCloseout;
  const columns = [
    'period,currency,payout_id,gross,fee',
    'period,currency,payout_id,deposit_id,amount',
    'id,status',
  ];
  const labels = ['Payouts', 'Bank deposits', 'Assistant report'];
  const sample = [
    columns[0] +
      '\n2026-12,USD,4827,185.00,5.55\n2026-12,USD,6931,712.00,0\n2026-12,USD,8142,240.00,0\n2026-12,USD,9153,240.00,0',
    columns[1] +
      '\n2026-12,USD,4827,BK01,179.45\n2026-12,USD,6931,BK02,712.00\n2026-12,USD,9153,BK03,240.00\n2026-12,USD,9153,BK04,240.00',
    columns[2] + '\n4827,matched\n6931,matched\n8142,matched\n9153,matched',
  ];
  const set = (id, text) => ($(id).textContent = text);
  const el = (tag, text = '') => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const download = (name, text, type = 'text/plain') => {
    const a = el('a');
    a.download = name;
    const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    a.href = url;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  let report = null,
    example = false,
    onlyHeld = true,
    limit = 25,
    epoch = 0,
    proofRead = 0,
    files = [];
  const fmt = (n) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: report.currency }).format(n / 100);
  const total = (rows) => rows.reduce((n, r) => n + r.amount, 0);
  const read = async (file, max = MAX_BYTES) => {
    if (!file || file.size > max) throw Error('Choose a file no larger than ' + max / 1024 / 1024 + ' MiB.');
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  };
  function error(message = '') {
    set('error', message);
    $('error').hidden = !message;
  }
  function saveName(ext) {
    return (example ? 'example-' : '') + 'closeout-' + report.period + '-' + report.currency + '.' + ext;
  }
  const fileFields = columns.map((header, i) => {
    const label = el('label', labels[i] + (i === 2 ? ' (optional)' : ''));
    const field = el('input');
    field.type = 'file';
    field.accept = '.csv,text/csv';
    field.id = 'file' + i;
    label.append(field, el('small'));
    document.querySelector('.files').append(label);
    const row = el('div', labels[i]);
    const btn = el('button', 'Save template');
    btn.type = 'button';
    btn.onclick = () => download(['payouts', 'deposits', 'assistant'][i] + '.csv', header + '\r\n', 'text/csv');
    row.append(btn, el('code', header));
    $('templates').append(row);
    return field;
  });
  function edit(replace) {
    $('priorLabel').hidden = replace;
    $('period').disabled = replace;
    $('currency').disabled = replace;
    fileFields[0].disabled = replace;
    epoch++;
    error();
    $('run').disabled = false;
    $('inputs').reset();
    $('previous').value = '';
    $('sample').hidden = false;
    set('start', 'New check');
    if (replace && report) {
      $('period').value = report.period;
      $('currency').value = report.currency;
    } else {
      files = [];
      report = null;
      example = false;
      for (const id of [
        'rows',
        'evidence',
        'stats',
        'verification',
        'verdict',
        'finding',
        'help',
        'meter',
        'task',
        'source',
        'status',
        'search',
      ]) {
        if (id === 'search') $(id).value = '';
        else $(id).replaceChildren();
      }
    }
    fileFields.forEach((field, i) => {
      field.nextElementSibling.textContent =
        replace && i === 0
          ? 'Locked to ' + files[0].name
          : files[i]
            ? 'Keep ' + files[i].name + ' or select a replacement.'
            : '';
      field.required = i !== 2 && !files[i];
    });
    $('results').hidden = true;
    $('inputs').hidden = false;
    $('cancel').hidden = !report;
    set('inputTitle', replace ? 'Recheck with new evidence' : 'Check a settlement month');
    $('period').focus();
  }
  function view(reset = true) {
    error();
    $('inputs').hidden = true;
    $('results').hidden = false;
    if (reset) {
      $('search').value = '';
      limit = 25;
      onlyHeld = report.totals.held > 0;
    }
    const { period, currency, totals: t, sources } = report;
    const clean = !t.held;
    set('source', (example ? 'Example · ' : '') + period + ' / ' + currency);
    $('replace').hidden = example;
    set('replace', 'Update evidence');
    $('sample').hidden = !example || !clean;
    set('start', example ? 'Use my files' : 'New check');
    set('status', clean ? 'Matched' : 'Hold for review');
    const summary = document.querySelector('.summary');
    summary.classList.toggle('ok', clean);
    const conflicts = report.entries.filter((x) => x.issues.includes('claim_conflict')).length;
    set(
      'verdict',
      clean
        ? 'Every reference matched.'
        : (t.expected === t.deposited ? 'Totals match. ' : '') +
            t.held +
            (t.held === 1 ? ' reference needs review.' : ' references need review.'),
    );
    set(
      'finding',
      clean
        ? 'Each expected net amount has a unique deposit.'
        : example
          ? 'A second $240 entry under 9153 hides a missing deposit for 8142.'
          : conflicts
            ? 'The assistant report disagrees on ' + conflicts + (conflicts === 1 ? ' reference.' : ' references.')
            : 'Check the source lines below before closing the month.',
    );
    $('meter').replaceChildren(el('span', t.references - t.held + '/' + t.references), el('small', 'matched'));
    const stats = [
      ['Expected net', fmt(t.expected)],
      ['Deposits', fmt(t.deposited)],
      ['Difference', fmt(t.deposited - t.expected)],
      [sources.length === 3 ? 'Report conflicts' : 'To review', sources.length === 3 ? conflicts : t.held],
    ];
    $('stats').replaceChildren(
      ...stats.map(([k, v]) => {
        const n = el('div', k);
        n.className = 'stat';
        n.append(el('b', v));
        return n;
      }),
    );
    set('task', clean ? 'Keep the receipt' : example ? 'Trace the second $240' : 'Request the missing evidence');
    set(
      'help',
      clean
        ? 'Recheck the same files later against the saved receipt.'
        : example
          ? 'Suppose the bank corrects BK04 to payout 8142. Check all four again.'
          : 'Save a short list for whoever prepared the report. It contains reference IDs and next steps. Replace the corrected files here to run the full check again.',
    );
    $('fix').hidden = clean;
    $('handoff').hidden = clean;
    set('fix', example ? 'Try corrected exports' : 'Recheck updated files');
    $('evidence').replaceChildren(
      ...sources.map((digest, i) => {
        const n = el('div', labels[i] + ' · ' + (example ? 'example' : files[i].name));
        const short = el('code', 'SHA-256 ' + digest.slice(0, 18) + '…');
        short.title = digest;
        n.append(short);
        return n;
      }),
    );
    $('previous').value = '';
    set('verification', '');
    set('held', 'Review (' + t.held + ')');
    set('all', 'All (' + t.references + ')');
    draw();
  }
  function draw() {
    $('held').setAttribute('aria-pressed', String(onlyHeld));
    $('all').setAttribute('aria-pressed', String(!onlyHeld));
    const needle = $('search').value.toLowerCase().trim();
    const list = report.entries.filter(
      (e) => (!onlyHeld || e.issues.length) && e.id.toLowerCase().includes(needle),
    );
    const rows = $('rows');
    rows.replaceChildren();
    $('more').hidden = list.length <= limit;
    if (!list.length) rows.append(el('p', needle ? 'No matching reference.' : 'Nothing to review.'));
    for (const e of list.slice(0, limit)) {
      const card = el('details');
      card.className = 'item';
      card.dataset.match = String(!e.issues.length);
      card.open = !!e.issues.length && !rows.childElementCount;
      const label = el('summary'),
        left = el('div', e.id);
      left.append(el('small', e.issues.map((i) => advice[i][0]).join(' · ') || 'Matched'));
      const amount = total(e.paid) - total(e.due);
      label.append(left, el('b', amount ? (amount > 0 ? '+' : '') + fmt(amount) : fmt(total(e.due))));
      const lines = el('div');
      lines.className = 'lines';
      const line = (name, value) => {
        const p = el('p', name);
        p.append(el('strong', value));
        lines.append(p);
      };
      const render = (items, fn) => {
        items.slice(0, 50).forEach(fn);
        if (items.length > 50)
          lines.append(
            el('p', 'Showing the first 50 of ' + items.length + '. Download the receipt for every row.'),
          );
      };
      render(e.due, (r) =>
        line('Payouts · line ' + r.line, fmt(r.gross) + ' less ' + fmt(r.fee) + ' fee = ' + fmt(r.amount)),
      );
      if (!e.due.length) line('Payouts', 'No matching row');
      render(e.paid, (r) => line('Deposits · line ' + r.line, r.deposit + ' · ' + fmt(r.amount)));
      if (!e.paid.length) line('Deposits', 'No matching row');
      render(e.stated, (r) =>
        line(
          'Assistant · line ' + r.line,
          r.status.replaceAll('_', ' ') +
            ['gross', 'paid', 'fee']
              .map((k) => (r[k + '_cents'] === undefined ? '' : ' · ' + k + ' ' + fmt(r[k + '_cents'])))
              .join(''),
        ),
      );
      for (const i of e.issues) {
        const n = el('p', advice[i][1]);
        n.className = 'issue';
        lines.append(n);
      }
      card.append(label, lines);
      rows.append(card);
    }
  }
  async function run(demo = false, corrected = false) {
    const job = ++epoch;
    const priorFile = demo ? null : $('prior').files[0];
    let baseline = demo || !report ? null : { example: false, report };
    const picked = demo ? [] : fileFields.map((f, i) => f.files[0] || files[i] || null);
    const period = demo ? '2026-12' : $('period').value,
      currency = demo ? 'USD' : $('currency').value;
    error();
    $('run').disabled = true;
    try {
      if (priorFile) {
        try {
          baseline = JSON.parse(await read(priorFile, 20 * 1024 * 1024));
          if (!baseline) throw Error();
        } catch {
          throw Error('Choose an earlier JSON receipt up to 20 MiB.');
        }
      }
      const [expected, bank, claim] = demo ? sample : await Promise.all(picked.map((f) => (f ? read(f) : null)));
      const next = await reconcile({
        expected,
        bank: corrected ? bank.replace('9153,BK04', '8142,BK04') : bank,
        claim,
        period,
        currency,
        baseline,
      });
      if (job !== epoch) return;
      const old = report;
      files = picked;
      example = demo;
      report = next;
      view();
      if (old && !demo) {
        const before = new Set(old.entries.filter((e) => e.issues.length).map((e) => e.id));
        const after = new Set(next.entries.filter((e) => e.issues.length).map((e) => e.id));
        const cleared = Array.from(before).filter((id) => !after.has(id)).length;
        const added = Array.from(after).filter((id) => !before.has(id)).length;
        set(
          'finding',
          cleared + ' previous flags cleared. ' + added + ' new flags. Every reference was checked again.',
        );
      }
      if (corrected) set('finding', 'BK04 now maps to 8142. Both $240 references have their own deposit.');
      if (!demo || corrected) document.querySelector('.summary').focus({ preventScroll: true });
      if (!demo || corrected) $('scope').scrollIntoView({ block: 'start' });
    } catch (e) {
      if (job !== epoch) return;
      error(
        e instanceof TypeError ? 'Use a current browser with local file support and valid UTF-8 CSVs.' : e.message,
      );
      $('error').scrollIntoView({ block: 'center' });
    } finally {
      if (job === epoch) $('run').disabled = false;
    }
  }
  $('inputs').onsubmit = (e) => {
    e.preventDefault();
    run();
  };
  $('inputs').onchange = () => {
    epoch++;
    $('run').disabled = false;
    error();
  };
  $('sample').onclick = () => {
    $('inputs').reset();
    run(true);
  };
  $('start').onclick = () => edit(false);
  $('replace').onclick = () => edit(!example);
  $('cancel').onclick = () => {
    epoch++;
    view(false);
  };
  $('fix').onclick = () => (example ? run(true, true) : edit(true));
  $('clear').onclick = () => {
    edit(false);
    $('inputs').hidden = true;
    window.scrollTo(0, 0);
    $('start').focus();
  };
  $('search').oninput = () => {
    limit = 25;
    draw();
  };
  $('more').onclick = () => {
    limit += 25;
    draw();
  };
  for (const id of ['held', 'all'])
    $(id).onclick = () => {
      onlyHeld = id === 'held';
      limit = 25;
      draw();
    };
  $('handoff').onclick = () => download(saveName('txt'), (example ? 'FICTIONAL EXAMPLE\n' : '') + repair(report));
  $('receipt').onclick = () => download(saveName('json'), JSON.stringify({ example, report }), 'application/json');
  $('verify').onclick = () => {
    $('previous').value = '';
    $('previous').click();
  };
  $('previous').onchange = async () => {
    const version = epoch,
      seq = ++proofRead,
      file = $('previous').files[0];
    if (!file) return;
    let message;
    try {
      const data = await read(file, 20 * 1024 * 1024);
      const same = JSON.stringify({ example, report }) === data.trim();
      message = same
        ? 'Same inputs and findings. This is a comparison, not proof of origin.'
        : 'Different inputs or findings. Keep both receipts.';
    } catch {
      message = 'Use a Closeout JSON receipt up to 20 MiB.';
    }
    if (version === epoch && seq === proofRead) set('verification', message);
  };
  run(true);
})();
