"""Validate design contracts and fictional examples. Does not contact your API."""
import json
from pathlib import Path
import yaml
from openapi_spec_validator import validate
from openapi_schema_validator import OAS30Validator
base=Path(__file__).resolve().parent
spec=yaml.safe_load((base/'openapi.yaml').read_text())
validate(spec)
schemas=spec['components']['schemas']
def expand(x):
    if isinstance(x,dict):
        if '$ref' in x:
            return expand(schemas[x['$ref'].split('/')[-1]])
        return {k:expand(v) for k,v in x.items()}
    if isinstance(x,list):
        return [expand(a) for a in x]
    return x
fixtures={}
for name,typ in json.loads((base/'fixture_map.json').read_text()).items():
    record=json.loads((base/'fixtures'/f'{name}.json').read_text())
    OAS30Validator(expand(schemas[typ]),format_checker=OAS30Validator.FORMAT_CHECKER).validate(record)
    fixtures[name]=record
for name,pct,v in [('open',95,1),('full',100,2),('withdrawn',95,3)]:
    o=fixtures[name]['order']
    assert o['remaining_quantity_kg']+o['reserved_quantity_kg']==o['required_quantity_kg']
    assert o['reserved_quantity_kg']*100//o['required_quantity_kg']==o['progress_percent']==pct
    assert not o['dispatch_allowed'] and o['version']==v
c=fixtures['comparison']
assert c['options'][2]==fixtures['agreement']['slips'][0]['selected']
for line,expected in zip(c['options'],[4125000,4105000,4165000],strict=True):
    assert line['gross_paisa']-line['loading_paisa']-line['share_paisa']-line['other_cost_paisa']==expected==line['net_paisa']
    assert line['delta_paisa']==expected-4125000
    assert line['share_paisa']*c['total_kg']==line['whole_fare_paisa']*c['quantity_kg']
assert c['break_even_fare_paisa']==(4250000-25000-4125000)*10000//500
assert fixtures['prices2']['median_per_40kg_paisa'] is None
assert fixtures['prices3']['median_per_40kg_paisa']==335000
print('Valid OpenAPI,',sum(len(x) for x in spec['paths'].values()),'operations,',len(fixtures),'fixtures. Demo checks passed.')
