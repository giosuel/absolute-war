import * as THREE from 'three';
import { clock, trooperGeometry, trooperMaterial, type Team } from './soldiers';

/*
 * Soldiers from Quaternius' Toon Shooter kit (CC0), animated with a vertex-animation texture
 * (VAT). `tools/bake-soldiers.py` decimates each character and samples its clip offline; at run
 * time every vertex reads its position and normal for the current frame from one RGBA16UI texel
 * per vertex and frame, so a whole crowd stays one instanced draw call with no skinning.
 *
 * The file format is described in the tool. Colours carry a kind like the in-code trooper's
 * (0 fixed, 1 armour, 2 glow, 3 cloth), so each map still dresses the squad in its own uniform.
 * If the files can't be loaded, the in-code trooper stands in.
 */

/** Texels per row of an animation texture; WebGL2 guarantees 2048. */
const ROW = 1024;

export interface Clip {
  first: number;
  frames: number;
  seconds: number;
}

export interface VatModel {
  /** One geometry per level of detail, finest first; they share their attributes. */
  lods: THREE.BufferGeometry[];
  texture: THREE.DataTexture;
  vertices: number;
  clips: Clip[];
  min: THREE.Vector3;
  size: THREE.Vector3;
}

/** Reads a `.vat` file written by tools/bake-soldiers.py. */
export function parseVat(buf: ArrayBuffer): VatModel {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x31565741) throw new Error('not a VAT file'); // 'AWV1'
  const vertices = v.getUint32(4, true);
  const indexCount = v.getUint32(8, true);
  const clipCount = v.getUint32(12, true);
  const lodCount = v.getUint32(16, true);
  const f = (o: number) => v.getFloat32(o, true);
  const min = new THREE.Vector3(f(20), f(24), f(28));
  const size = new THREE.Vector3(f(32), f(36), f(40));
  let o = 44;
  const clips: Clip[] = [];
  let frames = 0;
  for (let i = 0; i < clipCount; i++, o += 12) {
    clips.push({ first: v.getUint32(o, true), frames: v.getUint32(o + 4, true), seconds: f(o + 8) });
    frames = Math.max(frames, clips[i].first + clips[i].frames);
  }
  const ranges: [number, number][] = [];
  for (let i = 0; i < lodCount; i++, o += 8) ranges.push([v.getUint32(o, true), v.getUint32(o + 4, true)]);
  const index = new Uint16Array(buf, o, indexCount);
  o += Math.ceil((indexCount * 2) / 4) * 4;
  const rgbk = new Uint8Array(buf, o, vertices * 4);
  o += vertices * 4;
  const texels = vertices * frames;
  if (o + texels * 8 !== buf.byteLength) throw new Error('truncated VAT file');

  // The animation texture: rows of ROW texels, vertex-major within each frame.
  const rows = Math.ceil(texels / ROW);
  const data = new Uint16Array(rows * ROW * 4);
  data.set(new Uint16Array(buf, o, texels * 4));
  const texture = new THREE.DataTexture(data, ROW, rows, THREE.RGBAIntegerFormat, THREE.UnsignedShortType);
  texture.internalFormat = 'RGBA16UI';
  texture.needsUpdate = true;

  // Static attributes: colour (linear), kind, and frame 0 as the rest pose for three.js' sake.
  const color = new Float32Array(vertices * 3);
  const kind = new Float32Array(vertices);
  const position = new Float32Array(vertices * 3);
  const c = new THREE.Color();
  for (let i = 0; i < vertices; i++) {
    c.setRGB(rgbk[i * 4] / 255, rgbk[i * 4 + 1] / 255, rgbk[i * 4 + 2] / 255, THREE.SRGBColorSpace);
    color.set([c.r, c.g, c.b], i * 3);
    kind[i] = rgbk[i * 4 + 3];
    for (let a = 0; a < 3; a++) position[i * 3 + a] = min.getComponent(a) + (data[i * 4 + a] / 65535) * size.getComponent(a);
  }
  const attributes = {
    index: new THREE.BufferAttribute(index, 1),
    position: new THREE.BufferAttribute(position, 3),
    normal: new THREE.BufferAttribute(new Float32Array(vertices * 3), 3),
    color: new THREE.BufferAttribute(color, 3),
    aKind: new THREE.BufferAttribute(kind, 1),
  };
  const box = new THREE.Box3(min.clone(), min.clone().add(size));
  const lods = ranges.map(([start, count]) => {
    // Levels differ only in their range of the shared index buffer.
    const g = new THREE.BufferGeometry();
    g.setIndex(attributes.index);
    for (const name of ['position', 'normal', 'color', 'aKind'] as const) g.setAttribute(name, attributes[name]);
    g.setDrawRange(start, count);
    g.boundingBox = box;
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return g;
  });
  if (!lods.length) throw new Error('VAT file without geometry');
  return { lods, texture, vertices, clips, min, size };
}

/** A team-coloured material that plays `clip` of the model, each instance at its own phase. */
export function vatMaterial(model: VatModel, team: Team, clip = 0): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
  const k = model.clips[clip];
  const uniforms = {
    uTime: clock,
    uVat: { value: model.texture },
    uClip: { value: new THREE.Vector4(k.first, k.frames, k.seconds, model.vertices) },
    uMin: { value: model.min },
    uSize: { value: model.size },
    uArmour: { value: new THREE.Color(team.armour) },
    uGlow: { value: new THREE.Color(team.glow) },
    uCloth: { value: new THREE.Color(team.cloth ?? '#3a414e') },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aKind;
        uniform highp usampler2D uVat;
        uniform float uTime;
        uniform vec4 uClip;
        uniform vec3 uMin;
        uniform vec3 uSize;
        uniform vec3 uArmour;
        uniform vec3 uGlow;
        uniform vec3 uCloth;
        varying float vGlow;
        uvec4 vatTexel(int frame) {
          int i = frame * int(uClip.w) + gl_VertexID;
          return texelFetch(uVat, ivec2(i & ${ROW - 1}, i >> ${Math.log2(ROW)}), 0);
        }
        vec3 vatNormal(uint w) {
          vec2 e = vec2(float(w & 255u), float(w >> 8u)) / 255.0 * 2.0 - 1.0;
          vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
          if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * sign(n.xy);
          return normalize(n);
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `// A per-soldier phase from the instance id, so the crowd doesn't run in lockstep.
        float vatPhase = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
        float vatF = fract(uTime / uClip.z + vatPhase) * uClip.y;
        float vatF0 = floor(vatF);
        uvec4 vatA = vatTexel(int(uClip.x + vatF0));
        uvec4 vatB = vatTexel(int(uClip.x + mod(vatF0 + 1.0, uClip.y)));
        float vatW = vatF - vatF0;
        vec3 vatPos = uMin + mix(vec3(vatA.xyz), vec3(vatB.xyz), vatW) / 65535.0 * uSize;
        vec3 objectNormal = normalize(mix(vatNormal(vatA.w), vatNormal(vatB.w), vatW));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = vatPos;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = aKind > 2.5 ? uCloth : (aKind > 1.5 ? uGlow : (aKind > 0.5 ? uArmour : vColor.rgb));
        vGlow = aKind > 1.5 && aKind < 2.5 ? 1.0 : 0.0;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vGlow * 1.6;`,
      );
  };
  // The shader is the same for every model, clip and team: all of them are uniforms.
  mat.customProgramCacheKey = () => 'vat';
  return mat;
}

/** How one side's soldiers are drawn: shared geometries and a material per uniform. */
export interface Look {
  geometry: THREE.BufferGeometry;
  /** A coarser geometry for big crowds, drawn with the same material. */
  far: THREE.BufferGeometry;
  material(team: Team): THREE.Material;
}

const trooper = trooperGeometry();
const classic: Look = { geometry: trooper, far: trooper, material: trooperMaterial };
let looks: { squad: Look; enemy: Look } = { squad: classic, enemy: classic };

/** The squad's and the enemies' looks: the Toon Shooter models once loaded, the in-code trooper until then. */
export function troops(): { squad: Look; enemy: Look } {
  return looks;
}

function look(model: VatModel): Look {
  return { geometry: model.lods[0], far: model.lods[model.lods.length - 1], material: (team) => vatMaterial(model, team) };
}

/**
 * Loads the soldier models. Resolves either way, after at most `timeout` ms: on any failure the
 * in-code trooper stays.
 */
export async function loadTroops(timeout = 10000): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const base = import.meta.env.BASE_URL;
    const get = async (name: string) => {
      const res = await fetch(`${base}models/${name}.vat`, { signal: abort.signal });
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      return parseVat(await res.arrayBuffer());
    };
    const [squad, enemy] = await Promise.all([get('soldier'), get('enemy')]);
    looks = { squad: look(squad), enemy: look(enemy) };
    return true;
  } catch (e) {
    console.warn('Soldier models unavailable, using the built-in trooper:', e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
