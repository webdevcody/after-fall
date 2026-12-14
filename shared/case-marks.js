// Both renderers use the same case dimensions, pickup scale and silhouette.
// Color is sRGB for the web, hue is OKLCH degrees for Spawn.
function spec(length,color,hue,scale=0){
  return {length,height:scale?.253:.267,width:scale?.42:.32,color,hue,scale}
}
export const cases={
  health:spec(.49,0xff817a,24),ammo:spec(.49,0xecca6b,93),
  scatter:spec(.89,0xff9448,49,1.015),carbine:spec(.89,0x6ce7d9,183,1.11),
  pistol:spec(.65,0x74b1ff,252,1.55),knife:spec(.65,0x92ffd3,163,1.55),
  ak:spec(.89,0xf38c69,38,1.065),deagle:spec(.65,0xd2cbff,294,1.45),sword:spec(1.12,0xffe6b5,88,1.1),
  sledge:spec(1.12,0xffc132,82,1.1)
}

// Rows are drawn top to bottom. Adjacent lit cells become one raised bar.
// Each symbol occupies the same physical area regardless of case length.
const icons={
  health:['...##...','...##...','...##...','########','########','...##...','...##...','...##...'],
  ammo:['........','##.##.##','##.##.##','##.##.##','##.##.##','##.##.##','##.##.##','........'],
  pistol:['........','.#######','########','########','.##.....','###.....','##......','........'],
  knife:['..##....','..###...','..####..','..####..','..####..','.######.','...##...','...##...'],
  sword:['......##','.....###','....###.','#..###..','.####...','..##....','.####...','##..##..'],
  sledge:['.######.','########','########','...##...','...##...','...##...','...##...','...##...'],
  ak:['........','........','.######.','########','..##.###','..##..##','.##.....','........'],
  deagle:['........','########','########','########','.#..#...','###.....','###.....','........'],
  scatter:['........','........','########','########','........','########','########','........'],
  carbine:['........','.....##.','.....##.','########','########','........','........','........']
}
const marks={}
for(const kind in cases){
  const rows=icons[kind],bars=[]
  const dx=.018/cases[kind].length,dy=.018/cases[kind].height
  for(let row=0;row<rows.length;row++){
    const line=rows[row]
    for(let x=0;x<line.length;){
      if(line[x]!== '#'){x++;continue}
      const begin=x
      while(line[x]==='#')x++
      bars.push([((x+begin)/2-4)*dx,(3.5-row)*dy,(x-begin)*dx,dy])
    }
  }
  marks[kind]=bars
}
export function caseMarks(kind){return marks[kind]}
