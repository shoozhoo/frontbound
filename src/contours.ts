// Ground and cliff surfaces use the same world-space height key.
// Filter by the screen-space gradient to keep contours thin at every zoom.
export const contours = `
uniform float topo;
vec3 reliefColour(vec3 colour,float h,float land){
  float grade=clamp((h-5.)/75.,0.,1.);
  vec3 low=vec3(.036,.174,.164),mid=vec3(.47,.409,.163),high=vec3(.66,.227,.067);
  vec3 hue=mix(mix(low,mid,smoothstep(0.,.53,grade)),high,smoothstep(.47,1.,grade));
  float dh=max(fwidth(h),.001);
  float interval=mix(20.,10.,topo);
  float gap=abs(mod(h+interval*.5,interval)-interval*.5)/dh;
  float indexLine=1.-smoothstep(0.,2.,abs(mod(h+15.,30.)-15.)/dh);
  float line=(1.-smoothstep(.12,1.3+indexLine*.7,gap))*smoothstep(.001,.012,dh);
  vec3 terrain=colour*mix(vec3(.96,1.,1.),vec3(1.19,1.06,.89),grade);
  terrain=mix(terrain,hue*(.49+dot(colour,vec3(.38,1.13,.28))),topo*.72);
  terrain=mix(terrain,vec3(.038,.028,.014),line*(.16+.61*topo));
  terrain+=vec3(.96,.82,.52)*topo*.52*indexLine;
  return mix(colour,terrain,land);
}
`;
