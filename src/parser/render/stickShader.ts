// Ray-cast cylinder impostors for the VTK-wasm backend, whose build does not
// wrap vtkOpenGLStickMapper. Each beam is an instance of the unit box
// (`unitBoxX`, corners at ±0.5) scaled to [length, diameter, diameter] by
// vtkGlyph3DMapper; the fragment shader intersects the view ray with the
// cylinder of radius 0.5 around the x axis in the box's OWN coordinates (the
// instance transform is affine, so the hit is exact) and then hands VTK the
// view-space position, normal and depth of that hit, so its lighting applies.
//
// The hooks are `//VTK::…` tags of the pinned build's glyph shaders; each
// replacement keeps its tag, which the mapper still fills afterwards. A re-pin
// that changes the template is caught by check-impostors.mjs, not silently.

export interface ShaderReplacement {
  stage: "vertex" | "fragment";
  tag: string;
  code: string;
}

export const STICK_SHADER: readonly ShaderReplacement[] = [
  {
    stage: "vertex",
    tag: "//VTK::Clip::Dec",
    code: `//VTK::Clip::Dec
out vec3 stickLocal;
flat out vec3 stickEye;
flat out vec3 stickViewDir;
flat out mat4 stickToVC;
flat out mat4 stickToDC;`,
  },
  {
    stage: "vertex",
    tag: "//VTK::CustomEnd::Endl",
    code: `//VTK::CustomEnd::Endl
  stickToVC = MCVCMatrix * GCMCMatrix;
  stickToDC = MCDCMatrix * GCMCMatrix;
  mat4 stickFromVC = inverse(stickToVC);
  stickLocal = vertexMC.xyz;
  stickEye = (stickFromVC * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  stickViewDir = (stickFromVC * vec4(0.0, 0.0, -1.0, 0.0)).xyz;`,
  },
  {
    stage: "fragment",
    tag: "//VTK::Clip::Dec",
    code: `//VTK::Clip::Dec
in vec3 stickLocal;
flat in vec3 stickEye;
flat in vec3 stickViewDir;
flat in mat4 stickToVC;
flat in mat4 stickToDC;`,
  },
  {
    stage: "fragment",
    tag: "//VTK::Edges::Impl",
    code: `//VTK::Edges::Impl
  {
    vec3 d = normalize(cameraParallel == 1 ? stickViewDir : stickLocal - stickEye);
    // Start just outside the box (its diagonal is under 2) to keep precision.
    vec3 o = stickLocal - 2.0 * d;
    float t = -1.0;
    vec3 n = vec3(0.0);
    float a = dot(d.yz, d.yz);
    float b = dot(o.yz, d.yz);
    float disc = b * b - a * (dot(o.yz, o.yz) - 0.25);
    if (a > 0.0 && disc >= 0.0) {
      float side = (-b - sqrt(disc)) / a;
      vec3 p = o + side * d;
      if (abs(p.x) <= 0.5) { t = side; n = vec3(0.0, p.yz); }
    }
    if (t < 0.0 && d.x != 0.0) {
      float cap = (-0.5 * sign(d.x) - o.x) / d.x;
      vec3 p = o + cap * d;
      if (dot(p.yz, p.yz) <= 0.25) { t = cap; n = vec3(-sign(d.x), 0.0, 0.0); }
    }
    if (t < 0.0) { discard; }
    vec4 hit = vec4(o + t * d, 1.0);
    vertexVC = stickToVC * hit;
    normalVCVSOutput = normalize(transpose(inverse(mat3(stickToVC))) * n);
    vec4 clip = stickToDC * hit;
    gl_FragDepth = 0.5 * clip.z / clip.w + 0.5;
  }`,
  },
];
