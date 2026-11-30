"""Bounded transport recovery: never replay an outcome-unknown database write."""
import sys,unittest,subprocess
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools/academic'))
import local_db

class LocalTransportTests(unittest.TestCase):
    def test_dns_failure_retried_once_before_connection(self):
        results=[subprocess.CompletedProcess([],6,'','DNS unavailable'),subprocess.CompletedProcess([],0,'{"ok":true}\n200','')]
        with patch.object(local_db,'backend_ip',return_value='172.18.0.2') as ip,patch.object(local_db.subprocess,'run',side_effect=results) as run:
            self.assertEqual(local_db.request('rpc/pf_cancel_booking',payload={}), (200,{'ok':True}))
            self.assertEqual(run.call_count,2);self.assertEqual(ip.call_args.args,(True,))
    def test_connect_failure_is_bounded(self):
        with patch.object(local_db,'backend_ip',return_value='172.18.0.2'),patch.object(local_db.subprocess,'run',return_value=subprocess.CompletedProcess([],7,'','unavailable')) as run:
            with self.assertRaises(local_db.BackendUnavailable):local_db.request('rpc/pf_cancel_booking',payload={})
            self.assertEqual(run.call_count,2)
    def test_timeout_write_is_not_replayed(self):
        with patch.object(local_db,'backend_ip',return_value='172.18.0.2'),patch.object(local_db.subprocess,'run',return_value=subprocess.CompletedProcess([],28,'','timeout')) as run:
            with self.assertRaises(local_db.BackendUnavailable):local_db.request('rpc/pf_cancel_booking',payload={})
            self.assertEqual(run.call_count,1)
    def test_invalid_response_is_not_replayed(self):
        with patch.object(local_db,'backend_ip',return_value='172.18.0.2'),patch.object(local_db.subprocess,'run',return_value=subprocess.CompletedProcess([],0,'invalid\n200','')) as run:
            with self.assertRaises(local_db.BackendUnavailable):local_db.request('rpc/pf_cancel_booking',payload={})
            self.assertEqual(run.call_count,1)

if __name__=='__main__':unittest.main(verbosity=2)
