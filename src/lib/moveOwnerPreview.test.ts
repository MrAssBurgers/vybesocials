// @vitest-environment node
import {describe, expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {canUseMove, MOVE_OWNER_PREVIEW} from '../../functions/src/_shared/movePreview';
vi.mock('../../functions/src/_shared/admin.js',()=>({db:{collection:()=>({})},requireAuth:(request:{auth:{uid:string}})=>request.auth.uid}));
import {actorUid} from '../../functions/src/_shared/moveAccess';

const request=(uid:string,data:Record<string,unknown>,provider='password')=>({auth:{uid,token:{firebase:{sign_in_provider:provider}}},data});
describe('Fitness public beta',()=>{
  it('is open to every signed-in account and keeps the journal owner-only in rules',()=>{
    expect(MOVE_OWNER_PREVIEW).toBe(false);
    for(const uid of ['703760a8-1245-4fc1-b242-32619ecc0ef3','e78010f2-d5f1-428b-b5df-8fc6b768772d'])expect(canUseMove(uid)).toBe(true);
    for(const uid of [undefined,'',null,7])expect(canUseMove(uid)).toBe(false);
    const rules=readFileSync('firestore.rules','utf8');
    expect(rules).not.toContain('703760a8-1245-4fc1-b242-32619ecc0ef3');
    expect(rules).toContain("(collectionId in ['move_sessions','move_preferences'] && ownsProfileId(userId))");
    expect(rules).toContain("!(collectionId in ['move_sessions','move_preferences'])");
  });
  it('still refuses anonymous sessions and requests made for another account',()=>{
    expect(actorUid(request('alice',{expectedOwnerUid:'alice'}) as never)).toBe('alice');
    expect(()=>actorUid(request('alice',{expectedOwnerUid:'bob'}) as never)).toThrow();
    expect(()=>actorUid(request('alice',{expectedOwnerUid:'alice'},'anonymous') as never)).toThrow();
  });
});
