import * as T from 'three'
import {halfTurn,coal,steel} from './kit.js'
import {lettering} from './station.js'

function waterTower(kit){
  const {mat:m,group,rod,sign,label,box,light,obstacle,shadow}=kit
  sign('tank',g=>{
    g.fillStyle='#858177';g.fillRect(0,0,512,256)
    lettering(g,'HOLLOW',121,114,'#292e2b')
    lettering(g,'C R E E K',228,103,'#292e2b')
  })
  group(-13.35,0,-18.41,.64,()=>{
    const orange=0x8e553a
    obstacle(0,0,.394,12)
    shadow(0,0,1.825,1.825)
    rod(m.paint,0x85836f,[0,.23,0],[0,13.57,0],.365,.317,12)
    for(let j=0;j<6;j++){
      const a=j*halfTurn/3
      const anchor=(k,h)=>[Math.cos(k)*(.2*(14-h)+1.53),h,Math.sin(k)*(.2*(14-h)+1.53)]
      const [x,,z]=anchor(a,0)
      obstacle(x,z,.241,3.7)
      box(m.concrete,0xb8a68b,x,.33,z,.429,.66,.419)
      shadow(x,z,1.165,1.165)
      rod(m.paint,orange,anchor(a,0),anchor(a,13.241),.088,.071)
      for(let i=0;i<3;i++){
        const h=5.045+i*2.489,b=a+halfTurn/3
        rod(m.metal,steel,anchor(a,h),anchor(b,h),.052)
        rod(m.metal,steel,anchor(a,h),anchor(b,h+2.489),.022)
        rod(m.metal,steel,anchor(a,h+2.489),anchor(b,h),.022)
      }
    }
    rod(m.paint,0x593c30,[0,11.65,0],[0,13.16,0],.43,2.41,36)
    rod(m.paint,0xd0c5aa,[0,13.146,0],[0,17.23,0],2.415,2.419,36)
    rod(m.paint,0x603a28,[0,17.23,0],[0,18.907,0],2.644,.259,36)
    for(const h of [13.112,13.458,14.24,16.886,17.233])
      rod(m.paint,0x66473c,[0,h,0],[0,h+.076,0],2.461,2.461,36)
    rod(m.paint,0x4b534c,[0,13.627,0],[0,13.761,0],2.882,2.882,36)
    for(let j=0;j<28;j++){
      const a=j*2*halfTurn/28,b=(j+1)*2*halfTurn/28
      const rail=(angle,h)=>[Math.cos(angle)*2.852,h,Math.sin(angle)*2.852]
      rod(m.metal,coal,rail(a,13.692),rail(a,14.548),.021)
      rod(m.metal,coal,rail(a,14.548),rail(b,14.548),.021)
    }
    box(m.paint,0x7f775e,0,15.705,2.439,3.098,1.714,.103)
    label('tank',0,15.705,2.497,3.013,1.611)
    rod(m.paint,0x522a20,[0,18.81,0],[0,19.6,0],.129)
    rod(m.glow,new T.Color(2,.13,.014),[0,19.6,0],[0,19.81,0],.117)
    light(0,19.776,0,0xff3416,1.19,3,3.13,'beacon')
  })
}

function powerLines(kit){
  const {mat:m,box,rod,cable,light,obstacle,shadow,group}=kit
  for(const s of [-1,1]){
    const points=s===1?[27.76,13.34,.91,-11.45,-21.88,-36.17]:[25.508,12.2,-3.94,-17.33,-31.56]
    const x=s*4.417
    for(const [i,z] of points.entries()){
      const offset=s===-1&&i===1?-14.05:0
      const cx=x+offset
      group(cx,0,z,0,()=>{
        const h=s===1?8.67:8.04
        rod(m.wood,0x957768,[0,0,0],[0,h,0],.164,.105)
        shadow(0,0,1.311,1.037,.148)
        obstacle(0,0,.17)
        for(const y of [.396,1.264,2.022,4.283,h-.84])rod(m.metal,steel,[0,y,0],[0,y+.068,0],.177,.179)
        box(m.wood,0xaa9375,0,h-.526,0,2.811,.148,.178)
        for(const j of [-1,1]){
          rod(m.metal,steel,[0,h-1.45,.071],[j*.866,h-.52,.07],.023)
          for(const end of [j*.516,j*1.159]){
            rod(m.metal,steel,[end,h-.627,0],[end,h-.281,0],.022)
            for(let k=0;k<3;k++)rod(m.paint,0x71817a,[end,h-.306+.052*k,0],[end,h-.259+.052*k,0],.077,.05)
            if(!i)continue
            const dx=s===-1&&i===2?-14.05-offset:-offset
            const d=points[i-1]-z
            cable(m.flat,0x161412,[[end,h-.179,0],[end+dx*.5,h-1.352+.19*j,d*.5],[end+dx,h-.179,d]],.013)
          }
        }
        if(s===1&&i%2===1){
          rod(m.paint,0x7d837d,[.263,5.233,.152],[.263,6.203,.152],.237,.226,14)
          rod(m.metal,steel,[.263,6.188,.152],[.263,6.262,.152],.257)
          cable(m.flat,coal,[[.263,6.223,.15],[.511,6.714,.18],[.617,8.421,.01]],.017)
          rod(m.metal,steel,[0,4.86,0],[-1.331,5.723,0],.033)
          cable(m.metal,steel,[[0,5.371,0],[-.646,5.626,0],[-1.531,5.752,0],[-2.322,5.752,0]],.062)
          box(m.paint,0x626964,-2.381,5.68,0,.813,.218,.428)
          box(m.glow,new T.Color(3.9,4.55,5.63),-2.388,5.516,0,.682,.128,.336)
          light(-2.385,5.331,0,0xd6e4ff,105,11.41,3.925,i===3?'fault':'steady',.765)
        }
      })
    }
  }
  for(const [a,b] of [
    [[4.417,5.98,.91],[-4.417,6.32,-3.94]],
    [[4.417,6.793,-11.45],[-4.417,6.72,-17.33]],
    [[4.417,5.96,13.34],[8.264,4.74,15.34]]
  ]){
    cable(m.flat,0x191b1c,[a,[(a[0]+b[0])/2,(a[1]+b[1])/2-1.103,(a[2]+b[2])/2],b],.021)
  }
}

export function utility(kit){
  waterTower(kit)
  powerLines(kit)
}
