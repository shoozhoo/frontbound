import * as T from "three";

// One seamless, mipmapped tile shared by all maps. R = stone chips and
// their shadows, G = aggregate, B = fine fractures, A = grass blades.
export function groundDetail() {
  const n = 512;
  const data = new Uint8Array(n * n * 4);
  let seed = 6179;
  const rand = () =>
    ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const at = (x: number, y: number) =>
    4 * ((Math.floor(x) & (n - 1)) + n * (Math.floor(y) & (n - 1)));
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 3] = 128;
    data[i + 1] = rand() * 256;
  }
  for (let k = 0; k < 4600; k++) {
    const x = rand() * n,
      y = rand() * n,
      r = 0.55 + 3.6 * rand() ** 4;
    const aspect = 0.45 + rand() * 0.55,
      angle = rand() * Math.PI;
    const c = Math.cos(angle),
      s = Math.sin(angle),
      shade = rand() * 113;
    for (let j = -5; j <= 5; j++)
      for (let i = -5; i <= 5; i++) {
        const u = (i * c - j * s) / r,
          v = (i * s + j * c) / (r * aspect);
        if (u * u + v * v > 1.1 + rand() * 0.45) continue;
        data[at(x + i + 1, y + j - 1)] = 22;
        data[at(x + i, y + j)] = Math.max(
          36,
          Math.min(255, 99 + shade + (55 * (j - i)) / r),
        );
      }
  }
  function split(x: number, y: number, a: number, len: number) {
    let drift = 0;
    for (let i = 0; i < len; i++) {
      drift = drift * 0.83 + (rand() - 0.5) * 0.49;
      x += Math.cos(a + drift) + rand() - 0.5;
      y += Math.sin(a + drift) + rand() - 0.5;
      const opacity = Math.min(1, (len - i) / 14) * (0.6 + 0.4 * rand());
      data[at(x, y) + 2] = 255 * opacity;
      data[at(x + 1, y) + 2] = 120 * opacity;
      if (len > 70 && rand() < 0.037)
        split(x, y, a + (rand() < 0.5 ? 1 : -1), 12 + rand() * 55);
    }
  }
  for (let k = 0; k < 11; k++)
    split(rand() * n, rand() * n, rand() * 6.28, 75 + rand() * 170);
  for (let k = 0; k < 2700; k++) {
    const x = rand() * n,
      y = rand() * n,
      wind = rand() - 0.5;
    for (let blade = 0; blade < 7; blade++) {
      const dx = wind * 5 + rand() * 11 - 5,
        dy = rand() * 8 + 1;
      for (let t = 0; t < 1; t += 0.1) {
        const u = x + dx * t,
          v = y - dy * t * (1 - 0.38 * t);
        data[at(u + 1, v - 1) + 3] = 54;
        data[at(u, v) + 3] = 66 + t * 173;
      }
    }
  }
  const tex = new T.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Coverage of a painted stripe within one screen pixel, including when
// the zoomed-out stripe is narrower than that pixel.
export const groundUniforms = `
uniform sampler2D routeDistances, microMap;
uniform vec2 pavedRows;
uniform float mapMetres;
uniform bool coarseTerrain;
float stripe(float offset, float radius, float pixel) {
  return clamp((radius+.5*pixel-abs(offset))/pixel,0.,min(1.,2.*radius/pixel));
}
`;

export const meadowDetail = `
 vec2 metres=vec2(vMapUv.x,1.-vMapUv.y)*mapMetres;
 vec2 pixelSize=fwidth(metres);
 float pixel=max(pixelSize.x,pixelSize.y);
 float nearView=1.-smoothstep(.055,.52,pixel);
 vec4 fine=vec4(.5), chips=vec4(.5);
 vec3 scree=rock, turf=meadow, blades=meadow;
 if (coarseTerrain) {
   nearView=0.;
 } else {
   vec2 rotated=mat2(.932,.362,-.362,.932)*metres;
   fine=texture2D(microMap,rotated/10.);
   chips=texture2D(microMap,metres/15.3);
   scree=texture2D(granite,rotated/8.8).rgb;
   turf=texture2D(fieldMap,metres/9.7+rock.rg*.055).rgb;
   blades=texture2D(fieldMap,rotated/4.85).rgb;
 }
 float grit=(fine.g-.5)*.55+(chips.g-.5)*.31;
 float stones=(fine.r-.5)*1.2+(chips.r-.5)*.68;
 float grain=(scree.g-.25)*.77+grit*.65;
 float grass=(fine.a-.5)*1.26+(chips.a-.5)*.93;
 // Mix independent rotations and sizes without losing the larger dry patches.
 meadow=mix(meadow,(turf*.64+blades*.36)*tint,nearView*.58);
 meadow*=1.+nearView*(grain*.5+stones*.31+grass*(.91-.79*winter));
 meadow*=1.+nearView*clamp((turf.g-blades.g)*1.05,-.31,.44);
`;

export const roadDetail = `
 vec2 routes=texture2D(routeDistances,vMapUv).rg*255.;
 float rutDist=(routes.r-64.)/32.;
 float walkDist=routes.g/64.;
 float off=min(abs(metres.y-pavedRows.x),abs(metres.y-pavedRows.y));
 float breakup=(rock.g-.25)*.76+(scree.g-.25)*.75+grit*.38;
 float edge=off+nearView*breakup*.35;
 float asphalt=1.-smoothstep(7.85,8.15,edge);
 float shoulder=1.-smoothstep(8.25,10.7,off+breakup);
 vec3 baseLand=mix(water,land,smoothstep(-.4,.5,d));
 vec4 paint=texture2D(map,vMapUv);
 paint.rgb*=.85+texture2D(granite,detail*60.).r*.55;
 float dirt=(1.-shoulder)*(1.-smoothstep(2.,4.1,rutDist));
 float groove=abs(rutDist+breakup*.24);
 float rut=1.-smoothstep(.09,.31,groove);
 float lip=1.-smoothstep(.02,.14,abs(groove-.32));
 float scatter=.53+smoothstep(.14,.44,scree.g+rock.g*.26)*.62;
 float soilDetail=grain*1.12+stones*(1.08-.72*rut)*scatter;
 float wear=(.23+rock.r*.57+marsh*.1+winter*.13)*rut;
 float centre=1.-smoothstep(-.9,-.2,rutDist);
 float weeds=smoothstep(.18,.42,turf.g+breakup*.31)*centre*(1.-winter);
 paint.rgb*=1.+nearView*dirt*clamp(soilDetail+.12*lip-wear,-.83,1.32);
 paint.rgb=mix(paint.rgb,meadow,dirt*weeds*.65*nearView);
 float wornTrack=1.-smoothstep(.06,.36+pixel*.53,abs(rutDist));
 paint.rgb*=1.-dirt*(1.-nearView)*wornTrack*.29/max(1.,pixel*2.);
 // Loose soil at the verge breaks into small islands of grass.
 float margin=paint.a*(1.-paint.a);
 float roadside=smoothstep(8.,9.,off)*(1.-smoothstep(10.5,11.5,off));
 paint.a=clamp(paint.a+nearView*roadside*margin*(3.7*breakup+1.1*grass),0.,1.);
 paint.a=clamp(paint.a+nearView*dirt*margin*(3.85*breakup+1.91*(.23-turf.g)+grass),0.,1.);
 vec3 groundColour=mix(baseLand,paint.rgb,paint.a);

 // A single worn strip under the canopy. Flattened leaf litter extends
 // past the scuffed core, with dark damp soil or compressed snow in it.
 float pathEdge=walkDist+breakup*.68+(turf.g-mix(.23,.54,winter))*.41+grass*.27;
 float feather=max(.21,.5*pixel);
 float worn=(1.-smoothstep(.58-feather,.58+feather,pathEdge))*min(1.,1.16/pixel);
 float litter=1.-smoothstep(.51,1.62,pathEdge);
 float glade=1.-smoothstep(1.1,3.71,pathEdge);
 float sunlight=smoothstep(.12,.43,rock.r*.76+scree.r*.57+grit*.16);
 float shade=1.-(.64-.45*sunlight)*paint.a;
 vec3 soil=mix(vec3(.445,.299,.16),vec3(.29,.182,.109),marsh);
 soil=mix(soil,vec3(.219,.215,.192),winter);
 vec3 tread=soil*shade*(.77+rock.r*.74);
 tread*=1.+nearView*clamp(grain*1.18+stones*scatter*.93+grass*.26,-.78,1.);
 float scuff=1.-smoothstep(.15,.51,walkDist+breakup*.28);
 tread*=.78+.28*scuff;
 vec3 floorCover=mix(meadow,tread,clamp(.53-grass*.78+stones*.47,0.,1.));
 groundColour=mix(groundColour,meadow*shade,glade*(.36+sunlight*.46));
 groundColour=mix(groundColour,floorCover*.62,litter*.88);
 float snowRim=1.-smoothstep(.015,.24,abs(pathEdge-.72));
 groundColour=mix(groundColour,meadow*.93,snowRim*winter*nearView*.75);
 groundColour=mix(groundColour,tread,worn*.94);

 // Smooth longitudinal polishing, irregular aggregate and repaired cracks.
 float lane=abs(mod(off,3.6)-1.8);
 vec2 along=coarseTerrain ? vec2(.5) : texture2D(microMap,metres*vec2(.002,.042)).rg;
 float tyres=1.-smoothstep(.08,.52,abs(lane-.88+breakup*.17));
 float cracks=chips.b*smoothstep(.13,.36,rock.r)+fine.b*.39;
 float bitumen=grain*1.12+stones*.45-tyres*.16+(along.g-.5)*.19;
 float chipped=clamp(1.-cracks*.8+grit*.65+(scree.g-.28)*.75,.08,1.);
 float border=1.-smoothstep(.02,.15,abs(edge-7.92));
 groundColour*=1.+nearView*(shoulder-asphalt)*(grain+stones*.94);
 groundColour*=1.+nearView*asphalt*clamp(bitumen-cracks*.94-border*.39,-.85,1.);
 float dash=stripe(mod(metres.x+3.,10.)-5.,2.,pixelSize.x);
 float white=max(stripe(off-7.2,.10,pixelSize.y),dash*stripe(off-3.6,.10,pixelSize.y));
 float yellow=stripe(off,.12,pixelSize.y);
 float intact=mix(.87,chipped,nearView)*(1.-winter*.31);
 groundColour=mix(groundColour,vec3(.81,.79,.66),white*intact*.69);
 groundColour=mix(groundColour,vec3(.89,.58,.13),yellow*intact*.84);
 diffuseColor.rgb=groundColour;
`;
