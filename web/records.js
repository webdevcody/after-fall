const recordKey='afterfall.hollowCreek.v1'
export function records(){
  try{
    const {bestScore,bestWave}=JSON.parse(localStorage.getItem(recordKey))
    if([bestScore,bestWave].every(v=>Number.isSafeInteger(v)&&v>=0))return {bestScore,bestWave}
  }catch{/* Local storage may be unavailable in embeds. */}
  return {bestScore:0,bestWave:0}
}
export function keepRecords(state){
  const {bestScore,bestWave}=records()
  state.bestScore=Math.max(bestScore,state.bestScore,state.score)
  state.bestWave=Math.max(bestWave,state.bestWave,state.wave)
  try{
    localStorage.setItem(recordKey,JSON.stringify({bestScore:state.bestScore,bestWave:state.bestWave}))
  }catch{/* Retain this tab's records even when storage is blocked. */}
}
