import * as T from 'three'

// Accumulate light inside each floodlight's finite cone. The darker outer
// penumbra hides the shell from below as the player runs beneath a pole.
export function practicals({scene,lamps},clock){
  const positions=[],centers=[],cones=[],indices=[]
  for(const {sprite,beam,power} of lamps){
    if(!beam)continue
    const {x,y,z}=sprite.position
    const reach=y-.019
    const radius=Math.tan(beam)*reach*.747
    const base=positions.length/3
    for(let i=0;i<20;i++){
      const a=i*Math.PI*.1
      const dx=Math.cos(a),dz=Math.sin(a)
      positions.push(x+dx*.082,y,z+dz*.082,x+dx*radius,y-reach,z+dz*radius)
      for(let j=0;j<2;j++){
        centers.push(x,y,z)
        cones.push(reach,radius,Math.sqrt(power/100))
      }
      const p=base+2*i,q=base+(2*i+2)%40
      indices.push(p,q,p+1,q,q+1,p+1)
      if(i>0&&i<19)indices.push(base+1,p+1,q+1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('source',new T.Float32BufferAttribute(centers,3))
  g.setAttribute('cone',new T.Float32BufferAttribute(cones,3))
  g.setIndex(indices)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.BackSide,blending:T.AdditiveBlending,
    uniforms:{clock:{value:clock.value}},
    vertexShader:`
      attribute vec3 source,cone;
      varying vec3 center,shape,hit;
      void main(){
        hit=position;
        center=source;
        shape=cone;
        gl_Position=projectionMatrix*viewMatrix*vec4(hit,1.);
      }`,
    fragmentShader:`
      uniform float clock;
      varying vec3 center,shape,hit;
      void main(){
        vec3 ray=hit-cameraPosition;
        float travel=length(ray);
        vec3 dir=ray/travel;
        float stride=min(2.1*shape.y,travel)*.125;
        float light=0.;
        for(int k=0;k<8;k++){
          vec3 p=hit-center-dir*(float(k)+.5)*stride;
          float h=clamp(-p.y/shape.x,0.,1.);
          float r=length(p.xz)/(.112+shape.y*h);
          float haze=1.-smoothstep(.05,1.,r);
          float dust=.89+.11*sin(p.y*4.+p.z*3.+.38*clock);
          light+=haze*dust*smoothstep(.0,.04,h)*(1.-.82*h)/(.79+19.*h*h);
        }
        float fade=1.-smoothstep(17.,42.,travel);
        gl_FragColor=vec4(vec3(.58,.71,1.)*light*.172*stride*shape.z*fade,1.);
      }`
  })
  material.uniforms.clock=clock
  const shafts=new T.Mesh(g,material)
  shafts.name='Floodlight haze'
  scene.add(shafts)
}
