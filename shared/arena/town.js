import {practicals} from './town/practicals.js'
import {passage,rubble} from './town/ruins.js'
import {lanes} from './town/lanes.js'
import {scatter} from './town/scatter.js'
import {vehicles} from './town/vehicles.js'
import {treeline} from './town/treeline.js'
import {checkpoint} from './town/checkpoint.js'
import {street} from './town/main-street.js'
import {utility} from './town/utility.js'
import {townKit} from './town/kit.js'
import {station} from './town/station.js'
import {height,wetRoad} from './town/road.js'
import {applyLight,bakeLight} from './irradiance.js'

export async function createTown({scene,camera}){
  const kit=await townKit(scene)
  const clock={value:0}
  const releaseRoad=wetRoad(kit,clock)
  station(kit)
  street(kit)
  utility(kit)
  checkpoint(kit)
  vehicles(kit)
  scatter(kit)
  lanes(kit)
  passage(kit)
  const trees=treeline(kit)
  rubble(kit)
  kit.flush()
  practicals(kit,clock)
  const sun=scene.children.find(o=>o.isDirectionalLight)
  const field=bakeLight(height,trees,[],sun,kit.boxes)
  applyLight(scene,field)
  return {
    spawn:[1.15,22.82,.245],menu:[.35,23.92,.995,.075],height,
    obstacles:kit.obstacles,walls:kit.walls,bounds:[-21,-25,21,25],
    landmarks:kit.landmarks,
    lights:kit.lamps.map(({sprite,power,range,mode,beam})=>{
      const {x,y,z}=sprite.position
      return {x,y,z,color:sprite.material.color.getHex(),power,range,mode,beam}
    }),
    spawns:[],
    spawnPoints:[
      // Maintain several approaches out of sight from every block.
      [-19.36,22.75],[-7.82,23.78],[7.45,23.42],[18.21,22.71],
      [-19.73,14.07],[-19.16,3.18],[-19.32,-11.09],[-19.51,-21.87],
      [19.19,14.2],[19.49,4.69],[19.39,-9.58],[18.61,-23.21],
      [-11.07,-23.82],[11.76,-23.24],[.92,-21.03],
      [-10.55,3.732],[4.97,11.74],[-11.19,-4.31],[10.76,-5.46],
      [-8.74,-15.31],[8.78,-18.59],
      [-.93,12.1],[-4.32,7.33],[1.5,3.92]
    ],
    pickups:[
      {x:-13.32,z:11.67,type:'ammo'},
      {x:-7.65,z:10,type:'scatter'},
      {x:5.76,z:-16.84,type:'carbine'},
      {x:5.56,z:6.6,type:'health'},
      {x:-16.12,z:-8.7,type:'health'},
      {x:16.47,z:15.1,type:'health'},
      {x:-11.18,z:-17.94,type:'ammo'},
      {x:6.26,z:21.14,type:'ammo'},
      {x:16.32,z:-4.58,type:'ammo'}
    ],
    update(dt,time){clock.value=time;kit.updateLamps(camera,time)},
    dispose(){releaseRoad();field.volume.dispose()}
  }
}
