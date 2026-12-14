export function trefoil(g,x,y,r,ink='#1b1911'){
  g.save()
  g.translate(x,y)
  g.fillStyle=ink
  g.beginPath()
  g.arc(0,0,.167*r,0,2*Math.PI)
  g.fill()
  for(let i=0;i<3;i++){
    g.beginPath()
    g.arc(0,0,r,-Math.PI/3,0)
    g.arc(0,0,r*.25,0,-Math.PI/3,true)
    g.closePath()
    g.fill()
    g.rotate(Math.PI*2/3)
  }
  g.restore()
}
