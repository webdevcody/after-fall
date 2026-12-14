// The native MP3s are renders of these same short mono signals. Keep the
// cue's pitch independent of heart rate, as the two heart sounds have their
// own timbre and timing and the interval between beats changes separately.
export const sampleRate = 32000

export function physicalCues() {
  const { exp, sin, PI } = Math
  let seed = 7301
  const noise = () => ((seed = 16807 * seed % 2147483647) / 1073741824) - 1
  function render(length, sample) {
    const data = new Float32Array(Math.round(length * sampleRate))
    let peak = 0
    for (let i=0; i<data.length; i++) {
      const t = i/sampleRate
      const edge = Math.min(1, t*350, (length-t)*145)
      data[i] = sample(t) * edge
      peak = Math.max(peak, Math.abs(data[i]))
    }
    return data.map(x => .83*x/peak)
  }

  let rumble = 0
  function sound(t, base) {
    if (t < 0) return 0
    const phase = 2*PI*base*(t + .012*(1-exp(-t/.023)))
    const vibration = sin(phase) + .41*sin(1.93*phase) + .15*sin(3.4*phase)
    const air = rumble * 2.9 * exp(-t*25)
    return (vibration + air) * (1-exp(-t*240)) * exp(-t*32)
  }
  const heartbeat = render(.323,t => {
    rumble += .061*(noise()-rumble)
    return sound(t,64) + .73*sound(t-.154,89)
  })

  // Two moving bands of air cross the close microphone, followed by a
  // higher rasp from the sleeve. Contact is a separate, interruptible cue.
  let upper = 0, lower = 0, scratch = 0
  const swipe = render(.259, t => {
    const n = noise()
    const sweep = exp(-11*t)
    upper += (.092+.36*sweep)*(n-upper)
    lower += (.013+.047*sweep)*(n-lower)
    scratch += .48*(n-scratch)
    const force = exp(-(((t-.090)/(t<.09 ? .045 : .065)) ** 2))
    const rasp = exp(-(((t-.119)/.019) ** 2))
    return (upper-lower)*force + (n-scratch)*.15*rasp
  })
  return {heartbeat, swipe}
}
