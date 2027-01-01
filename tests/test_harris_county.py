from datetime import date
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import harris_county as hc


class Monitor(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.watch = self.root / 'watchlist.csv'
        self.watch.write_text('label,subdivision,lot,block,notes\nA,Test Site,02,1,keep me\n')
        self.raw = ['RP-2025-123456', '06/01/2025', 'W/D', 'Desc:\tTEST SITE\nLot:\t02\nBlock:\t1', '3']
        self.parcel = dict(label='A', subdivision='Test Site', lot='02', block='1')
        self.record = hc.parse(self.raw, self.parcel)

    def scan(self, fn):
        return hc.run(self.root, date(2025, 6, 1), date(2025, 6, 30), fn, 'login required')

    def test_rerun_preserves_source_and_reports_new_records_only(self):
        first = self.scan(lambda *_: [self.record])
        second = self.scan(lambda *_: [self.record])
        self.assertEqual((first['new'], second['new'], second['total']), (1, 0, 1))
        self.assertIn('keep me', self.watch.read_text())
        self.assertEqual(len(list((self.root / 'runs').glob('*/summary.json'))), 2)
        self.assertEqual(len(list((self.root / 'index-copies').glob('*.html'))), 1)

    def test_missing_previous_hit_is_reviewed_without_deleting_history(self):
        self.scan(lambda *_: [self.record])
        result = self.scan(lambda *_: [])
        self.assertEqual((result['total'],result['not_seen']), (1,1))

    def test_lot_mismatch_is_never_silently_assigned(self):
        self.assertFalse(hc.parse(self.raw, dict(self.parcel, lot='2'))['exact'])
        self.assertFalse(hc.parse(self.raw, dict(self.parcel, section='2'))['exact'])
        self.assertFalse(hc.parse(self.raw, dict(self.parcel, block=''))['exact'])

    def test_failed_query_is_not_an_empty_search(self):
        self.scan(lambda *_: [self.record])
        def failed(*args):
            raise RuntimeError('site changed')
        after = self.scan(failed)
        self.assertEqual((after['errors'],after['total'],after['not_seen']), (1,1,0))

    def test_repeated_file_number_changed_or_added(self):
        self.scan(lambda *_: [self.record])
        extra = dict(self.record, number='RP-2025-222222')
        second = self.scan(lambda *_: [dict(self.record,pages=5), extra])
        self.assertEqual((second['new'],second['changed'],second['total']), (1,1,2))

    def test_duplicate_identity_ignores_label_spacing_and_case(self):
        with self.watch.open('a') as f:
            f.write('Different label, TEST   site ,02,1,\n')
        with self.assertRaisesRegex(ValueError, 'Duplicate watchlist property'):
            hc.watchlist(self.watch)

    def test_local_pdf_needs_verification_and_invalid_pdf_stays_missing(self):
        folder = self.root / 'originals'
        folder.mkdir()
        pdf = folder / (self.record['number'] + '.pdf')
        pdf.write_bytes(b'<html>login page</html>')
        self.assertEqual(self.scan(lambda *_: [self.record])['missing_originals'], 1)
        pdf.write_bytes(b'%PDF-1.5')
        self.assertEqual(self.scan(lambda *_: [self.record])['missing_originals'], 0)
        self.assertIn('Verify local copy', (self.root / 'review.csv').read_text())
        self.assertIn('unchecked', (self.root / 'filings.csv').read_text())

    def test_bad_rows_are_rejected(self):
        for raw in [self.raw[:3], ['../a', *self.raw[1:]], [*self.raw[:-1], 'x']]:
            with self.assertRaises(ValueError):
                hc.parse(raw,self.parcel)


if __name__ == '__main__':
    unittest.main()
