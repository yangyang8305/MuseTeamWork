import sys; sys.path.insert(0,'.')
from repo_hygiene_gate import violations
def test_process_dirs_blocked():
    v=violations(['task-331/x.py','work-733/y.md','deliveries/v1.md','verify/t.mjs'])
    assert len(v)==4
def test_generated_blocked():
    v=violations(['console-v191.html','a.mjs.b64','x.log','y.bak'])
    assert len(v)==4
def test_product_allowed():
    v=violations(['console/console.html','tests/test_a.py','docs/delivery/manual.md','README.md','fleet_send.py','docs/archive/task-331-report.md'])
    assert v==[]
if __name__=='__main__':
    test_process_dirs_blocked(); test_generated_blocked(); test_product_allowed(); print('3/3 PASS')
