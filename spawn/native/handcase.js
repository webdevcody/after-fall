import { build, material } from 'lib/mesh'
export { attributes } from 'lib/mesh'
export const schema = { kind: ['health', 'ammo', 'scatter', 'carbine'] }
export const local = true
export const pointerEvents = 'none'
export const surfaces = {}
export const textures = {}
export const shader = material(surfaces, textures)

// One cached mesh per case style. Recessed corners, edge bands and two
// matching marks make supplies identifiable from either side of the road.
export function mesh(m,lod,thing){
  const type=thing.handcase.kind
  const medicine=type==='health',ammo=type==='ammo'
  const hue=medicine?24:ammo?93:type==='scatter'?49:183
  build(m,g=>{
    g.roughness(.72)
    g.metalness(.26)
    g.color(.24,.027,96)
    g.box([-.481,-.475,-.46],[.481,.363,.46],.068)
    g.color(.14,.012,133)
    g.box([-.482,.222,-.467],[.482,.285,.467],.023)
    g.color(medicine?.44:.36,.064,hue)
    g.box([-.484,.281,-.472],[.484,.494,.472],.048)
    for(const side of [-1,1]){
      const d=side*.318
      g.color(.22,.024,84)
      g.box([d-.05,-.486,-.482],[d+.05,.499,.482],.022)
      g.color(.16,.023,120)
      g.box([-.454,-.469,side*.436-.028],[.454,-.328,side*.436+.028],.017)
      g.color(.49,.017,106)
      for(const front of [-1,1]){
        const z=front*.478
        g.box([d-.039,.078,z-.022],[d+.039,.36,z+.022],.014)
        g.box([d-.052,.168,z-.023],[d+.052,.278,z+.023],.011)
      }
    }
    g.color(.79,.132,hue)
    g.emissive(.83,.145,hue,.86)
    for(const side of [-1,1]){
      const z=side*.465
      if(medicine){
        g.box([-.039,-.296,z-.014],[.039,.175,z+.014],.009)
        g.box([-.14,-.131,z-.015],[.14,.017,z+.015],.009)
      }else if(ammo){
        for(let i=-1;i<=1;i++)g.box([.094*i-.026,-.245,z-.013],[.094*i+.026,.105,z+.013],.009)
      }else{
        g.box([-.185,-.087,z-.015],[.185,.013,z+.015],.009)
      }
      g.box([side*.48-.012,.27,-.24],[side*.48+.012,.4,.24],.009)
    }
    if(medicine){
      g.box([-.045,.493,-.185],[.045,.5,.185],.002)
      g.box([-.135,.493,-.059],[.135,.5,.059],.002)
    }
  },surfaces,textures)
}
