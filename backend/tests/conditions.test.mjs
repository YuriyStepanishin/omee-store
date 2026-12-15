import test from 'node:test';
import assert from 'node:assert/strict';
import {readConditions,saveConditions} from '../src/services/conditions.js';
import {contentRepository} from '../src/models/content.js';

const data = {delivery:'Доставка', pickup:'Студія', returns:'Обмін'};
test('draft stays private before and after publication', async () => {
  const values = new Map();
  const pool = {async query(sql,params) {
    if (sql.includes(' AS conditions')) {
      assert.ok(sql.includes("key='conditions_current'"));
      return {rows:[{conditions:values.get('conditions_current')}]};
    }
    if (params) for (const key of params[0]) values.set(key,JSON.parse(params[1]));
    return {rows:Array.from(values,([key,value]) => ({key,value}))};
  }};
  const repo = contentRepository(pool);
  await saveConditions(pool,{...data,publish:false});
  assert.equal((await repo.publicInfo()).conditions,null);
  await saveConditions(pool,{...data,publish:true,extra:'private'});
  await saveConditions(pool,{...data,returns:'',publish:false});
  assert.equal((await readConditions(pool)).draft.returns,'');
  assert.deepEqual((await repo.publicInfo()).conditions,data);
});

test('rejects incomplete publications and invalid payloads', async () => {
  for (const patch of [{publish:'true'},{pickup:' '},{returns:42},{delivery:'x'.repeat(8001)}])
    await assert.rejects(saveConditions(null,{...data,publish:true,...patch}),{status:400});
});
