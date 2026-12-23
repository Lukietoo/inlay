// The viewfinder glyph is drawn once. No room assets, camera or ML needed.
export function drawChair(canvas) {
  const c = canvas.getContext('2d')
  c.save()
  c.scale(canvas.width / 320, canvas.height / 320)
  const faces = []
  function project(x, y, z) {
    const d = 0.54 * x + 0.842 * z
    return [
      160 + 93 * (0.842 * x - 0.54 * z),
      163 + 93 * (0.36 * d - 0.933 * (y - 1.04)),
      0.933 * d + 0.36 * y,
    ]
  }
  const signed = (x, p) => Math.sign(x) * Math.abs(x) ** p
  function part(cx, cy, cz, rx, ry, rz, angle, p, metal = false) {
    const n = metal ? 16 : 40,
      m = metal ? 10 : 22
    function point(i, j) {
      const theta = (Math.PI * 2 * i) / n,
        phi = Math.PI * (j / m - 0.5)
      const r = signed(Math.cos(phi), p)
      let x = rx * r * signed(Math.cos(theta), p)
      let z = rz * r * signed(Math.sin(theta), p)
      const y = ry * signed(Math.sin(phi), p)
      if (metal) {
        x += Math.sign(cx) * (0.02 - y * 0.18)
        z += Math.sign(cz) * (0.02 - y * 0.14)
      }
      return project(
        cx + x,
        cy + y * Math.cos(angle) + z * Math.sin(angle),
        cz + z * Math.cos(angle) - y * Math.sin(angle),
      )
    }
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        const a = point(i, j),
          b = point(i + 1, j),
          d = point(i, j + 1),
          e = point(i + 1, j + 1)
        // Diagonals give a consistent normal even at the rounded poles.
        const u = e.map((v, k) => v - a[k]),
          v = d.map((v, k) => v - b[k])
        const nx = (u[1] * v[2] - u[2] * v[1]) * 93
        const ny = (u[2] * v[0] - u[0] * v[2]) * 93
        const nz = u[0] * v[1] - u[1] * v[0]
        if (nz <= 0) continue
        const l = Math.hypot(nx, ny, nz)
        const brightness = Math.max(0, (-nx * 0.48 - ny * 0.79 + nz * 0.32) / l)
        const edge = (1 - nz / l) ** 2
        const z = (a[2] + b[2] + d[2] + e[2]) * 0.25
        faces.push({ pts: [a, b, e, d], z, light: brightness, edge, metal })
      }
    }
  }
  for (const x of [-0.86, 0.86])
    for (const z of [-0.61, 0.63]) part(x, 0.26, z, 0.066, 0.255, 0.066, 0, 0.79, true)
  part(0, 0.49, -0.025, 1.105, 0.124, 0.84, 0, 0.38)
  part(0, 1.34, -0.69, 1.12, 0.76, 0.222, 0.245, 0.49)
  part(0, 0.77, 0.097, 0.907, 0.244, 0.826, 0.08, 0.54)
  for (const side of [-1, 1]) part(side * 0.986, 0.93, 0.035, 0.226, 0.5, 0.878, -0.07, 0.58)
  c.save()
  c.translate(154, 256)
  c.scale(1, 0.236)
  const shadow = c.createRadialGradient(0, 0, 20, 0, 0, 145)
  shadow.addColorStop(0, '#090503bb')
  shadow.addColorStop(1, '#09050300')
  c.fillStyle = shadow
  c.fillRect(-156, -156, 312, 312)
  c.restore()
  c.lineJoin = 'round'
  for (const { pts, z, light, edge, metal } of faces.sort((a, b) => a.z - b.z)) {
    const val = (metal ? 0.52 : 1) * Math.max(0, light * 0.9 + 0.06 * z + 0.065)
    c.beginPath()
    for (const [x, y] of pts) c.lineTo(x, y)
    c.closePath()
    c.fillStyle = 'rgb(' + (57 + val * 150) + ',' + (36 + val * 108) + ',' + (25 + val * 75) + ')'
    c.fill()
    c.strokeStyle = 'rgba(255,233,200,' + (0.245 + edge * 0.63 + val * 0.31) + ')'
    c.lineWidth = metal ? 0.42 : 0.52 + edge * 0.65
    c.stroke()
  }
  c.restore()
}
