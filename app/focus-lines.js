export function createFocusLines(THREE, endpoint, cameraNear) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: {
      viewport: { value: new THREE.Vector2() },
      nearPlane: { value: -cameraNear - 0.01 },
      tint: { value: new THREE.Color() }
    },
    vertexShader: `
      attribute vec3 startPoint;
      attribute vec3 endPoint;
      uniform vec2 viewport;
      uniform float nearPlane;
      varying float across;
      void main() {
        vec4 start = modelViewMatrix * vec4(startPoint, 1.0);
        vec4 end = modelViewMatrix * vec4(endPoint, 1.0);
        // Clip in view space before dividing by w.
        if (start.z > nearPlane && end.z > nearPlane) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        if (start.z > nearPlane) start = mix(start, end, (nearPlane - start.z) / (end.z - start.z));
        if (end.z > nearPlane) end = mix(end, start, (nearPlane - end.z) / (start.z - end.z));
        vec4 a = projectionMatrix * start;
        vec4 b = projectionMatrix * end;
        vec2 delta = (b.xy / b.w - a.xy / a.w) * viewport;
        vec2 normal = vec2(-delta.y, delta.x) / max(length(delta), 0.01);
        vec4 clip = mix(a, b, position.x);
        clip.xy += normal * position.y * (6.0 / viewport) * clip.w;
        gl_Position = clip;
        across = position.y;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float across;
      void main() {
        float distanceFromCenter = abs(across);
        float stroke = 1.0 - smoothstep(0.32, 0.55, distanceFromCenter);
        float halo = 1.0 - smoothstep(0.35, 1.0, distanceFromCenter);
        gl_FragColor = vec4(tint, max(0.94 * stroke, 0.32 * halo));
        #include <encodings_fragment>
      }`
  });
  const corners = new THREE.BufferAttribute(new Float32Array([0,-1,0, 1,-1,0, 0,1,0, 0,1,0, 1,-1,0, 1,1,0]), 3);
  const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.visible = false;
  let links = [];
  let capacity = 0;

  return {
    mesh,
    resize(width, height) { material.uniforms.viewport.value.set(width, height); },
    focus(next, isRoute) {
      material.uniforms.tint.value.set(isRoute ? '#72e4ff' : '#ffd18a');
      if (links.length === next.length && links.every((link, index) => link === next[index])) return false;
      links = next;
      if (links.length > capacity) {
        capacity = Math.max(16, links.length, capacity * 2);
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute('position', corners);
        for (const name of ['startPoint', 'endPoint']) {
          geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage));
        }
        mesh.geometry.dispose();
        mesh.geometry = geometry;
      }
      mesh.geometry.instanceCount = links.length;
      mesh.visible = links.length > 0;
      return true;
    },
    update() {
      if (!links.length) return;
      const { startPoint, endPoint } = mesh.geometry.attributes;
      links.forEach((link, index) => {
        const start = endpoint(link.source);
        const end = endpoint(link.target);
        startPoint.setXYZ(index, start.x || 0, start.y || 0, start.z || 0);
        endPoint.setXYZ(index, end.x || 0, end.y || 0, end.z || 0);
      });
      startPoint.needsUpdate = endPoint.needsUpdate = true;
    }
  };
}
