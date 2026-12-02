import { invokeFunction } from '@/lib/firebase/functionsService';

export type MoveOwner = { uid:string; profileId:string };
export type MoveSettings = { visibility:'private'|'friends'|'community'; sounds:boolean; celebrations:boolean; style:'calm'|'energetic'|'direct' };
export const defaultSettings: MoveSettings = {visibility:'private',sounds:false,celebrations:true,style:'calm'};
export type ScoreSummary = {visible:boolean;points?:number;level?:number;settings?:MoveSettings};
export async function moveCall<T>(name:string, owner:MoveOwner, body:Record<string,unknown>):Promise<T> {
  const {data,error} = await invokeFunction<T>(name,{...body,expectedOwnerUid:owner.uid,expectedProfileId:owner.profileId});
  if (error || data == null) throw new Error(error?.message || 'MOVE could not connect. Try again.');
  return data;
}
