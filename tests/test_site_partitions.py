import unittest
from scripts.site_partitions import amend


class SiteAccess(unittest.TestCase):
    def test_amendment_preserves_job_scope(self):
        grant = dict(Effect='Allow', Resource='arn:aws:dynamodb:ap-southeast-2:000000000000:table/hicore-maintenance-v1',
                     Action=['dynamodb:Query', 'dynamodb:PutItem', 'dynamodb:GetItem'],
                     Condition={'ForAllValues:StringEquals': {'dynamodb:LeadingKeys':
                                ['demo#SEM', 'demo#SIP', 'demo#SMN', 'demo#HCL']}})
        original = dict(Statement=[grant])
        new = amend(original)
        self.assertEqual(new['Statement'][:-1], original['Statement'])
        extra = new['Statement'][-1]
        self.assertEqual(extra['Resource'], grant['Resource'])
        self.assertEqual(extra['Action'], ['dynamodb:Query', 'dynamodb:PutItem'])
        self.assertEqual(extra['Condition']['ForAllValues:StringEquals']['dynamodb:LeadingKeys'],
                         ['site#SEM', 'site#SMN', 'site#SIP'])
        self.assertEqual(extra['Condition']['Null']['dynamodb:LeadingKeys'], 'false')
        with self.assertRaises(ValueError):
            amend(new)
        with self.assertRaises(ValueError):
            amend(dict(Statement=[dict(grant, Resource='*')]))
