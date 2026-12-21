/* Tiny WebGL helper: one full-canvas quad, one image, one fragment shader.
   Returns null if anything is unavailable; the plain <img> underneath then stays visible. */
window.shade = function (canvas, img, frag) {
  try {
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const prog = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, "attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x,-p.y)*.5+.5;gl_Position=vec4(p,0.,1.);}"],
      [gl.FRAGMENT_SHADER, "precision highp float;varying vec2 uv;uniform sampler2D tex;" + frag]
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, "p");
    gl.vertexAttribPointer(gl.getAttribLocation(prog, "p"), 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); // throws when opened from disk
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const loc = {};
    canvas.addEventListener("webglcontextlost", () => canvas.remove());
    return {
      draw(values) {
        const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        gl.viewport(0, 0, w, h);
        for (const k in values) {
          const v = values[k];
          loc[k] ??= gl.getUniformLocation(prog, k);
          if (v.length === 9) gl.uniformMatrix3fv(loc[k], false, v);
          else if (v.length === 2) gl.uniform2fv(loc[k], v);
          else gl.uniform1f(loc[k], v);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  } catch (e) { return null; }
};
