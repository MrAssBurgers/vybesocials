import {createContext,useCallback,useEffect,useRef,useContext,type ReactNode} from 'react';
const TimerTone=createContext<()=>void>(()=>{});
export const useTimerTone=()=>useContext(TimerTone);
export function MoveAudioProvider({enabled,children}:{enabled:boolean;children:ReactNode}){
  const sound=useRef<AudioContext|null>(null);
  useEffect(()=>{
    if(!enabled)return;
    const unlock=()=>{
      if(!window.AudioContext)return;
      try {sound.current??=new AudioContext();void sound.current.resume().catch(()=>{});}catch{/* Audio output is optional. */}
    };
    window.addEventListener('pointerdown',unlock);window.addEventListener('keydown',unlock);
    return ()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);if(sound.current)void sound.current.close().catch(()=>{});sound.current=null;};
  },[enabled]);
  const play=useCallback(()=>{
    const ctx=sound.current;
    if(!enabled||document.hidden||!ctx||ctx.state!=='running')return;
    const note=ctx.createOscillator(),gain=ctx.createGain();
    note.frequency.value=660;gain.gain.setValueAtTime(.0001,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.07,ctx.currentTime+.02);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.22);
    note.connect(gain);gain.connect(ctx.destination);note.onended=()=>{note.disconnect();gain.disconnect();};note.start();note.stop(ctx.currentTime+.24);
  },[enabled]);
  return <TimerTone.Provider value={play}>{children}</TimerTone.Provider>;
}
