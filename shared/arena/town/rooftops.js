// Surveyed from the rendered walls. Measure from the outer lip, with the
// normal facing the street. A corridor contains only the protruding trim,
// branches or vehicle overhangs missed by the ordinary ground colliders.
// Each box uses [minX,minY,minZ,maxX,maxY,maxZ] in world metres.
export function rooftopSites(height){
  function ledge(x,y,z,nx,nz,corridor,{stand=.37,rise=0}={}){
    const round=n=>Math.round(n*10000)/10000
    const bx=round(x+nx*stand),bz=round(z+nz*stand)
    return {
      base:[bx,round(height(bx,bz)+rise),bz],
      edge:[round(x-nx*.25),y,round(z-nz*.25)],
      lip:[x,y,z],
      normal:[nx,nz],
      corridor
    }
  }
  return [
    // Clear the molding, sign lamps, parked car and hydrant at the diner.
    ledge(-6.264,4.5265,.964,1,0,[
      [-6.61,4.084,1.99,-5.41,4.275,2.54],
      [-6.61,4.084,-2.18,-5.41,4.275,-1.63],
      [-4.05,.2,-5.81,-1.59,1.49,-2.37],
      [-4.75,.13,-1.91,-4.23,.96,-1.56]
    ],{stand:.46}),
    // A fallen brick course forms a step on the east sidewalk.
    ledge(7.065,3.8712,18.43,-1,0,[
      [5.44,3.01,19.05,6.08,4.32,19.56]
    ],{rise:.209}),
    // Mill ruins, with a leaning tree and the north end of the same car.
    ledge(-6.227,3.8994,-7.227,1,0,[
      [-5.95,1.95,-6.16,-4.9,6.1,-5.33],
      [-3.69,.2,-7.55,-.84,1.49,-5.1]
    ]),
    // Crossroads, beneath the timber power pole's retaining collar.
    ledge(6.32,3.1755,-2.308,-1,0,[
      [4.23,4.27,.72,4.6,4.37,1.1]
    ]),
    // Broken tree and the abandoned vehicle south of the market.
    ledge(-14.218,3.91,15.24,0,1,[
      [-12.34,.19,18.46,-10,1.44,21.35],
      [-10.1,.19,19.01,-7.35,1.44,22.51],
      [-19.28,.15,18.35,-18.93,.55,18.87]
    ]),
    // Quarantine gate, streetlight, raised warning placard and hydrant.
    ledge(3.08,4.783,-24.74,0,1,[
      [4.24,0,-22.06,4.59,8.67,-21.701],
      [1.78,.95,-19.21,3.25,1.62,-18.92],
      [4.49,.13,-17.33,5.01,.96,-16.98]
    ])
  ]
}
