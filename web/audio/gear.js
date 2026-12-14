// Original mono Foley and impact textures. Each swing includes the
// movement before contact. Impact is separate so a miss never makes a hit.
// Return individual renderers so the browser can yield between clips.
export function gearCues(rate) {
  const {sin, exp, PI, min, max, abs} = Math
  const cues = {}
  function sound(name, seconds, seed, compose) {
    cues[name] = () => render(seconds, seed, compose)
  }
  function render(seconds, seed, compose) {
    const pcm = new Float32Array(Math.round(seconds*rate))
    const noise = () => ((seed = 16807*seed % 2147483647) / 1073741824) - 1
    function layer(at, duration, attack, gain, sample) {
      const first = Math.round(at*rate), length = Math.round(duration*rate)
      const count = min(length,pcm.length-first)
      for (let i=0;i<count;i++) {
        const t = i/rate, u = i/length
        const envelope = min(1,t/attack) * exp(-5*max(0,t-attack)/duration)
        pcm[first+i] += sample(t,u)*envelope*gain
      }
    }
    // Small inharmonic partials ring after the wider transient.
    function ring(at,duration,low,high,gain,attack=.0015) {
      let phase = 0
      layer(at,duration,attack,gain,(_,u)=>{
        phase += 2*PI/rate*(high+(low-high)*exp(-u*9))
        return sin(phase)
      })
    }
    // Sweep a band of noise downward as the object passes the recorder.
    function air(at,duration,low,high,gain,attack=.0015,fall=.3) {
      let a=0,b=0
      layer(at,duration,attack,gain,(t,u)=>{
        const f=1-fall*u,n=noise()
        a+=(n-a)*min(.99,high*f*6/rate)
        b+=(n-b)*min(.99,low*f*6/rate)
        return a-b
      })
    }
    function tick(at,gain,tune=1) {
      air(at,.051,710,5000,gain,.0006)
      ring(at,.075,1270*tune,947*tune,gain*.27)
      ring(at+.004,.086,242*tune,151*tune,gain*.39)
    }
    // Uneven throat pulses with a noisy edge. Both calls share the same
    // rasp so the quiet sound at the roof lip foretells the louder dive.
    function rasp(at,duration,low,high,gain,attack) {
      let phase=0, jitter=0
      layer(at,duration,attack,gain,(t,u)=>{
        jitter=.79*jitter+.21*noise()
        const f=low+(high-low)*Math.sin(min(1,u*1.3)*PI/2)
        phase+=2*PI*f*(1+.23*jitter+.035*sin(58*t))/rate
        const throat=sin(phase)+.54*sin(2*phase)+.27*sin(5*phase)
        return (.48*throat+1.53*jitter)*(.69+.25*sin(.523*phase)+.15*sin(117*t))
      })
    }
    compose({ring,air,tick,noise,rasp})
    let peak=0
    for(let i=0;i<pcm.length;i++) {
      const edge=min(1,i/(rate*.0006),(pcm.length-1-i)/(rate*.012))
      pcm[i]=Math.tanh(1.25*pcm[i])*edge
      peak=max(peak,abs(pcm[i]))
    }
    return pcm.map(n=>.81*n/peak)
  }

  sound('sword',.59,107,({air,ring,tick})=>{
    tick(.017,.12,1.32)
    air(.033,.22,117,1300,.33,.058)
    air(.117,.273,84,934,1.18,.095,.88)
    air(.141,.194,670,4400,.62,.078,.97)
    ring(.15,.38,2135,1070,.082,.076)
    ring(.198,.38,1538,1551,.043,.022)
  })
  sound('sledge',.79,113,({air,ring,tick})=>{
    air(0,.31,64,998,.64,.074)
    tick(.067,.14,.73)
    tick(.112,.086,.45)
    air(.227,.42,49,477,1.67,.145,.86)
    air(.252,.29,138,1560,.49,.115,.91)
    ring(.268,.376,153,54,.142,.103)
    air(.444,.31,117,710,.37,.052)
  })
  sound('swordhit',.53,127,({air,ring,tick})=>{
    tick(0,.73,1.31)
    air(.006,.146,470,4800,.61,.012,.96)
    ring(.002,.144,268,77,.49)
    ring(.009,.415,1761,1719,.19)
    ring(.013,.42,2879,2874,.081)
    tick(.042,.31,.77)
    air(.083,.22,180,1790,.33,.022)
  })
  sound('sledgehit',.71,139,({air,ring,tick})=>{
    tick(0,.72,.57)
    air(.003,.35,56,1040,1.35,.005,.96)
    ring(.002,.39,164,51,.71,.004)
    ring(.009,.29,293,118,.31)
    ring(.021,.38,581,577,.09)
    tick(.031,.47,.83)
    tick(.077,.27,.72)
    air(.092,.55,103,573,.6,.025)
    tick(.189,.13,.63)
  })
  // Two arcade percussion voices. One has a short, hard-edged bark
  // and the other a slower low rumble with a wash of reflected sound.
  sound('ak',.383,149,({air,ring,tick})=>{
    air(0,.085,713,5160,1.43,.0006,.96)
    air(.001,.185,173,2510,1.61,.001,.94)
    air(.005,.278,54,642,1.23,.009,.76)
    ring(.001,.168,261,77,.46,.001)
    ring(.003,.119,472,159,.22)
    tick(.039,.37,.81)
    air(.074,.224,137,1358,.44,.025)
    air(.142,.212,77,457,.39,.015)
  })
  sound('deagle',.826,157,({air,ring,tick,noise})=>{
    air(.001,.113,337,5010,1.24,.001,.93)
    air(.004,.341,89,2190,1.32,.003,.9)
    air(.008,.548,47,839,1.48,.026,.83)
    ring(.002,.24,296,65,.61,.002)
    ring(.011,.331,138,47,.39,.013)
    tick(.018,.83,.59)
    tick(.052,.39,.79)
    air(.076,.629,64,1290,.63,.065,.97)
    air(.156,.656,69,653,.72,.081)
    for(let i=0;i<4;i++){
      const t=.12+.094*i+noise()*.031
      air(t,.156,107,1184,.38-i*.074,.023,.85)
    }
  })
  sound('gear',.66,163,({air,ring,tick})=>{
    tick(.001,.72,.76)
    air(.012,.35,213,1280,.38,.035)
    for(const [at,hz] of [[.025,294],[.095,440],[.165,587]]) {
      ring(at,.47,hz*.98,hz,.161,.006)
      ring(at+.004,.284,hz*2.08,hz*2.04,.063,.004)
      ring(at+.006,.214,hz*3.88,hz*3.87,.029,.003)
    }
  })
  sound('ammo',.43,167,({air,tick,ring})=>{
    air(.002,.23,125,1470,.54,.043)
    tick(.042,.94,1.28)
    tick(.069,.34,1.27)
    tick(.158,.98,.87)
    ring(.16,.22,1191,1175,.138)
    ring(.181,.24,1592,1568,.092)
    tick(.217,.19,.68)
  })
  sound('aid',.635,173,({air,tick,ring})=>{
    tick(.006,.58,.74)
    air(.041,.365,740,4370,.27,.063,.19)
    ring(.061,.41,265,330,.119,.023)
    ring(.168,.46,411,494,.116,.038)
    ring(.222,.36,698,658,.058,.007)
  })
  sound('swap',.406,179,({air,tick})=>{
    air(.002,.251,79,1601,.71,.057,.76)
    tick(.074,.27,.59)
    air(.113,.221,138,1056,.54,.054)
    tick(.221,.65,.82)
    tick(.253,.3,1.39)
    air(.246,.149,64,710,.31,.023)
  })
  // A sharp warning cuts through the wind before a runner breaks into a dash.
  sound('rush',.488,181,({air,tick,ring})=>{
    air(0,.24,170,2760,.63,.044)
    air(.032,.217,1700,5010,.29,.066)
    ring(.012,.22,528,1051,.14,.056)
    ring(.022,.28,729,1258,.08,.043)
    tick(.117,.52,.46)
    air(.145,.31,63,1984,.61,.035,.86)
    ring(.122,.32,1028,370,.119,.049)
  })
  // A deep, slightly detuned double call distinguishes a boss from the
  // regular wave cue. The heavy attack has separate windup and landing.
  sound('arrival',2.16,191,({air,ring})=>{
    for(const [at,base] of [[0,109],[.431,73]]) {
      air(at,1.43,73,990,.57,.147,.83)
      ring(at,1.64,base*1.26,base,.266,.074)
      ring(at+.038,1.54,base*2.18,base*1.99,.159,.093)
      ring(at+.087,1.35,base*3.59,base*3.05,.095,.13)
      ring(at+.14,1.85,base*.89,base*.61,.163,.159)
    }
  })
  sound('windup',.919,193,({air,ring,tick})=>{
    tick(.005,.39,.52)
    air(0,.42,71,1282,.75,.063)
    air(.096,.79,110,957,.93,.554,.26)
    ring(.055,.81,75,152,.136,.615)
    ring(.173,.725,113,235,.104,.534)
    ring(.199,.693,278,329,.064,.562)
    air(.291,.564,612,4783,.221,.401,.01)
    tick(.561,.28,.57)
  })
  sound('shock',1.27,197,({air,ring,tick,noise})=>{
    tick(.001,.81,.78)
    air(.001,.36,271,4885,.9,.003,.95)
    air(.02,.92,53,1097,1.77,.041,.88)
    ring(.003,.47,230,49,.52,.003)
    ring(.026,.72,174,62,.38,.017)
    ring(.096,.9,96,47,.31,.017)
    air(.145,1.05,75,551,.88,.062)
    for(let i=0;i<13;i++) {
      const t=.071+.057*i+noise()*.027
      tick(t,.401-.029*i,.74+.42*noise())
    }
  })
  // Uneven handholds on brick, with a longer drag during the mantle.
  sound('scrabble',2.31,211,({air,ring,tick,noise})=>{
    for(const [at,weight] of [[.105,.74],[.39,.56],[.81,.72],[1.06,.57],[1.46,.76],[1.722,1]]) {
      air(at,.19,171,1230,.91*weight,.024,.77)
      ring(at,.152,283,91,.26*weight,.004)
      air(at+.034,.29,1037,4150,.41*weight,.078,.84)
      for(let i=0;i<4;i++) tick(at+.03*i+.012*noise(),(.49-.087*i)*weight,.67+.24*noise())
    }
    air(1.796,.49,190,2357,.49,.14,.87)
    tick(2.068,.33,.81)
    tick(2.163,.16,1.09)
  })
  sound('perch',.62,223,({air,rasp,tick})=>{
    tick(.003,.38,.58)
    air(.021,.45,251,2550,.49,.074,.84)
    rasp(.069,.251,214,122,.31,.059)
    rasp(.236,.363,176,89,.23,.03)
    air(.28,.31,713,3327,.22,.035,.93)
  })
  // The warning sounds from the lip. The body rush starts on the launch
  // frame, 760 ms after the action starts, with no baked-in landing.
  sound('pounce',1.43,227,({air,ring,rasp,tick})=>{
    tick(.002,.42,.82)
    air(0,.401,166,2021,.67,.083,.76)
    rasp(.024,.441,187,313,.39,.095)
    rasp(.193,.593,249,517,.43,.249)
    air(.214,.539,735,4350,.55,.252,.29)
    air(.425,.302,1160,5031,.26,.07,.74)
    tick(.752,.77,.63)
    ring(.761,.257,184,65,.31,.01)
    air(.765,.576,82,1108,1.35,.19,.89)
    air(.798,.592,574,3974,.46,.168,.96)
  })
  sound('slam',.714,229,({air,ring,tick})=>{
    air(.001,.266,66,1650,1.37,.011,.93)
    ring(.004,.303,197,59,.54,.007)
    tick(.012,.61,.71)
    air(.052,.447,118,1083,1.09,.03,.83)
    ring(.074,.327,185,94,.26,.009)
    tick(.089,.53,.44)
    air(.122,.404,973,4135,.35,.047,.77)
    tick(.21,.22,.78)
    air(.155,.537,51,783,.39,.121,.57)
  })
  return cues
}
