"""Prepare a review-only amendment from an existing maintenance policy on stdin.

No AWS calls. The input is the decoded PolicyDocument, not an IAM response.
Reject templates for other tables or with unexpected grants or conditions.
"""
import copy
import json
import sys

PARTITIONS = ['site#SEM', 'site#SMN', 'site#SIP']
ACTIONS = {'dynamodb:Query', 'dynamodb:PutItem'}


def amend(document):
    result = copy.deepcopy(document)
    statements = result['Statement']
    if not isinstance(statements, list):
        raise ValueError('Expected a list of statements')
    grants = []
    for grant in statements:
        if grant.get('Effect') != 'Allow':
            continue
        resources = grant.get('Resource')
        if isinstance(resources, list) and len(resources) == 1:
            resources = resources[0]
        if not isinstance(resources, str) or '*' in resources or not resources.endswith(':table/hicore-maintenance-v1'):
            continue
        if grant.get('Sid') == 'SiteRecordPartitions':
            raise ValueError('Site partition amendment already exists')
        if not ACTIONS.issubset(grant.get('Action', [])):
            continue
        keys = grant.get('Condition', {}).get('ForAllValues:StringEquals', {}).get('dynamodb:LeadingKeys', [])
        if sorted(keys) == sorted(['demo#SEM', 'demo#SIP', 'demo#SMN', 'demo#HCL']):
            grants.append(grant)
    if len(grants) != 1:
        raise ValueError('Expected exactly one maintenance grant')
    site = copy.deepcopy(grants[0])
    site['Sid'] = 'SiteRecordPartitions'
    site['Action'] = [action for action in site['Action'] if action in ACTIONS]
    condition = site['Condition']
    condition['ForAllValues:StringEquals']['dynamodb:LeadingKeys'] = PARTITIONS.copy()
    condition.setdefault('Null', {})['dynamodb:LeadingKeys'] = 'false'
    statements.append(site)
    return result


if __name__ == '__main__':
    json.dump(amend(json.load(sys.stdin)), sys.stdout, indent=2)
    print()
