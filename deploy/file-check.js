'use strict';

(() => {
  function index(names) {
    const entries = new Map();
    const invalid = [];
    const duplicates = [];
    for (const name of names) {
      const trimmed = name.trim();
      if (!trimmed) continue;
      if (!/^[^\\/]+\.pdf$/i.test(trimmed)) {
        invalid.push(trimmed);
        continue;
      }
      const key = trimmed.normalize('NFC').toLowerCase();
      const entry = entries.get(key) || { name: trimmed, count: 0 };
      entry.count++;
      entries.set(key, entry);
    }
    for (const entry of entries.values()) {
      if (entry.count > 1) duplicates.push(`${entry.name} (${entry.count} times)`);
    }
    return { entries, invalid, duplicates };
  }

  function compare(expected, actual) {
    const left = index(expected);
    const right = index(actual);
    const absent = (source, target) => Array.from(source.entries)
      .filter(([key]) => !target.entries.has(key))
      .map(([, entry]) => entry.name);
    return {
      missing: absent(left, right),
      unexpected: absent(right, left),
      duplicateExpected: left.duplicates,
      duplicateActual: right.duplicates,
      invalidExpected: left.invalid,
      invalidActual: right.invalid
    };
  }

  function mount(container, onMissing) {
    const element = (tag, label, parent, className) => {
      const node = document.createElement(tag);
      node.textContent = label;
      if (className) node.className = className;
      parent.append(node);
      return node;
    };
    const button = (label, parent, className) => {
      const node = element('button', label, parent, className);
      node.type = 'button';
      return node;
    };
    const panel = element('section', '', container, 'files');
    element('h2', 'Which PDFs are missing?', panel);
    element('p', 'Compare a list of expected filenames with PDFs on your device. This page uses only their names and never opens or uploads the files.', panel);
    const start = button('Check my files', panel, 'primary');
    const form = element('div', '', panel);
    form.hidden = true;
    const expected = element('textarea', '', element('label', 'Expected PDF filenames (one per line or paste spreadsheet cells)', form));
    expected.rows = 5;
    expected.spellcheck = false;
    expected.autocomplete = 'off';
    const actual = element('input', '', element('label', 'Select downloaded PDFs', form));
    actual.type = 'file';
    actual.multiple = true;
    actual.accept = '.pdf,application/pdf';
    element('p', 'Capitalization and spaces around a filename are ignored. Use filenames without folder paths.', form);
    const summary = element('p', '', panel);
    summary.setAttribute('role', 'status');
    const results = element('div', '', panel);
    const actions = element('div', '', panel, 'actions');
    const more = button('Check more files', actions, 'primary');
    const undo = button('Undo last selection', actions);
    const batches = [];
    more.onclick = () => {
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.multiple = true;
      picker.accept = actual.accept;
      picker.onchange = () => {
        if (!panel.isConnected || !picker.files.length) return;
        batches.push(Array.from(picker.files, file => file.name));
        update();
      };
      picker.click();
    };
    undo.onclick = () => { batches.pop(); update(); };
    const download = button('Download review (.txt)', actions);
    const retry = button('Copy missing names', actions);
    const clear = button('Clear', actions);
    actions.hidden = true;
    let report = '';
    let reportUrl;

    function releaseDownload() {
      if (reportUrl) URL.revokeObjectURL(reportUrl);
      reportUrl = undefined;
    }

    function render(wanted, found, sample = false) {
      const findings = compare(wanted, found);
      onMissing(sample ? 0 : findings.missing.length);
      more.hidden = sample || !findings.missing.length;
      more.textContent = 'Check more files · ' + findings.missing.length + ' missing';
      retry.hidden = sample || !findings.missing.length;
      retry.textContent = 'Copy missing names';
      retry.onclick = async () => {
        try {
          await navigator.clipboard.writeText(findings.missing.join('\n'));
          retry.textContent = 'Copied';
        } catch { retry.textContent = 'Use Download review'; }
      };
      const groups = [
        ['Missing', findings.missing], ['Unexpected', findings.unexpected],
        ['Duplicates in expected list', findings.duplicateExpected], ['Duplicates in selected files', findings.duplicateActual],
        ['Invalid expected names', findings.invalidExpected], ['Invalid selected names', findings.invalidActual]
      ].filter(([, names]) => names.length);
      const counts = `${wanted.length} expected, ${found.length} selected.`;
      const headline = !groups.length ? 'All filenames match.' : findings.missing.length
        ? 'Filenames need review.' : 'No missing names found. Review the other flags below.';

      summary.textContent = [sample && 'Example with fictional filenames.', counts, headline]
        .filter(Boolean).join(' ');
      results.replaceChildren();
      report = [counts, headline, ...groups.flatMap(([label, names]) => ['', label, ...names])].join('\n');
      for (const [label, names] of groups) {
        element('h3', label + ' · ' + names.length, results);
        const list = element('ul', '', results);
        for (const name of names) element('li', name, list);
      }
    }

    function update() {
      releaseDownload();
      more.hidden = true;
      undo.hidden = !batches.length;
      retry.hidden = true;
      retry.onclick = null;
      const wanted = expected.value.split(/[\r\n\t]+/).map(name => name.trim()).filter(Boolean);
      const found = Array.from(actual.files, file => file.name).concat(batches.flat());
      download.disabled = !wanted.length || !found.length;
      if (download.disabled) {
        onMissing(0);
        summary.textContent = 'Enter expected names and select downloaded PDFs to compare.';
        results.replaceChildren();
        report = '';
        return;
      }
      render(wanted, found);
    }

    start.addEventListener('click', () => {
      start.hidden = true;
      form.hidden = false;
      actions.hidden = false;
      update();
      expected.focus();
    });
    expected.addEventListener('input', update);
    actual.addEventListener('change', () => { batches.length = 0; update(); });
    clear.addEventListener('click', () => {
      expected.value = '';
      actual.value = '';
      batches.length = 0;
      update();
      expected.focus();
    });
    download.addEventListener('click', () => {
      if (!report) return;
      releaseDownload();
      reportUrl = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = reportUrl;
      link.download = 'pdf-filename-review.txt';
      link.click();
    });

    render(['deed-101.pdf', 'deed-102.pdf', 'deed-103.pdf'],
      ['deed-101.pdf', 'deed-101.pdf', 'deed-104.pdf'], true);
    return () => {
      expected.value = '';
      actual.value = '';
      batches.length = 0;
      report = '';
      releaseDownload();
      panel.replaceChildren();
      panel.remove();
    };
  }

  window.FileCheck = { compare, mount };
})();
