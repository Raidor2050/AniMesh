// Deterministic per-index GLSL builder for the MilkDrop preset set.
//
// MilkDrop's look comes from frame feedback: each frame warps and fades the
// previous one (uPrev) and draws the live waveform/spectrum (uAudio) on top.
// Every preset combines one feedback motion, one wave shape and one palette,
// plus a per-index seed, so all fragments are textually unique.
export const MILKDROP_HEADER = `#version 300 es
precision highp float;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uVolume;
uniform float uBeat;
uniform float uBeatPhase;
uniform float uBPM;
uniform float uSub;
uniform float uLowMid;
uniform float uHighMid;
uniform float uSpectralCentroid;
uniform float speed;
uniform float intensity;
uniform float distortion;
uniform float scale;
uniform float brightness;
uniform float hueShift;
uniform float saturation;
uniform float mdZoom;
uniform float mdRot;
uniform float mdDecay;
uniform float mdWarp;
uniform float mdGamma;
uniform float mdWaveMode;
uniform float mdWaveAlpha;
uniform float mdWaveScale;
uniform float mdWaveFreq;
uniform float mdObSize;
uniform float mdObAlpha;
uniform float mdIbSize;
uniform float mdIbAlpha;
uniform sampler2D uPrev;
uniform sampler2D uAudio;
out vec4 fragColor;

float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float spec(float x){return texture(uAudio,vec2(clamp(x,0.0,1.0),0.25)).r;}
// Without an audio texture (thumbnails) fall back to a gentle synthetic wave.
float wave(float x){float w=texture(uAudio,vec2(fract(x),0.75)).r;return w==0.0?0.3*sin(x*25.0+uTime*3.0):w*2.0-1.0;}
float glow(float d,float w){float g=w/(abs(d)+w);return g*g;}
`

const MOTION_SWIRL = `  { float a=(0.018+0.05*mdRot*0.15)*(1.0-r)+0.012*bass;
    p=mat2(cos(a),-sin(a),sin(a),cos(a))*p*(zoomStep-0.008); }`

const MOTION_TUNNEL = `  { float a=0.006*sin(t*0.4+seed*9.0);
    p=mat2(cos(a),-sin(a),sin(a),cos(a))*p*(2.0-zoomStep+0.012); }`

const MOTION_KALEIDO = `  { float seg=6.28318/(5.0+floor(fract(seed*13.0)*4.0));
    float a=atan(p.y,p.x)+0.015+0.02*uMid; a=mod(a,seg); a=min(a,seg-a)+t*0.05;
    p=vec2(cos(a),sin(a))*length(p)*(zoomStep-0.012); }`

const MOTION_MIRROR = `  { p.x=abs(p.x); p=p*(zoomStep-0.006)+vec2(0.006*sin(p.y*5.0+t),0.005*cos(t*0.7))*(1.0+2.0*bass); }`

const MOTION_BREATH = `  { p*=zoomStep-0.006+0.02*sin(t*1.1+r*7.0+seed*20.0); }`

const MOTIONS = [MOTION_SWIRL, MOTION_TUNNEL, MOTION_KALEIDO, MOTION_MIRROR, MOTION_BREATH]

const WAVE_RING = `  { float x=abs(ang)/3.14159;
    float rad=0.2+0.1*bass+0.02*uBeat+wave(x*0.5)*0.09;
    ink=glow(r-rad,thick)+0.6*glow(r-rad*0.45,thick*0.7)*uMid; }`

const WAVE_SPOKES = `  { float n=48.0; float cell=floor((ang/6.28318+0.5)*n);
    float m=abs(cell/n*2.0-1.0);
    float len=0.12+spec(0.01+m*0.5)*0.3;
    float side=smoothstep(0.45,0.2,abs(fract((ang/6.28318+0.5)*n)-0.5));
    ink=side*glow(r-len,thick*1.4)+glow(r-0.1-0.05*bass,thick); }`

const WAVE_SCOPE = `  { float x=uv.x*uResolution.y/uResolution.x+0.5;
    float y=wave(x*0.5)*(0.14+0.16*bass);
    ink=glow(uv.y-y,thick)+0.7*glow(uv.y+y*0.6-0.22,thick*0.6)*uTreble+0.7*glow(uv.y+y*0.6+0.22,thick*0.6)*uTreble; }`

const WAVE_SPIRAL = `  { float arm=fract(r*5.0-ang/6.28318*2.0-t*0.25)-0.5;
    ink=glow(arm,thick*5.0)*smoothstep(0.5,0.08,r)*(0.25+1.2*spec(r*0.9)); }`

const WAVE_BLOSSOM = `  { float k=3.0+floor(abs(mdWaveFreq)*2.0+fract(seed*7.0)*3.0);
    float rad=(0.16+0.18*spec(0.04+0.2*abs(sin(ang))))*(0.45+0.55*abs(cos(ang*k*0.5+t*0.4)))+0.05*bass;
    ink=glow(r-rad,thick)+0.5*glow(r-rad*0.55,thick*0.6); }`

const WAVE_TWIN = `  { float w=wave((uv.y+0.5)*0.5)*(0.1+0.1*bass);
    float x=0.32+0.04*sin(t*0.6);
    ink=glow(abs(uv.x)-x-w,thick)+glow(r-0.07-0.09*bass,thick*1.5)*(0.3+uBeat); }`

const WAVES = [WAVE_RING, WAVE_SPOKES, WAVE_SCOPE, WAVE_SPIRAL, WAVE_BLOSSOM, WAVE_TWIN]

const PALETTES = [
  'vec3(0.0,0.33,0.67)', // spectrum
  'vec3(0.0,0.12,0.22)', // ember
  'vec3(0.55,0.4,0.25)', // lagoon
  'vec3(0.8,0.95,0.35)', // ultraviolet
  'vec3(0.3,0.05,0.55)', // acid
]

const seedOf = (i: number) => '0.' + String((i % 1000) + 1).padStart(4, '0')

export function buildMilkdropVariantFrag(i: number): string {
  const n = Math.abs(Math.trunc(i))
  const motion = MOTIONS[n % MOTIONS.length]
  const shape = WAVES[Math.floor(n / MOTIONS.length) % WAVES.length]
  const palette = PALETTES[(n + Math.floor(n / (MOTIONS.length * WAVES.length))) % PALETTES.length]
  const seed = seedOf(n)
  return `${MILKDROP_HEADER}
void main(){
  float seed=${seed};
  vec2 uv=(gl_FragCoord.xy-0.5*uResolution)/min(uResolution.x,uResolution.y);
  float t=uTime*speed+seed*40.0;
  float bass=clamp(uBass*intensity,0.0,1.5);
  float r=length(uv);
  float ang=atan(uv.y,uv.x);

  // 1. warp and fade the previous frame
  float zoomStep=1.0-clamp((mdZoom-1.0)*0.3,-0.02,0.04)-0.02*uBeat-0.008*bass;
  vec2 p=uv*clamp(2.0-scale,0.97,1.03);
${motion}
  float warp=0.003+min(mdWarp,1.5)*0.006+distortion*0.004;
  p+=(vec2(noise(p*4.0+t*0.3),noise(p*4.0-t*0.25+17.0))-0.5)*warp*(1.0+2.0*bass);
  vec2 res=uResolution/min(uResolution.x,uResolution.y);
  vec2 suv=p/res+0.5;
  vec2 px=1.0/uResolution;
  vec3 prev=texture(uPrev,suv).rgb*0.6+0.1*(texture(uPrev,suv+vec2(px.x,0.0)).rgb+texture(uPrev,suv-vec2(px.x,0.0)).rgb+texture(uPrev,suv+vec2(0.0,px.y)).rgb+texture(uPrev,suv-vec2(0.0,px.y)).rgb);
  prev=mix(prev,prev.gbr,0.012+0.03*uTreble);
  prev=max(prev*clamp(0.80+(mdDecay-0.5)*0.26,0.80,0.925)-0.005,0.0);

  // 2. draw this frame's wave
  float thick=(0.003+0.004*bass+0.002*uBeat)*(0.8+0.2*mdWaveScale);
  float ink=0.0;
${shape}
  vec3 tint=0.5+0.5*cos(6.28318*(t*0.05+r*0.7+seed*5.0+uSpectralCentroid*0.8+${palette})+hueShift);
  vec3 add=tint*ink*(0.55+0.45*clamp(mdWaveAlpha,0.0,1.0))*(0.5+0.5*uVolume+0.5*uBeat)*brightness;
  add+=tint.zxy*smoothstep(0.11,0.0,r)*uBeat*uBass*0.5;
  add+=vec3(hash(floor(uv*90.0)+floor(t*12.0))>0.9965?uTreble*uTreble:0.0);
  if(mdObAlpha>0.01){ float edge=max(abs(uv.x)/res.x,abs(uv.y)/res.y); add+=tint.yzx*smoothstep(0.5-mdObSize*0.2,0.5,edge)*mdObAlpha*uBeat; }

  vec3 col=prev+add*(1.0-clamp(prev,0.0,1.0)*0.7);
  col=mix(vec3(dot(col,vec3(0.299,0.587,0.114))),col,saturation);
  fragColor=vec4(clamp(col,0.0,1.6),1.0);
}
`
}
