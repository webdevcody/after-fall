import * as T from 'three'
import {rightAngle,coal,steel,cream,vermilion,teal} from './kit.js'
import {lettering} from './station.js'

function signs({sign}){
  for(const [id,title,subtitle,paper,ink] of [
    ['yard','WEST YARD','FUEL  •  SERVICE','#752714','#ffd596'],
    ['diesel','DIESEL','NO SMOKING','#d8972c','#251e17'],
    ['tower','WATER WORKS','HOLLOW CREEK','#17393f','#b5e8df'],
    ['triage','+    TRIAGE    +','EAST  CLINIC','#532228','#f0dfc8'],
    ['transit','MILL ROAD','HOLLOW CREEK','#254038','#e6dfbc']
  ])sign(id,g=>{
    g.fillStyle=paper;g.fillRect(0,0,512,256)
    g.fillStyle=ink;g.fillRect(0,158,512,7)
    lettering(g,title,129,116,ink,463)
    lettering(g,subtitle,231,53,ink,443)
  })
}

function fuelYard({group,mat:m,box,rod,light,label,wall,cable,shadow}){
  group(-16.46,0,.387,0,()=>{
    // Two low horizontal tanks break sightlines down the service lane.
    wall(0,0,3.231,3.998,1.93)
    shadow(0,0,5.841,6.913)
    for(const x of [-.809,.809]){
      const color=x>0?0xcac2a3:0x974f2b
      rod(m.paint,color,[x,1.138,-1.908],[x,1.138,1.908],.729,.729,24)
      for(const z of [-1.318,1.318]){
        box(m.concrete,0xc3baa4,x,.297,z,1.516,.594,.376)
        rod(m.metal,steel,[x,1.138,z-.063],[x,1.138,z+.063],.761,.761,24)
      }
      rod(m.metal,coal,[x,1.86,-.647],[x,2.046,-.647],.183)
      cable(m.metal,steel,[[x,1.137,1.923],[x,1.137,2.086],[x,.51,2.089],[x,.019,1.791]],.039)
      for(const d of [-1,1])group(x,1.431,1.918*d,d===1?0:Math.PI,()=>label('diesel',0,0,0,.674,.364))
    }
    for(const x of [-1.501,1.501])rod(m.paint,coal,[x,0,-1.768],[x,3.315,-1.768],.062)
    box(m.paint,coal,0,2.88,-1.76,3.221,.967,.139)
    for(const yaw of [0,Math.PI])group(0,2.88,-1.76,yaw,()=>label('yard',0,0,.083,3.145,.917))
    box(m.glow,new T.Color(.56,.173,.047),0,3.386,-1.758,2.97,.063,.216)
    light(0,3.552,-1.71,0xff6227,4.5,5.6,1.366,'fault')
  })
}

function triage({mat:m,group,box,rod,shadow,label,light,obstacle,wall}){
  // Open on all four sides. The tent marks a resupply stop without
  // creating a doorway that a single infected can block.
  group(16.816,0,15.291,0,()=>{
    for(const d of [-1,1]){
      box(m.wood,0xc3bca1,d*1.159,3.077,0,2.552,.084,5.325,-d*.337)
      box(m.paint,0x756453,d*2.38,2.559,0,.095,.268,5.313)
      for(const z of [-2.486,2.486]){
        const x=d*2.304
        rod(m.paint,steel,[x,0,z],[x,2.698,z],.049)
        rod(m.paint,cream,[x,0,z],[x,.219,z],.106)
        shadow(x,z,.708,.708)
        obstacle(x,z,.07,2.625)
        rod(m.paint,steel,[0,3.381,z],[x,2.674,z],.036)
      }
      group(0,2.596,d*2.563,d===1?0:Math.PI,()=>{
        box(m.paint,vermilion,0,0,0,4.66,.427,.084)
        label('triage',0,0,.046,2.193,.512,true)
        box(m.glow,new T.Color(1.94,2.33,2.83),0,.038,-.311,1.576,.107,.089)
      })
    }
    light(.116,2.411,1.849,0xb9d6fe,10.25,6.42,1.625)
    for(const d of [-1,1]){
      group(d*1.561,0,d*.462,0,()=>{
        box(m.metal,steel,0,.669,0,.773,.087,1.783)
        box(m.wood,0xb6b496,0,.757,0,.735,.128,1.735)
        box(m.wood,cream,0,.87,-d*.512,.509,.16,.418)
        for(const x of [-.301,.301])for(const z of [-.759,.759])rod(m.paint,steel,[x,.009,z],[x,.707,z],.028)
        wall(0,0,.773,1.779,.809)
        shadow(0,0,1.428,2.708)
      })
    }
  })
}

function services(kit){
  const {mat:m,group,box,label,wall,shadow,rod,light,obstacle,cable}=kit
  for(const [x,z,yaw] of [[16.818,.582,rightAngle],[-15.707,-11.289,-rightAngle],[15.755,-17.715,0]]){
    group(x,0,z,yaw,()=>{
      box(m.paint,teal,0,.796,0,2.254,1.254,1.264)
      for(const y of [.321,1.319])box(m.metal,steel,0,y,0,2.309,.093,1.314)
      for(const d of [-1,1]){
        box(m.flat,0x33302b,d*.571,1.437,0,1.12,.105,1.321)
        for(const s of [-1,1])rod(m.flat,coal,[d*.833,.017,s*.452],[d*.833,.237,s*.452],.079)
      }
      shadow(0,0,3.449,2.469)
      wall(0,0,2.307,1.329,1.479)
    })
  }
  group(-13.35,0,-18.41,.64,()=>{
    box(m.paint,teal,0,3.657,.539,3.204,.939,.107)
    for(const yaw of [0,Math.PI])group(0,3.657,.539,yaw,()=>label('tower',0,0,.06,3.12,.864))
    rod(m.paint,steel,[0,.827,.361],[0,.827,2.19],.193)
    rod(m.paint,steel,[0,0,2.19],[0,.823,2.19],.197)
    box(m.glow,new T.Color(.061,.094,.148),0,3.142,.629,2.708,.081,.121)
    light(0,2.879,.912,0xb3cfff,4.08,4.2,1.27)
    wall(0,1.194,.484,2.342,1.041)
  })
  for(const [x,z,yaw] of [[-20.58,-4.472,rightAngle],[20.58,-4.472,-rightAngle],[-19.991,21.33,rightAngle],[18.986,-21.341,-rightAngle]]){
    group(x,0,z,yaw,()=>{
      rod(m.paint,0x544445,[0,0,0],[0,4.893,0],.092)
      obstacle(0,0,.129,5)
      box(m.paint,0x455453,0,4.834,.521,.347,.188,1.122)
      box(m.glow,new T.Color(2.74,3.12,3.994),0,4.706,.832,.261,.078,.488)
      light(0,4.519,.912,0xc8d8ff,56,9.06,2.882,'steady',.78)
      label('transit',0,2.709,.167,1.639,.689)
      box(m.paint,teal,0,2.709,.108,1.712,.749,.112)
    })
  }
  // Dead power line carried between the existing uprights, above head height.
  cable(m.flat,coal,[[20.58,4.61,-4.47],[18.8,3.564,-6.73],[16.17,4.31,-9.59]],.022)
}

export function lanes(kit){
  signs(kit)
  fuelYard(kit)
  triage(kit)
  services(kit)
}
