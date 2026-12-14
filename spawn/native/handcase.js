import { cases, caseMarks } from '../../shared/case-marks.js'
import { build, material } from 'lib/mesh'
export { attributes } from 'lib/mesh'
export const schema = { kind: ['health', 'ammo', 'scatter', 'carbine', 'pistol', 'knife', 'sword', 'sledge', 'ak', 'deagle'] }
export const local = true
export const pointerEvents = 'none'
export const surfaces = {}
export const textures = {}
export const shader = material(surfaces, textures)

// One cached mesh per case style. Recessed corners, edge bands and two
// matching marks make supplies identifiable from either side of the road.
export function mesh(m,lod,thing){
  const type=thing.handcase.kind
  const medicine=type==='health'
  const {hue,width,height}=cases[type]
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
      const lip=side*.471
      g.box([-.275,.37-.006/height,lip-.007],[.275,.37+.006/height,lip+.007],.004)
      for(const [x,y,w,h] of caseMarks(type)){
        const cx=x*side
        g.box([cx-w/2,y-.045-h/2,z-.014],[cx+w/2,y-.045+h/2,z+.014])
      }
      g.box([side*.48-.012,.27,-.24],[side*.48+.012,.4,.24],.009)
    }
    for(const [x,y,w,h] of caseMarks(type)){
      g.box([x-w/2,.493,(-y-h/2)*height/width],[x+w/2,.5,(-y+h/2)*height/width])
    }
  },surfaces,textures)
}
