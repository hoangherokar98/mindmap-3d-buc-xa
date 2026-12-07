export function createParticles(THREE, links, endpoint, colors, pointScale) {
  const dots = [];
  links.forEach((link, i) => {
    if (link.type !== 'depends-on' || i % 4 === 0) dots.push({ link, from: endpoint(link.source), to: endpoint(link.target), t: (i * 0.137) % 1 });
  });
  if (!dots.length) return null;

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(dots.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(new Float32Array(dots.length * 3), 3);
  const opacity = new THREE.BufferAttribute(new Float32Array(dots.length).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
  dots.forEach(({ link }, index) => {
    const c = new THREE.Color(colors[link.type] || '#38bdf8');
    color.setXYZ(index, c.r, c.g, c.b);
  });
  geometry.setAttribute('position', position);
  geometry.setAttribute('pointColor', color);
  geometry.setAttribute('pointOpacity', opacity);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { scale: { value: pointScale } },
    vertexShader: `
      attribute vec3 pointColor; attribute float pointOpacity;
      uniform float scale;
      varying vec3 vColor; varying float vOpacity;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = max(1.0, scale / max(1.0, -view.z));
        vColor = pointColor; vOpacity = pointOpacity;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vOpacity;
      void main() {
        float radius = length(gl_PointCoord - vec2(0.5));
        if (radius > 0.5) discard;
        gl_FragColor = vec4(vColor, vOpacity * (1.0 - smoothstep(0.35, 0.5, radius)));
        #include <encodings_fragment>
      }`
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return {
    points, count: dots.length,
    resize(scale) { material.uniforms.scale.value = scale; },
    fade(edges) {
      for (let i = 0; i < dots.length; i++) opacity.setX(i, edges && !edges.has(dots[i].link) ? 0.4 : 1);
      opacity.needsUpdate = true;
    },
    step(delta) {
      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];
        const { from, to } = dot;
        dot.t = (dot.t + delta) % 1;
        position.setXYZ(i, from.x + (to.x - from.x) * dot.t, from.y + (to.y - from.y) * dot.t, from.z + (to.z - from.z) * dot.t);
      }
      position.needsUpdate = true;
    },
    dispose() { geometry.dispose(); material.dispose(); }
  };
}
