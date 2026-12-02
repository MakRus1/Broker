import pytest
from uuid import uuid4

@pytest.mark.parametrize('action', ['save','get','list','history','revision'])
async def test_rfq_proxy_preserves_versions_and_session(browser, mockserver, action):
    await browser.sign_in()
    rfq_id,inquiry_id,segment_id=[str(uuid4()) for _ in range(3)]
    item={'revision':2,'inquiry_number':'ENQ-1','route_segment':{'id':segment_id,'type':'international_road','plan':{'origin_name':'Роттердам','destination_name':'Москва','arrival_date':'2030-01-15'}},
          'input':{'id':rfq_id,'inquiry_id':inquiry_id,'route_segment_id':segment_id,
                   'title':'Фрахт','responsible_subject':'author','status':'in_progress','quotes':[]}}
    body={**item['input'],'expected_revision':1} if action=='save' else {'id':inquiry_id if action=='list' else rfq_id}
    if action=='history':body.update(before=10,limit=50)
    if action=='revision':body['revision']=2
    event={'id':9,'action':'update_rfq','actor':'issuer#author','occurred_at':'2026-11-08T12:00:00+00:00','revision':2,
           'changes':[{'field':'title','kind':'text','before':['Перевозка'],'after':['Фрахт'],'subject':{'entity':'rfq_quote','id':rfq_id}}]}
    expected={'items':[event]} if action=='history' else {'items':[item]} if action=='list' else {'item':item}
    @mockserver.json_handler('/api/v1/sales/rfqs/'+action)
    def endpoint(request):
        assert request.headers['Authorization'].startswith('Bearer ')
        assert request.json==body
        return expected
    response=await browser.post('/api/v1/sales/rfqs/'+action,body)
    assert response.status==200
    result=response.json()
    assert result==expected
