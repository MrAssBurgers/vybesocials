import {useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {useFriends} from '@/hooks/useFriends';
import {createDmChat} from '@/lib/firebase/chats';
import {repairConversationForSend} from '@/lib/dmMembershipRepair';
import {insertDmMessage} from '@/lib/dmSendCore';
import {reportAccountGuard} from '@/lib/reportModerationService';
import type {MoveOwner} from './moveService';

export function SendWorkoutCard({owner,text,url}:{owner:MoveOwner;text:string;url:string}){
  const {data:friends=[]}=useFriends();
  const [target,setTarget]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const attempt=useRef<{key:string;id:string}>();
  async function send(){
    if(!target||busy)return;
    const content=text+'\n'+url;
    const key=JSON.stringify([owner.uid,target,content]);
    if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
    const id=attempt.current.id;
    setBusy(true);
    try{
      const guard=reportAccountGuard(owner.uid);guard();
      const conversation=await createDmChat(target,guard);guard();
      if(!conversation)throw Error();
      await repairConversationForSend(conversation,owner.profileId,target);guard();
      const {data,error}=await insertDmMessage({conversation_id:conversation,sender_id:owner.profileId,
        message_type:'text',content,client_message_id:id},{otherProfileId:target,accountGuard:guard});
      guard();if(error||!data?.id)throw Error();
      setStatus('Workout card sent.');setTarget('');attempt.current=undefined;
    }catch{setStatus('Could not confirm delivery. Retry the same card.');}finally{setBusy(false);}
  }
  return <div className="mv-flow"><label>Send in a VYBE DM<select disabled={busy} value={target} onChange={e=>setTarget(e.target.value)}><option value="">Choose a friend</option>{friends.map(f=><option key={f.id} value={f.id}>{f.display_name||f.username}</option>)}</select></label>
  <Button disabled={busy||!target} onClick={send}>Send this card</Button><p role="status">{status}</p></div>;
}
