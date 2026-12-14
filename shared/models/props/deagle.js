import {ExtrudeGeometry, Shape} from 'three'
import {skin, surface} from './art.js'

// Solid cosmetic shell, in the camera rig's local art coordinates. The
// separate moving insert and the three painted markers belong to the rig.
const nickel=0xaeb0aa, satin=0x979d9c, pewter=0x858b89, burnish=0xbebeb0
const slate=0x53585a, graphite=0x35393a, coal=0x222524, umber=0x857257
const crown=[[1,0],[.999,.32],[.992,.45],[.956,.552],[.697,.904],[.625,.98],[.505,1],[0,1]]
const sides=[-1,1]

// Die-cut raised decoration. The outline runs across the rear face or
// along a flank. Both sides share the same silhouette and outward winding.
function emboss(part,finish,color,outline,center,depth,bevel,side=0) {
  const path=new Shape()
  for (const [i,[a,b]] of outline.entries()) {
    const x=side?-a:a
    if (i) path.lineTo(x,b)
    else path.moveTo(x,b)
  }
  path.closePath()
  const g=new ExtrudeGeometry(path,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2})
  g.translate(0,0,-depth*.5)
  if (side) g.rotateY(Math.PI*.5).translate(side*center,0,0)
  else g.translate(0,0,center)
  skin(part,true,finish,color,g)
}

// Use a consistent direction for the long grain on the broad surfaces.
// Narrow bands of warmer and cooler nickel break up the large highlights.
function brush(part) {
  for (const finish of ['frame','steel']) {
    for (const g of part.buckets.get(finish)) {
      const {position,normal,color,uv}=g.attributes
      for (let j=0;j<position.count;j+=3) {
        const side=Math.abs(normal.getX(j)), up=Math.abs(normal.getY(j))
        const end=Math.abs(normal.getZ(j))>Math.max(side,up)
        for (let i=j;i<j+3;i++) {
          const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
          const u=end?x:z, v=end||side>up?y:x
          uv.setXY(i,u*.053+.08,v*.165+.036*u)
          const streak=.979+.043*Math.sin(6.8*v+.31*u)+.034*Math.cos(1.7*v-.19*u)
          const warmth=.019*Math.sin(.78*z+x*.75)
          color.setXYZ(i,color.getX(i)*(streak+warmth),color.getY(i)*streak,color.getZ(i)*(streak-warmth))
        }
      }
    }
  }
}

function silhouette(part,detail) {
  const sheet=(finish,color,outline,rows)=>surface(part,detail,finish,color,outline,rows)
  // The outboard points of the crown stay on the original optical plane.
  sheet('frame',nickel,crown,[
    [-23.69,6.89,1.9,1.1],[-23.52,6.89,2.14,1.46],[-23.14,6.89,2.4,1.67],
    [-18.9,6.89,2.48,1.71],[-13.06,6.89,2.49,1.74],[-12.9,6.89,2.38,1.66]
  ])
  sheet('frame',nickel,crown,[
    [-12.81,6.89,2.42,1.64],[-12.63,6.89,2.53,1.77],[-3.31,6.89,2.53,1.77],
    [2.56,6.89,2.53,1.77],[3.76,6.89,2.49,1.68],[4.08,6.89,2.31,1.55],[4.22,6.89,2.17,1.43]
  ])
  sheet('frame',detail?satin:pewter,'fold',[
    [-23.38,4.84,1.72,.73],[-22.78,4.59,1.95,.92],[-21.28,4.39,2.17,1.02],
    [-12.1,4.29,2.24,1.14],[-4.42,4.14,2.28,1.27],[1.4,4.03,2.19,1.3],
    [3.71,4.1,1.92,1.04],[4.34,4.43,1.44,.47]
  ])
  // Rounded, slightly asymmetric silhouette below the closed upper shell.
  surface(part,detail,detail?'rubber':'trim',graphite,'hardwood',[
    [-4.22,-.31,1.58,2.79],[-2.37,-.18,1.87,3.01],[-.48,.04,1.69,2.76],
    [2.37,.03,1.82,2.86],[5.68,.045,1.88,2.84],[6.43,.09,1.74,2.65]
  ],[1.443,0,0])
}

function miniature(part) {
  // Large tonal breaks survive the distant case lighting. Both bulk
  // profiles and the lowered heel are visible in this static silhouette.
  const accent=(color,p,s,rotation)=>part.box('trim',color,p,s,0,rotation)
  accent(slate,[0,5.26,-9.9],[4.79,.26,25.7])
  accent(slate,[0,7.02,-12.84],[4.12,3.11,.27])
  accent(coal,[0,-6.98,.91],[3.94,1.69,5.81],[-.125,0,0])
  accent(graphite,[0,8.97,2.48],[3.61,1.06,2.15])
  accent(pewter,[0,8.62,-16.12],[2.02,.34,12.87])
  accent(coal,[0,6.37,4.36],[1.24,2.08,1.06])
  accent(graphite,[0,8.93,-14.98],[.76,1.05,1.27])
  accent(coal,[0,.44,-4.81],[1.32,.55,4.84])
  accent(pewter,[0,1.82,-7.1],[1.39,.67,3.62],[1.29,0,0])
  for (const d of sides) {
    accent(graphite,[d*2.35,4.34,-1.18],[.23,.55,5.71])
    accent(graphite,[d*2.14,6.77,3.54],[.88,1.01,1.66],[.25,0,0])
    accent(pewter,[d*2.47,6.86,-7.61],[.3,1.52,8.07])
    for (let i=0;i<6;i++) accent(slate,[d*2.55,6.85,1.76-i*.72],[.16,2.23,.27],[-.23,0,0])
  }
}

function contours(part) {
  surface(part,true,'steel',slate,'fold',[
    [-13.27,6.88,2.30,1.49],[-12.89,6.88,2.4,1.66],[-12.49,6.88,2.35,1.54]
  ])
  surface(part,true,'frame',graphite,'graphite',[
    [-23.27,5.43,2.04,.09],[-22.28,5.38,2.34,.23],[-12.46,5.33,2.44,.21],
    [-1.62,5.31,2.48,.23],[3.07,5.35,2.4,.21],[4.1,5.48,1.99,.09]
  ])
  // Sloping cheek and undercut flow into the dark lower silhouette.
  const undercut=new Shape()
  undercut.moveTo(-.7,3.75)
  undercut.lineTo(10.04,3.51)
  undercut.quadraticCurveTo(8.04,2.69,7.46,1.32)
  undercut.quadraticCurveTo(6.94,.02,5.54,.02)
  undercut.lineTo(2.82,.02)
  undercut.quadraticCurveTo(2.12,-.03,1.85,-.86)
  undercut.lineTo(-.7,3.75)
  const shade=new Shape()
  shade.moveTo(2.7,2.8)
  shade.lineTo(2.8,.68)
  shade.lineTo(5.43,.68)
  shade.quadraticCurveTo(6.3,.69,6.63,1.22)
  shade.lineTo(7.29,2.8)
  shade.closePath()
  undercut.holes.push(shade)
  const under=new ExtrudeGeometry(undercut,{depth:1.42,bevelThickness:.19,bevelSize:.15,bevelSegments:3,curveSegments:6})
  under.translate(0,0,-.71).rotateY(Math.PI*.5)
  skin(part,true,'frame',satin,under)
  const cheek=[[-21.81,4.15],[-20.55,4.68],[-13.21,4.68],[-12.41,4.89],
    [1.47,4.82],[3.58,4.31],[2.27,3.56],[.37,3.17],[-3.77,3.01],[-5.28,3.44],
    [-11.75,3.76],[-13.17,3.95]]
  const ribbon=[[-12.72,6.63],[-11.84,7.54],[-4.09,7.54],[-3.68,7.31],[-3.68,6.28],
    [-4.23,6.04],[-11.7,6.04]]
  for (const d of sides) {
    emboss(part,'frame',satin,cheek,2.04,.34,.069,d)
    emboss(part,'steel',burnish,[[-20.32,4.76],[-13.24,4.76],[-13.09,4.85],[-20.16,4.85]],2.23,.18,.013,d)
    emboss(part,'frame',pewter,ribbon,2.49,.14,.04,d)
    emboss(part,'frame',nickel,[[-12.51,6.66],[-11.79,7.44],[-4.12,7.44],[-3.81,7.24],
      [-3.81,6.39],[-4.22,6.17],[-11.62,6.17]],2.57,.064,.028,d)
    // Stepped feather mark in shallow relief with one warmer worn edge.
    for (let i=0;i<3;i++) {
      const x=-10.72+i*.42, y=7.28-i*.36
      emboss(part,'frame',i===2?umber:slate,[[x,y],[x+2.7-i*.61,y],[x+3.18-i*.61,y-.25],[x+.34,y-.18]],
        2.62,.036,.015,d)
    }
    const sweep=[[-22.64,6.44],[-20.95,7.3],[-13.74,7.36],[-13.64,6.33],[-15.02,6.1],[-21.38,6.22]]
    emboss(part,'steel',satin,sweep,2.4,.13,.036,d)
    emboss(part,'frame',nickel,[[-22.04,6.52],[-20.84,7.19],[-13.88,7.23],[-13.86,6.48],
      [-15.1,6.29],[-21.19,6.35]],2.487,.077,.024,d)
    // Alternating flank shadows with a silver lip, cut on a diagonal.
    for (let i=0;i<9;i++) {
      const z=-2.84+i*.605
      emboss(part,'frame',i%3?0x696f71:0x727877,
        [[z,5.67],[z+.18,5.67],[z-.23,7.61],[z-.37,7.68]],2.47,.18,.022,d)
      emboss(part,'steel',burnish,[[z+.21,5.67],[z+.31,5.67],[z-.09,7.53],[z-.155,7.58]],2.5,.16,.018,d)
    }
    emboss(part,'steel',satin,[[-5.28,4.67],[-4.73,4.89],[-.57,4.88],[.31,4.38],[-.47,4.08],[-3.82,4.21]],
      2.26,.2,.06,d)
    emboss(part,'frame',slate,[[-4.94,4.66],[-4.3,4.79],[-1.09,4.74],[-.56,4.49],[-1.21,4.34],[-4.18,4.4]],
      2.395,.087,.034,d)
    for (let i=0;i<7;i++) part.box('steel',i===2?satin:pewter,[d*2.46,4.55,-1.32-.36*i],
      [.064,.32,.095],.024,[.22,0,0])
    // A tapered dark pebble panel catches light at the edge of the glove.
    const pad=[[-1.2,-5.81],[-1.72,-4.61],[-2.31,.83],[-1.52,2.75],[.2,3.14],[2.21,1.53],
      [2.65,-1.72],[3.14,-5.56],[2.99,-5.98]]
    emboss(part,'rubber',coal,pad,1.67,.28,.135,d)
    emboss(part,'rubber',0x383b38,[[-.97,-5.61],[-1.84,.75],[-1.11,2.13],[.17,2.54],
      [1.9,1.05],[2.73,-5.58]],1.87,.18,.085,d)
    for (let i=0;i<12;i++) {
      const y=-5.18+i*.46
      part.box('rubber',i%2?0x242726:0x292c2a,[d*2.032,y,.16-.14*y],
        [.048,.095,3.1],.017,[-.14,0,0])
    }
    part.disc('frame',slate,[d*2.083,-4.72,1.56],.37,.084,[0,0,Math.PI*.5],20)
    part.disc('steel',pewter,[d*2.14,-4.72,1.56],.21,.056,[0,0,Math.PI*.5],8)
  }
}

function rear(part) {
  // Layer the camera-facing reliefs with a rolled central crest and
  // asymmetric scuffs to avoid a featureless dark mass in low light.
  const outline=[[-2.17,6.04],[-1.92,7.48],[-1.43,8.04],[-.98,8.26],
    [.98,8.26],[1.43,8.04],[1.92,7.48],[2.17,6.04],[1.54,5.37],[-1.54,5.37]]
  emboss(part,'frame',satin,outline,4.13,.29,.067)
  const shadow=[[-.91,5.09],[-.91,7.47],[-.65,7.88],[-.37,8],[.37,8],[.65,7.88],
    [.91,7.47],[.91,5.09],[.56,4.69],[-.56,4.69]]
  emboss(part,'frame',graphite,shadow,4.27,.23,.07)
  emboss(part,'rubber',coal,[[-.77,5.22],[-.77,7.42],[-.45,7.79],[.45,7.79],[.77,7.42],
    [.77,5.22],[.44,4.86],[-.44,4.86]],4.42,.12,.047)
  surface(part,true,'steel',pewter,'pewter',[
    [3.37,4.98,2.04,.79],[4.01,5.08,2,.69],[4.35,5.02,1.79,.56],
    [4.66,4.97,1.58,.49],[5.07,4.95,1.18,.31],[5.17,4.94,.98,.21]
  ])
  surface(part,true,'frame',0x777c7a,'fold',[
    [4.12,5.97,.64,1.22],[4.55,6.08,.6,1.1],[4.83,6.12,.58,.97],
    [5.23,6.48,.51,.72],[5.52,6.79,.48,.52],[5.55,6.83,.46,.47]
  ])
  for (let i=0;i<5;i++) {
    const y=6.46+i*.19
    part.box('frame',i===4?satin:0x555a59,[0,y,5.57],[.82,.106,.11],.035)
  }
  for (const d of sides) {
    const tile=[[1.01,5.97],[1.01,7.21],[1.3,7.52],[1.76,7.35],[2.04,6.64],
      [1.88,6.01],[1.47,5.64],[1.23,5.66]].map(([x,y])=>[d*x,y])
    emboss(part,'steel',nickel,tile,4.28,.14,.053)
    const fan=[[1.57,7.37],[1.77,7.64],[2.15,7.69],[2.65,7.37],[2.785,6.28],
      [2.617,5.87],[2.46,5.85],[2.17,6.49]].map(([x,y])=>[d*x,y])
    emboss(part,'frame',slate,fan,3.58,1.47,.06)
    const lip=[[1.75,7.27],[1.94,7.41],[2.18,7.43],[2.55,7.19],[2.68,6.42],
      [2.48,6.22],[2.19,6.81]].map(([x,y])=>[d*x,y])
    emboss(part,'steel',pewter,lip,4.36,.11,.037)
    for (let i=0;i<4;i++) {
      part.box('frame',graphite,[d*(2.31+i*.067),7.21-i*.158,4.46],[.37,.07,.09],
        .018,[0,0,-d*.36])
    }
    const fold=[[1.1,7.06],[1.26,7.31],[1.39,7.31],[1.45,6.28],[1.19,5.89],[1.11,5.97]]
    emboss(part,'frame',d<0?satin:pewter,fold.map(([x,y])=>[d*x,y]),4.397,.064,.023)
  }
  for (let i=0;i<3;i++) {
    part.box('steel',i?burnish:umber,[-1.3,6.94-i*.125,4.452],[.24+.035*i,.042,.028],
      0,[0,0,.42])
  }
}

function crownDetail(part) {
  // The high points cradle the existing three paint marks without
  // covering the center of the image in the close camera pose.
  surface(part,true,'steel',satin,'graphite',[
    [-23.54,8.13,.76,.18],[-23.02,8.29,1.1,.37],[-19.38,8.34,1.17,.42],
    [-13.12,8.46,1.09,.31],[-12.94,8.45,.98,.23]
  ])
  surface(part,true,'frame',graphite,'fold',[
    [-15.96,8.76,.32,.14],[-15.43,8.93,.45,.46],[-14.45,8.94,.45,.52],[-14.33,8.94,.41,.5]
  ])
  surface(part,true,'steel',graphite,'casting',[
    [-11.9,8.45,.82,.14],[-11.53,8.53,1.21,.22],[-6.77,8.56,1.22,.21],
    [-5.42,8.54,1.12,.21],[-5.09,8.53,.78,.17]
  ])
  surface(part,true,'steel',satin,'hardwood',[
    [-11.56,8.66,.68,.056],[-11.28,8.68,.96,.125],[-7.07,8.68,.96,.121],
    [-6.61,8.68,.76,.074]
  ])
  surface(part,true,'frame',slate,'fold',[
    [.71,8.41,1.32,.28],[1.25,8.51,1.77,.32],[2.94,8.48,1.83,.35],[3.4,8.41,1.67,.36]
  ])
  for (const d of sides) {
    surface(part,true,'steel',graphite,'graphite',[
      [1.12,8.61,.44,.25,d*1.24],[2.18,8.78,.65,.52,d*1.32],
      [3.23,8.83,.66,.59,d*1.36],[3.49,8.85,.615,.54,d*1.36],
      [3.53,8.87,.58,.5,d*1.36]
    ])
    part.disc('frame',coal,[d*1.36,8.98,3.535],.223,.045,undefined,20)
    for (let i=0;i<3;i++)part.box('frame',slate,[d*1.23,8.61+i*.108,3.535],
      [.68,.042,.055],.012)
    // Fragments of edge polish and a few short scuffs, strongest near corners.
    for (let i=0;i<6;i++) {
      const z=-4.19-i*1.31
      part.box('steel',i%2?burnish:satin,[d*1.73,8.52,z],[.06,.043,.44+.28*Math.sin(3.68*z)],
        0,[0,.032*d,-d*.48])
    }
  }
}

export function draw(part,detail) {
  silhouette(part,detail)
  if (!detail) {
    miniature(part)
    return
  }
  contours(part)
  rear(part)
  crownDetail(part)
  brush(part)
}
