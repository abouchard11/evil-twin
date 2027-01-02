"""No model calls. Check the local payout pilot's evidence and decision boundaries."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import jev_payout as j

class Pilot(unittest.TestCase):
    def test_fee(self):
        self.assertEqual(j.reconcile('processing_fee',j.FEE)[0][-1],'fee_verified')
        for category,record in [('refund',j.FEE),('unknown',j.FEE),('processing_fee',None),
                                ('processing_fee',('F17',6931,555)),('processing_fee',('F17',4827,550)),
                                ('processing_fee',('F18',4827,555))]:
            self.assertEqual(j.reconcile(category,record)[0][-1],'unresolved')

    def test_no_model_override(self):
        rows=j.reconcile('processing_fee',j.FEE)
        self.assertEqual(rows[1][-1],'matched')
        self.assertEqual(rows[2],[8142,24000,'',0,'','missing'])

    def test_abstain(self):
        def response(winner='refund',fit=.95,model=j.MODEL):
            return dict(model=model,usage={'input_tokens':123},answers={
                'fits':{'type':'noul','noul':fit},
                'match':{'type':'choice','choice':winner,
                         'probabilities':{k:float(k==winner) for k in j.TYPES}}})
        for pair in [(response(),response('unknown')),(response(fit=.5),response()),
                     (response(model='other'),response()),(response('invented'),response())]:
            replies=iter(pair)
            with self.assertRaises(j.Pause):
                j.decide(j.MEMO,j.TYPES,lambda x:None,lambda b:next(replies))

    def test_outage(self):
        def offline(_):
            raise TimeoutError
        with self.assertRaises(TimeoutError):
            j.decide(j.MEMO,j.TYPES,lambda x:None,offline)

    def test_lost_candidate(self):
        with self.assertRaises(j.Pause):
            j.select([{'id':j.CREATOR,'description':'Creator'}],lambda x:None,lambda b:None)

if __name__=='__main__':
    unittest.main()
