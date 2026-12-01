// The facade for "after", as in PLANS-GH (facadeTexture): light wall, two windows, a balcony band with a glass rail.
// MapLibre repeats it on the walls of the fill-extrusion; an illustration, not the design of the building.
export function facadeImage(): ImageData {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  x.fillStyle = '#F3F0EA'
  x.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 2; i++) {
    const g = x.createLinearGradient(0, 9, 0, 48)
    g.addColorStop(0, '#8FA3B3')
    g.addColorStop(0.55, '#53606C')
    g.addColorStop(1, '#3D4852')
    x.fillStyle = g
    x.fillRect(i * 32 + 3, 9, 26, 40)
    x.fillStyle = '#E9E6DF'
    x.fillRect(i * 32 + 15, 11, 1, 37)
  }
  x.fillStyle = 'rgba(160,185,200,.55)'
  x.fillRect(0, 48, 64, 2)
  x.fillStyle = '#FFFFFF'
  x.fillRect(0, 50, 64, 5)
  x.fillStyle = '#D8D3C8'
  x.fillRect(0, 55, 64, 2)
  return x.getImageData(0, 0, 64, 64)
}
