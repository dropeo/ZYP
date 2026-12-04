// Nome da cidade a partir das coordenadas, sem enviar a localização a nenhum serviço:
// escolhe a cidade mais próxima desta lista (até 60 km).
const CITIES: [string, number, number][] = [
  ['Porto', 41.1496, -8.611], ['Vila Nova de Gaia', 41.1239, -8.6118], ['Matosinhos', 41.1844, -8.6963],
  ['Maia', 41.2357, -8.6199], ['Braga', 41.5454, -8.4265], ['Guimarães', 41.4425, -8.2918],
  ['Viana do Castelo', 41.6918, -8.8344], ['Aveiro', 40.6405, -8.6538], ['Viseu', 40.6566, -7.9125],
  ['Vila Real', 41.3006, -7.7441], ['Bragança', 41.8061, -6.7567], ['Guarda', 40.5373, -7.2676],
  ['Coimbra', 40.2033, -8.4103], ['Leiria', 39.7436, -8.8071], ['Castelo Branco', 39.8222, -7.4909],
  ['Santarém', 39.2362, -8.6859], ['Lisboa', 38.7223, -9.1393], ['Sintra', 38.8029, -9.3817],
  ['Cascais', 38.6979, -9.4215], ['Almada', 38.679, -9.1569], ['Setúbal', 38.5244, -8.8882],
  ['Évora', 38.5714, -7.9135], ['Portalegre', 39.2967, -7.4285], ['Beja', 38.0151, -7.8632],
  ['Faro', 37.0194, -7.9304], ['Portimão', 37.1386, -8.5376], ['Funchal', 32.6669, -16.9241],
  ['Ponta Delgada', 37.7412, -25.6756], ['Madrid', 40.4168, -3.7038], ['Barcelona', 41.3874, 2.1686],
  ['Vigo', 42.2406, -8.7207], ['Santiago de Compostela', 42.8782, -8.5448], ['Sevilha', 37.3891, -5.9845],
  ['Paris', 48.8566, 2.3522], ['Londres', 51.5072, -0.1276], ['Berlim', 52.52, 13.405],
  ['Amesterdão', 52.3676, 4.9041], ['Bruxelas', 50.8503, 4.3517], ['Luxemburgo', 49.6116, 6.1319],
  ['Zurique', 47.3769, 8.5417], ['Dublin', 53.3498, -6.2603], ['Milão', 45.4642, 9.19],
  ['Roma', 41.9028, 12.4964], ['Rio de Janeiro', -22.9068, -43.1729], ['São Paulo', -23.5505, -46.6333],
  ['Niterói', -22.8832, -43.1034], ['Belo Horizonte', -19.9167, -43.9345], ['Brasília', -15.7939, -47.8828],
]

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

export function nearestCity(latitude: number, longitude: number, maxKm = 60): string {
  let best = { name: 'Local', km: Infinity }
  for (const [name, lat, lon] of CITIES) {
    const km = distanceKm(latitude, longitude, lat, lon)
    if (km < best.km) best = { name, km }
  }
  return best.km <= maxKm ? best.name : 'Local'
}
