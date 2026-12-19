"""Reproduce the published fixed-score ranking and sensitivity analysis."""
from pathlib import Path
import csv
import json
import math

p = Path(__file__).parent
protocol = json.loads((p/'protocol.json').read_text(encoding='utf-8'))
expected = json.loads((p/'RESULTS.json').read_text(encoding='utf-8'))
criteria = protocol['criteria']
ids = protocol['participantIds']
target = ids.index(protocol['targetId'])
with (p/'SCORE_MATRIX.csv').open(encoding='utf-8',newline='') as f:
    rows = list(csv.DictReader(f))
with (p/'EVIDENCE.csv').open(encoding='utf-8',newline='') as f:
    observations = list(csv.DictReader(f))
assert ids == [row['participant_id'] for row in rows] and len(set(ids)) == 10
weights = [c['weight'] for c in criteria]
assert len(criteria) == 7 and sum(weights) == 100
values = [[float(x[c['id']]) for c in criteria] for x in rows]
assert all(0 <= v <= 1 for row in values for v in row)
unknown = 0
for name,row in zip(ids,values):
    for criterion,value in zip(criteria,row):
        log = sorted((o for o in observations if o['participant_id']==name and o['criterion_id']==criterion['id']),key=lambda o:int(o['attempt']))
        assert log and [int(o['attempt']) for o in log] == list(range(1,len(log)+1))
        assert len(log) <= 2
        if log[-1]['result'] in ('sufficient','carried'):
            assert float(log[-1]['supported_step']) == value
        else:
            assert len(log)==2 and value==0
            unknown+=1

def score(values,weights):
    return min(100,sum((a*b for a,b in zip(values,weights)),0.0))

base = sorted(((name,score(row,weights)) for name,row in zip(ids,values)),key=lambda x:-x[1])
assert all(key == y['id'] and math.isclose(value,y['score'],abs_tol=1e-10) for (key,value),y in zip(base,expected['base']['ranking']))
assert base[0][0] == ids[target] and base[0][1] > base[1][1]+1e-9
assert expected['adverseMissing']['unknownCells']==unknown
assert expected['adverseMissing']['targetLowerScore']==base[0][1]
assert expected['adverseMissing']['maxOtherUpperScore']==base[1][1]
state=protocol['seed']
def uniform():
    global state
    state=(state+0x6d2b79f5)&0xffffffff
    x=state
    x=((x^(x>>15))*(x|1))&0xffffffff
    x=(x^((x+(((x^(x>>7))*(x|61))&0xffffffff))&0xffffffff))&0xffffffff
    return ((x^(x>>14))&0xffffffff)/4294967296

n,k,ties=50_000,0,0
min_gap=math.inf
for _ in range(n):
    w=[x*(0.7+0.6*uniform()) for x in weights]
    t=100/sum(w,0.0)
    w=[x*t for x in w]
    points=[score(x,w) for x in values]
    margin=points[target]-max(x for i,x in enumerate(points) if i!=target)
    min_gap=min(min_gap,margin)
    k+=int(margin>1e-9)
    ties+=int(abs(margin)<=1e-9)
z=1.959963984540054
q=k/n
lower=(q+z*z/(2*n)-z*math.sqrt(q*(1-q)/n+z*z/(4*n*n)))/(1+z*z/n)
other=expected['monteCarlo']
assert (other['N'],other['k'],other['ties'],other['seed']) == (n,k,ties,protocol['seed'])
assert math.isclose(other['wilsonLower95'],lower,abs_tol=1e-13)
assert math.isclose(other['minGap'],min_gap,abs_tol=1e-10)
print(json.dumps({'ranking':base,'unknownCells':unknown,'N':n,'k':k,'ties':ties,'minGap':min_gap,'wilsonLower95':lower},ensure_ascii=False))
