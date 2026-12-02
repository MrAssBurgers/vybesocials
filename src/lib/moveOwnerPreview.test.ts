// @vitest-environment node
import {describe, expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {canUseMove, MOVE_OWNER_PREVIEW} from '../../functions/src/_shared/movePreview';
vi.mock('../../functions/src/_shared/admin.js',()=>({db:{collection:()=>({})},requireAuth:(request:{auth:{uid:string}})=>request.auth.uid}));
import {actorUid} from '../../functions/src/_shared/moveAccess';
import {gymBroSession} from '../../functions/src/gymBro';
import {moveWorkoutReward} from '../../functions/src/moveRewards';

const owner='703760a8-1245-4fc1-b242-32619ecc0ef3';
const request=(uid:string,action:string)=>({auth:{uid,token:{firebase:{sign_in_provider:'password'}}},data:{expectedOwnerUid:uid,action}});
describe('production owner preview',()=>{
  it('uses the same exact Firebase UID on both sides and in the private journal rule',()=>{
    expect(MOVE_OWNER_PREVIEW).toBe(true);
    expect(canUseMove(owner)).toBe(true);
    for(const candidate of [undefined,'admin','mrassburgers','e78010f2-d5f1-428b-b5df-8fc6b768772d'])expect(canUseMove(candidate)).toBe(false);
    const rules=readFileSync('firestore.rules','utf8');
    expect(rules).toContain("request.auth.uid == '"+owner+"' && ownsProfileId(userId)");
    expect(rules).toContain("!(collectionId in ['move_sessions','move_preferences'])");
  });
  it('denies other accounts before reading fitness data or allocating rewards',async()=>{
    expect(()=>actorUid(request('other','summary') as never)).toThrow();
    await expect(moveWorkoutReward.run(request('other','allocate') as never)).rejects.toMatchObject({code:'permission-denied'});
  });
  it('never sends an invite to another account during the owner preview',async()=>{
    await expect(gymBroSession.run(request(owner,'invite') as never)).rejects.toMatchObject({code:'permission-denied'});
    expect(await gymBroSession.run(request(owner,'list') as never)).toEqual({rooms:[]});
  });
});
