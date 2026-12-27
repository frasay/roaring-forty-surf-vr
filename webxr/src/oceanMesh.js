import * as THREE from 'three';

const OCEAN_VERTEX_SHADER = /* glsl */ `
uniform float u_time;
uniform float u_break_dir;
uniform float u_base_height;
uniform float u_steepness;
uniform float u_wave_speed;
uniform float u_set_period;
uniform float u_wave_spacing;
uniform float u_z_spawn;
uniform float u_z_fade_out;
uniform vec2 u_reef_origin;
uniform float u_reef_slope;
uniform vec3 u_swell_amps;

varying vec3 v_world_pos;
varying vec3 v_world_normal;
varying float v_foam;
varying float v_face_energy;
varying float v_wave_height;

struct OceanEval {
  vec3 pos;
  float foam;
  float face_energy;
};

OceanEval evaluate_ocean_3d(float world_x, float world_z, float t) {
  float bx = world_x * u_break_dir;
  float steep = max(u_steepness, 0.8);
  float size_stretch = clamp(u_base_height / 2.8, 0.78, 1.78);

  float ph1 = world_z * 0.088 + bx * 0.020 - t * 0.78;
  float ph2 = world_z * 0.158 - bx * 0.068 - t * 1.12;
  float ph3 = world_z * 0.246 + bx * 0.112 + t * 1.40;
  float h =
    sin(ph1) * u_swell_amps.x +
    sin(ph2) * u_swell_amps.y +
    sin(ph3) * u_swell_amps.z;

  float dz_total = 0.0;
  float foam = 0.0;
  float face_energy = 0.0;

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float age = mod(t - fi * u_wave_spacing, u_set_period);
    float z_crest = u_z_spawn + age * u_wave_speed;

    float dz_rc = z_crest - u_reef_origin.y;
    float dz_norm = clamp(dz_rc / 215.0, 0.0, 1.2);
    float reef_bend = 14.0 * dz_norm * dz_norm;
    float hollow_shelf = exp(-pow((dz_rc - 65.0) / 52.0, 2.0));
    float bx_peel = (u_reef_origin.x - 5.0) - dz_rc / u_reef_slope - reef_bend;

    float crest_wobble = sin(bx * 0.046 - t * 0.34 + fi * 1.8) * 0.56;
    float wrap_offset = clamp((bx - (bx_peel - 5.0)) * 0.042, -4.6, 4.6) + crest_wobble;
    float local_z_crest = z_crest - wrap_offset;
    float u = world_z - local_z_crest;

    if (u < -68.0 || u > 58.0) continue;

    float entry_env = smoothstep(u_z_spawn + 6.0, u_z_spawn + 24.0, z_crest);
    float exit_env = 1.0 - smoothstep(u_z_fade_out - 34.0, u_z_fade_out, z_crest);
    float life_env = entry_env * exit_env;
    if (life_env <= 0.001) continue;

    float shoal = smoothstep(-34.0, 12.0, dz_rc);
    float p = bx - bx_peel;
    float crest_spill = smoothstep(-2.4, 8.2, p) * shoal;
    float pocket = exp(-pow((p + 4.2) / (14.4 * size_stretch), 2.0)) * shoal;
    float shoulder_env = smoothstep(-136.0, -16.0, p);

    float section_pulse = (1.0 + 0.07 * sin(bx * 0.088 - t * 0.54 + fi * 2.1) * shoal) * (1.0 + 0.12 * hollow_shelf);
    float line_amp = mix(0.54, 1.0, shoulder_env) * section_pulse;
    line_amp += 0.20 * pocket;
    line_amp = mix(line_amp, 0.82, crest_spill * 0.58);
    float wave_amp = u_base_height * mix(0.50, 1.0, shoal) * line_amp * life_env;

    float w_front = (mix(9.2, 6.0, shoal) * size_stretch) / steep;
    w_front = mix(w_front, (5.3 * size_stretch) / steep, pocket * 0.56);
    float w_back = 14.8 * size_stretch;
    float width = mix(w_back, w_front, smoothstep(-3.2, 3.2, u));

    float crest_bell = exp(-pow(u / width, 2.0));
    float trough_depth = 0.24 * clamp(steep, 0.98, 1.40);
    float trough = -trough_depth * shoal * exp(-pow((u - 1.42 * w_front) / (0.92 * w_front), 2.0));
    float peak_lift = (0.13 * steep) * pocket * exp(-pow((u - 0.22 * size_stretch) / (2.0 * size_stretch / steep), 2.0));
    float face_rib = sin(bx * 0.21 - u * 0.34 + t * 1.28) * 0.042 * crest_bell * shoal;

    h += wave_amp * (crest_bell + trough + peak_lift) + face_rib;
    dz_total += crest_bell * shoal * life_env * 0.44 * clamp(wave_amp / 2.8, 0.5, 1.6);

    float foam_width = (1.30 * size_stretch) / sqrt(steep);
    float top_band = exp(-pow((u - 0.36 * size_stretch / steep) / foam_width, 2.0));
    float spill_foam = smoothstep(2.0, 12.0, p) * (1.0 - smoothstep(18.0, 40.0, p)) * top_band * shoal * 0.82;
    float trail_lace = smoothstep(8.0, 22.0, p) * shoal * exp(-pow((u - 1.20 * size_stretch / steep) / (foam_width * 1.35), 2.0)) * 0.42;
    foam = max(foam, max(spill_foam, trail_lace) * life_env);

    float on_front_face = smoothstep(-1.1, 1.7, u) * (1.0 - smoothstep(w_front * 1.12, w_front * 1.90, u));
    float clean_face = (1.0 - crest_spill * 0.10) * on_front_face * shoal * life_env * line_amp;
    face_energy = max(face_energy, clean_face);
  }

  OceanEval out_eval;
  out_eval.pos = vec3(world_x, h, world_z + dz_total);
  out_eval.foam = clamp(foam, 0.0, 1.0);
  out_eval.face_energy = clamp(face_energy, 0.0, 1.0);
  return out_eval;
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  OceanEval center = evaluate_ocean_3d(wp.x, wp.z, u_time);

  const float eps = 0.26;
  vec3 p_xp = evaluate_ocean_3d(wp.x + eps, wp.z, u_time).pos;
  vec3 p_xm = evaluate_ocean_3d(wp.x - eps, wp.z, u_time).pos;
  vec3 p_zp = evaluate_ocean_3d(wp.x, wp.z + eps, u_time).pos;
  vec3 p_zm = evaluate_ocean_3d(wp.x, wp.z - eps, u_time).pos;

  vec3 dPdx = p_xp - p_xm;
  vec3 dPdz = p_zp - p_zm;
  v_world_normal = normalize(cross(dPdz, dPdx));

  v_world_pos = center.pos;
  v_foam = center.foam;
  v_face_energy = center.face_energy;
  v_wave_height = center.pos.y;

  gl_Position = projectionMatrix * viewMatrix * vec4(center.pos, 1.0);
}
`;

// Roaring Forty — Jacks Point, Timaru Glassy Southern Ocean & Dark Basalt Reef Shader
const OCEAN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float u_time;
uniform float u_break_dir;
uniform float u_base_height;
uniform vec2 u_reef_origin;
uniform float u_reef_slope;
uniform sampler2D u_normal_map;
uniform vec3 u_sun_dir;
uniform vec3 u_sun_color;
uniform vec3 u_deep_color;
uniform vec3 u_mid_color;
uniform vec3 u_kelp_emerald;
uniform vec3 u_sky_reflect_color;
uniform vec3 u_sky_zenith_color;
uniform vec3 u_haze_color;

varying vec3 v_world_pos;
varying vec3 v_world_normal;
varying float v_foam;
varying float v_face_energy;
varying float v_wave_height;

vec2 rot2(vec2 p, float c, float s) {
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

void main() {
  vec3 N = gl_FrontFacing ? normalize(v_world_normal) : -normalize(v_world_normal);
  vec3 L = normalize(u_sun_dir);
  vec3 V = normalize(cameraPosition - v_world_pos);
  vec3 H = normalize(L + V);

  float dist = length(v_world_pos.xz - cameraPosition.xz);
  float detail_fade = 1.0 - smoothstep(55.0, 220.0, dist);

  // 3 rotated seamless ocean normal-map tiles groomed by offshore Canterbury nor'wester breeze
  vec2 p = v_world_pos.xz;
  vec2 uv1 = p * 0.039 + vec2(u_time * 0.013, -u_time * 0.031);
  vec2 uv2 = rot2(p, 0.7986, 0.6018) * 0.082 + vec2(-u_time * 0.018, -u_time * 0.040);
  vec2 uv3 = rot2(p * vec2(1.32, 0.86), 0.8746, -0.4848) * 0.172 + vec2(u_time * 0.022, u_time * 0.092);

  vec3 n1 = texture2D(u_normal_map, uv1).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(u_normal_map, uv2).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(u_normal_map, uv3).xyz * 2.0 - 1.0;

  vec2 bump_xz = (n1.xy * 0.36 + n2.xy * 0.28 + n3.xy * 0.20 * detail_fade) * (0.34 + 0.26 * detail_fade);
  vec3 N_rip = normalize(N + vec3(bump_xz.x, 0.0, bump_xz.y));

  float ndotl = clamp(dot(N_rip, L), 0.0, 1.0);
  float ndotv = clamp(dot(N_rip, V), 0.0, 1.0);
  float fresnel = 0.024 + 0.976 * pow(1.0 - ndotv, 4.4);

  // --- South Island Dark Basalt Boulder Reef & Bull-Kelp Seabed ---
  float bx = v_world_pos.x * u_break_dir;
  float dz_bed = v_world_pos.z - u_reef_origin.y;
  float dz_norm = clamp(dz_bed / 215.0, 0.0, 1.2);
  float reef_bend = 14.0 * dz_norm * dz_norm;
  float hollow_shelf = exp(-pow((dz_bed - 65.0) / 52.0, 2.0));
  float bx_shelf = (u_reef_origin.x - 5.0) - dz_bed / u_reef_slope - reef_bend;
  float shelf_mask = smoothstep(-22.0, 9.0, bx - bx_shelf) * smoothstep(-26.0, 14.0, dz_bed);
  float base_depth = mix(16.0, 1.30, shelf_mask);
  float seabed_depth = clamp(base_depth - hollow_shelf * 0.18 * shelf_mask, 1.10, 16.5) + max(v_wave_height, 0.0) * 0.60;

  vec2 bed_p = p + N_rip.xz * min(seabed_depth * 0.34, 1.5);
  float rock_a = texture2D(u_normal_map, rot2(bed_p, 0.88, 0.47) * 0.058).r;
  float rock_b = texture2D(u_normal_map, rot2(bed_p, 0.56, -0.83) * 0.150).g;
  vec2 kelp_uv = bed_p * 0.038 + vec2(sin(u_time * 0.5 + bed_p.y * 0.09) * 0.02, cos(u_time * 0.38) * 0.015);
  float kelp_mask = smoothstep(0.56, 0.76, texture2D(u_normal_map, kelp_uv).b) * smoothstep(6.8, 1.5, seabed_depth);

  vec3 basalt_reef = mix(vec3(0.24, 0.25, 0.24), vec3(0.09, 0.11, 0.12), smoothstep(0.32, 0.72, rock_a * 0.6 + rock_b * 0.4));
  vec3 bull_kelp = vec3(0.24, 0.22, 0.09);
  vec3 seabed_col = mix(basalt_reef, bull_kelp, kelp_mask * 0.74);

  float caustic_a = abs(n1.x - n2.y);
  float caustic_b = abs(n2.x + n3.y);
  float caustics = pow(clamp(1.0 - min(caustic_a, caustic_b) * 1.48, 0.0, 1.0), 3.8);
  seabed_col += vec3(0.38, 0.44, 0.28) * caustics * (0.40 + 0.48 * detail_fade) * smoothstep(6.0, 1.2, seabed_depth);

  // Southern Ocean jade-emerald Beer-Lambert attenuation
  vec3 absorb = exp(-seabed_depth * vec3(0.50, 0.18, 0.21));
  float height_grad = clamp((v_wave_height + 0.55) / max(u_base_height * 1.08, 2.8), 0.0, 1.0);
  vec3 water_body = mix(u_deep_color, u_mid_color, smoothstep(0.06, 0.72, height_grad));
  water_body = mix(water_body, u_kelp_emerald, shelf_mask * 0.36);

  // Luminous backlit Canterbury jade green-room glow
  float back_scatter = pow(clamp(dot(V, -L + N_rip * 0.48), 0.0, 1.0), 2.2);
  float thin_crest = smoothstep(0.22, 0.94, height_grad) * (0.45 + 0.55 * v_face_energy);
  float sss = clamp(thin_crest * (0.65 + 0.68 * back_scatter), 0.0, 1.0);
  vec3 sss_col = mix(u_kelp_emerald * 1.18, vec3(0.46, 0.84, 0.58), back_scatter * 0.55);
  water_body = mix(water_body, sss_col, sss * 0.82);

  float clarity = clamp((1.0 - fresnel) * smoothstep(9.0, 1.2, seabed_depth) * (0.44 + 0.48 * detail_fade), 0.0, 0.76);
  vec3 water_col = mix(water_body, seabed_col * absorb + water_body * (1.0 - absorb) * 0.56, clarity);

  float fluid_tone = (n1.z + n2.z) * 0.5;
  water_col *= (0.76 + 0.30 * ndotl + (fluid_tone - 0.85) * 0.24);

  // Two-Tone Canterbury Nor'wester Gold-to-Slate Fresnel Reflection
  vec3 R = reflect(-V, N_rip);
  float refl_elev = clamp(R.y, 0.0, 1.0);
  vec3 sky_refl = mix(u_sky_reflect_color, u_sky_zenith_color, pow(refl_elev, 0.50));
  vec3 col = mix(water_col, sky_refl, clamp(fresnel * 0.92, 0.0, 0.90));

  float spec_broad = pow(clamp(dot(N_rip, H), 0.0, 1.0), 28.0);
  float spec_sparkle = pow(clamp(dot(N_rip, H), 0.0, 1.0), 220.0);
  col += u_sun_color * (spec_broad * 0.40 + spec_sparkle * 1.75 * (0.45 + 0.55 * detail_fade));

  // Crisp Southern Ocean whitewater & offshore foam lace
  float foam_pat = clamp((n1.x * 0.34 + n2.y * 0.34 + n3.x * 0.32) * 0.55 + 0.52, 0.0, 1.0);
  float foam_val = v_foam + (foam_pat - 0.48) * 0.46;
  float aerated = smoothstep(0.16, 0.46, foam_val);
  col = mix(col, vec3(0.50, 0.78, 0.72), aerated * 0.52);

  float foam_core = smoothstep(0.42, 0.62, foam_val);
  float foam_lace = smoothstep(0.62, 0.80, foam_pat) * smoothstep(0.12, 0.42, v_foam) * 0.78;
  float total_foam = clamp(max(foam_core, foam_lace), 0.0, 1.0);
  vec3 foam_lit = mix(vec3(0.84, 0.86, 0.84), vec3(1.00, 0.96, 0.88), 0.42 + 0.58 * ndotl);
  col = mix(col, foam_lit, total_foam);

  float haze = smoothstep(135.0, 278.0, dist);
  col = mix(col, u_haze_color, haze * 0.86);

  gl_FragColor = vec4(clamp(col, 0.02, 1.0), 1.0);
}
`;

// Upgraded Parametric 3D Glass Barrel Tube Shader (uses 3-layer rotated ocean-normal.png + backlit green room!)
const BARREL_VERTEX_SHADER = /* glsl */ `
varying vec2 v_uv;
varying vec3 v_world_pos;
varying vec3 v_world_normal;

void main() {
  v_uv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  v_world_pos = wp.xyz;
  v_world_normal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BARREL_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float u_time;
uniform sampler2D u_normal_map;
uniform vec3 u_sun_dir;
uniform vec3 u_sun_color;
uniform vec3 u_sky_reflect_color;

varying vec2 v_uv;
varying vec3 v_world_pos;
varying vec3 v_world_normal;

vec2 rot2(vec2 p, float c, float s) {
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

void main() {
  // v_uv.x = 0 (open tube mouth) -> 1 (deep back of barrel)
  // v_uv.y = 0 (wave crest root) -> 1 (pitching lip tip arching 152 deg overhead)
  vec3 N = gl_FrontFacing ? normalize(v_world_normal) : -normalize(v_world_normal);
  vec3 L = normalize(u_sun_dir);
  vec3 V = normalize(cameraPosition - v_world_pos);
  vec3 H = normalize(L + V);

  // Racing water flow up & over the inside of the glass barrel using rotated seamless normal-map tiles
  vec2 flow_uv1 = vec2(v_uv.x * 2.4, v_uv.y * 1.9 - u_time * 0.65);
  vec2 flow_uv2 = rot2(vec2(v_uv.x * 3.8, v_uv.y * 3.1), 0.7986, 0.6018) + vec2(0.0, -u_time * 0.92);
  vec3 n1 = texture2D(u_normal_map, flow_uv1).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(u_normal_map, flow_uv2).xyz * 2.0 - 1.0;

  vec3 N_rip = normalize(N + vec3((n1.x + n2.x) * 0.18, (n1.y + n2.y) * 0.14, (n1.x - n2.y) * 0.16));
  float ndotv = clamp(dot(N_rip, V), 0.0, 1.0);
  float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 3.6);

  // Glowing translucent Canterbury jade green-room body + warm golden nor'wester sun transmission
  vec3 deep_jade = vec3(0.06, 0.34, 0.34);
  vec3 green_room = vec3(0.20, 0.74, 0.56);
  vec3 golden_lip = vec3(0.90, 0.82, 0.54);

  float thin_lip = smoothstep(0.18, 0.92, v_uv.y);
  vec3 body = mix(deep_jade, green_room, 0.42 + 0.52 * thin_lip);
  float back_glow = pow(clamp(dot(V, -L + N_rip * 0.4), 0.0, 1.0), 2.0);
  body = mix(body, golden_lip, thin_lip * (0.28 + 0.45 * back_glow));

  // Glassy Fresnel sky reflection + sun sparkle along the arching lip
  vec3 col = mix(body, u_sky_reflect_color, clamp(fresnel * 0.68, 0.0, 0.72));
  float spec = pow(clamp(dot(N_rip, H), 0.0, 1.0), 96.0);
  col += u_sun_color * spec * 1.15;

  // Delicate lacy whitewater rib along the pitching lip edge (never heavy or opaque)
  float lace_pat = clamp((n1.x * 0.5 + n2.y * 0.5) * 0.6 + 0.5, 0.0, 1.0);
  float lip_lace = smoothstep(0.66, 0.96, v_uv.y) * smoothstep(0.35, 0.78, lace_pat);
  col = mix(col, vec3(0.96, 0.96, 0.92), lip_lace * 0.72);

  // Clean feathered alpha at open mouth (x=0), back closure (x=1), crest root (y=0), and lip tip (y=1)
  float alpha_x = smoothstep(0.0, 0.14, v_uv.x) * (1.0 - smoothstep(0.76, 1.0, v_uv.x));
  float alpha_y = smoothstep(0.0, 0.10, v_uv.y) * (1.0 - smoothstep(0.88, 1.0, v_uv.y));
  float alpha = alpha_x * alpha_y * mix(0.82, 0.68, thin_lip);
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(clamp(col, 0.02, 1.0), alpha);
}
`;

const BARREL_S_LEN = 26;
const BARREL_S_ARC = 14;

export class OceanMesh {
  constructor(waveField, settings) {
    this.waveField = waveField;
    this.settings = settings;
    this.group = new THREE.Group();
    this.gridSegments = 176;
    this.halfExtent = 280.0;
    this.snapStep = 2.0;

    let normalTex = null;
    if (typeof document !== 'undefined') {
      const loader = new THREE.TextureLoader();
      normalTex = loader.load('./ocean-normal.png');
      normalTex.wrapS = THREE.RepeatWrapping;
      normalTex.wrapT = THREE.RepeatWrapping;
      normalTex.minFilter = THREE.LinearMipmapLinearFilter;
      normalTex.magFilter = THREE.LinearFilter;
      normalTex.generateMipmaps = true;
      normalTex.anisotropy = 4;
    }

    this.uniforms = {
      u_time: { value: 0.0 },
      u_break_dir: { value: 1.0 },
      u_base_height: { value: 2.90 },
      u_steepness: { value: 1.18 },
      u_wave_speed: { value: 6.10 },
      u_set_period: { value: 64.0 },
      u_wave_spacing: { value: 13.4 },
      u_z_spawn: { value: -86.0 },
      u_z_fade_out: { value: 232.0 },
      u_reef_origin: { value: new THREE.Vector2(24.0, -14.0) },
      u_reef_slope: { value: 0.66 },
      u_swell_amps: { value: new THREE.Vector3(0.18, 0.10, 0.055) },
      u_normal_map: { value: normalTex },
      // Late-afternoon Canterbury Nor'wester Gold over Southern Ocean jade
      u_sun_dir: { value: new THREE.Vector3(-0.54, 0.21, 0.815).normalize() },
      u_sun_color: { value: new THREE.Color(0xffe2ac) },
      u_deep_color: { value: new THREE.Color(0x07232c) },
      u_mid_color: { value: new THREE.Color(0x115052) },
      u_kelp_emerald: { value: new THREE.Color(0x2a8768) },
      u_sky_reflect_color: { value: new THREE.Color(0xeecaa0) },
      u_sky_zenith_color: { value: new THREE.Color(0x3a627d) },
      u_haze_color: { value: new THREE.Color(0xe0c9a8) },
    };

    this._buildMesh();
    this._buildBarrelTubes();
    this._buildLipSpray();
    this.waveField.bindUniforms(this.uniforms);
  }

  _buildMesh() {
    const n = this.gridSegments;
    const count = (n + 1) * (n + 1);
    const positions = new Float32Array(count * 3);
    const indices = [];

    let ptr = 0;
    for (let iz = 0; iz <= n; iz++) {
      const fz = iz / n;
      const z = (fz - 0.5) * 2.0 * this.halfExtent;
      for (let ix = 0; ix <= n; ix++) {
        const fx = ix / n;
        const x = (fx - 0.5) * 2.0 * this.halfExtent;
        positions[ptr++] = x;
        positions[ptr++] = 0.0;
        positions[ptr++] = z;
      }
    }

    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const a = iz * (n + 1) + ix;
        const b = a + 1;
        const c = a + (n + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  _buildBarrelTubes() {
    // Parametric 3D curved glass barrel arch ribbons (4 slots matching NUM_SET_WAVES)
    this._barrelMat = new THREE.ShaderMaterial({
      uniforms: {
        u_time: this.uniforms.u_time,
        u_normal_map: this.uniforms.u_normal_map,
        u_sun_dir: this.uniforms.u_sun_dir,
        u_sun_color: this.uniforms.u_sun_color,
        u_sky_reflect_color: this.uniforms.u_sky_reflect_color,
      },
      vertexShader: BARREL_VERTEX_SHADER,
      fragmentShader: BARREL_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this._barrelMeshes = [];
    const vertCount = (BARREL_S_LEN + 1) * (BARREL_S_ARC + 1);
    const indices = [];
    for (let i = 0; i < BARREL_S_LEN; i++) {
      for (let j = 0; j < BARREL_S_ARC; j++) {
        const a = i * (BARREL_S_ARC + 1) + j;
        const b = a + 1;
        const c = a + (BARREL_S_ARC + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    for (let w = 0; w < 4; w++) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      let uvPtr = 0;
      for (let i = 0; i <= BARREL_S_LEN; i++) {
        const u = i / BARREL_S_LEN;
        for (let j = 0; j <= BARREL_S_ARC; j++) {
          const v = j / BARREL_S_ARC;
          uvs[uvPtr++] = u;
          uvs[uvPtr++] = v;
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);

      const mesh = new THREE.Mesh(geo, this._barrelMat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this._barrelMeshes.push(mesh);
    }
  }

  _updateBarrelTubes() {
    if (!this._barrelMeshes || !this.waveField.getActiveBarrelWaves) return;
    const waves = this.waveField.getActiveBarrelWaves();
    const bySlot = new Map();
    for (const w of waves) bySlot.set(w.index, w);

    for (let slot = 0; slot < this._barrelMeshes.length; slot++) {
      const mesh = this._barrelMeshes[slot];
      const w = bySlot.get(slot);
      if (!w || w.tubeHeight < 1.25) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const posAttr = mesh.geometry.getAttribute('position');
      const arr = posAttr.array;

      const bdir = w.bdir;
      const tubeLen = 25.0; // 25m open-to-deep barrel cave
      const archRadZ = Math.max(2.35, w.tubeHeight * 1.18);
      const archLiftY = Math.max(0.58, w.tubeHeight * 0.24);
      const maxTheta = 2.65; // ~152 degrees — true overhead glass cave with generous headroom!

      let ptr = 0;
      for (let i = 0; i <= BARREL_S_LEN; i++) {
        const u = i / BARREL_S_LEN; // 0 = open mouth, 1 = deep back
        const pLocal = -2.2 + u * tubeLen;
        const bx = w.bxPeel + pLocal;
        const wx = bx * bdir;
        const wrapOffset = Math.max(-4.6, Math.min(4.6, (bx - (w.bxPeel - 5.0)) * 0.042));
        const zRoot = w.zCrest - wrapOffset;
        const crestY = this.waveField.sampleHeight(wx, zRoot);

        // Smooth taper at the open mouth so the glass tube curls out organically from the shoulder
        const mouthScale = Math.min(1.0, 0.38 + Math.sin(Math.min(u * 2.2, 1.0) * Math.PI * 0.5) * 0.62);
        const rZ = archRadZ * mouthScale;
        const rY = (w.tubeHeight * 0.56 + archLiftY) * mouthScale;

        for (let j = 0; j <= BARREL_S_ARC; j++) {
          const v = j / BARREL_S_ARC;
          const th = v * maxTheta;
          // Parametric overarching tube profile: rises slightly above crest at apex, pitches forward & down
          const dz = (1.0 - Math.cos(th)) * rZ * 0.62 + Math.sin(th) * rZ * 0.36;
          const dy = Math.sin(th) * rY - (1.0 - Math.cos(th)) * rY * 0.42;
          arr[ptr++] = wx;
          arr[ptr++] = crestY + dy - 0.12;
          arr[ptr++] = zRoot + dz;
        }
      }
      posAttr.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  }

  _buildLipSpray() {
    this._sprayCount = 96;
    const geo = new THREE.IcosahedronGeometry(0.11, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff8ec,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this._sprayMesh = new THREE.InstancedMesh(geo, mat, this._sprayCount);
    this._sprayMesh.frustumCulled = false;
    this._sprayData = [];
    for (let i = 0; i < this._sprayCount; i++) {
      this._sprayData.push({ pos: new THREE.Vector3(0, -100, 0), vel: new THREE.Vector3(), life: Math.random() });
    }
    this._dummy = new THREE.Object3D();
    this.group.add(this._sprayMesh);
  }

  _updateLipSpray(delta) {
    const waves = this.waveField.getActiveBarrelWaves ? this.waveField.getActiveBarrelWaves() : [];
    for (let i = 0; i < this._sprayCount; i++) {
      const s = this._sprayData[i];
      s.life += delta * 1.15;
      if (s.life >= 1.0 && waves.length > 0) {
        const w = waves[i % waves.length];
        const u = Math.random();
        const bx = w.bxPeel + (-1.5 + u * 22.0);
        const wx = bx * w.bdir;
        const zLip = w.zCrest + Math.max(2.35, w.tubeHeight * 1.18) * 1.02;
        const yLip = this.waveField.sampleHeight(wx, w.zCrest) + 0.35;
        s.pos.set(wx + (Math.random() - 0.5) * 0.8, yLip, zLip + (Math.random() - 0.5) * 0.6);
        // Fine separated offshore nor'wester mist + downward lip curtain!
        s.vel.set((Math.random() - 0.5) * 1.1, 0.8 + Math.random() * 1.2, -1.8 - Math.random() * 1.4);
        s.life = 0.0;
      } else {
        s.vel.y -= 5.2 * delta;
        s.pos.addScaledVector(s.vel, delta);
      }
      const sc = waves.length > 0 ? Math.sin(Math.min(s.life, 1.0) * Math.PI) * 1.55 : 0.001;
      this._dummy.position.copy(s.pos);
      this._dummy.scale.setScalar(Math.max(sc, 0.001));
      this._dummy.updateMatrix();
      this._sprayMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this._sprayMesh.instanceMatrix.needsUpdate = true;
  }

  update(delta, followPos = null) {
    if (followPos && this.mesh) {
      const sx = Math.round(followPos.x / this.snapStep) * this.snapStep;
      const sz = Math.round(followPos.z / this.snapStep) * this.snapStep;
      this.mesh.position.set(sx, 0.0, sz);
    }
    this._updateBarrelTubes();
    this._updateLipSpray(delta);
  }
}
