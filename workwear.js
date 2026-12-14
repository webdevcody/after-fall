import * as T from 'three'

// UVs wrap the crown of the cap, with the seam running down the back.
function fabric(knit,style) {
  const image=document.createElement('canvas')
  const w=image.width=768,h=image.height=256
  const g=image.getContext('2d')
  g.fillStyle=knit ? '#514f31' : style===1 ? '#573025' : '#333e40'
  g.fillRect(0,0,w,h)
  let seed=493
  const noise=()=>(seed=seed*16807%2147483647)/2147483647
  for(let i=0;i<w;i+=knit?5:128) {
    g.fillStyle='rgba(20,12,7,.38)'
    g.fillRect(i,0,knit?1.8:3,h)
    g.fillStyle='rgba(250,246,214,.11)'
    for(let y=1;y<h;y+=6) g.fillRect(i+2,y,knit?1:2,3)
  }
  if(!knit && style===1) {
    g.fillStyle='#d6c08d'
    g.fillRect(337,83,94,98)
    g.fillStyle='#752d1c'
    g.fillRect(341,88,86,88)
    g.fillStyle='#e3d2a1'
    g.textAlign='center'
    g.font='bold 24px Arial'
    g.fillText('HOLLOW',384,121,80)
    g.font='bold 42px Arial'
    g.fillText('GAS',384,162,77)
  } else if(knit) {
    g.fillStyle='#74523a'
    g.fillRect(432,188,38,47)
    g.strokeStyle='#392416'
    g.strokeRect(436,193,30,37)
  }
  for(let i=0;i<39000;i++) {
    g.fillStyle=noise()<.72?'rgba(10,6,5,.2)':'rgba(205,190,146,.23)'
    g.fillRect(w*noise(),h*noise(),1.4,1.1+noise()*4)
  }
  const map=new T.CanvasTexture(image)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

export function workwear(head,style,wardrobe) {
  if(!head || ![1,2,4].includes(style)) return
  const knit=style===2
  const hat=new T.Group()
  hat.position.set(-.007,knit ? .153 : .158,-.013)
  hat.rotation.set(knit ? -.055 : -.153,style===1 ? -.08 : .15,style===2 ? -.064 : .054)
  head.add(hat)
  const profile=knit ?
    [[.58,.004],[.84,-.003],[.96,-.004],[1,0],[1,.042],[.967,.047],[.935,.046],[.922,.081],[.87,.111],[.7,.137],[.42,.153],[.018,.166],[0,.166]] :
    [[.58,.005],[.86,.001],[.988,0],[1,.014],[.957,.069],[.818,.106],[.62,.13],[.38,.143],[0,.147]]
  const map=wardrobe.get(style)??fabric(knit,style)
  wardrobe.set(style,map)
  const cloth=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.0013,roughness:.93})
  const crown=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),64,-Math.PI)
  crown.scale(.121,1,.144)
  hat.add(new T.Mesh(crown,cloth))
  if(knit) return
  // Bent two-sided bill. Carry the curvature all the way into the crown.
  const peak=new T.PlaneGeometry(1,1,24,8)
  const pos=peak.attributes.position
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i)*2,t=pos.getY(i)+.5
    pos.setXYZ(i,x*(.113-.025*t*t),.008-.032*x*x-.013*t,.06+.153*t-.056*x*x*t)
  }
  peak.computeVertexNormals()
  const edge=new T.MeshStandardMaterial({color:style===1 ? 0x43271a : 0x2b3335,side:T.DoubleSide,roughness:.88})
  hat.add(new T.Mesh(peak,edge))
}
