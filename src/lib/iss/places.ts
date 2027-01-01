export type Place = { name: string; lat: number; lon: number; altM: number };

export const GOIANIA: Place = { name: "Goiânia", lat: -16.6869, lon: -49.2648, altM: 749 };

export const PLACES: Place[] = [
  GOIANIA,
  { name: "Brasília", lat: -15.7939, lon: -47.8828, altM: 1172 },
  { name: "São Paulo", lat: -23.5505, lon: -46.6333, altM: 760 },
  { name: "Rio de Janeiro", lat: -22.9068, lon: -43.1729, altM: 11 },
  { name: "Belo Horizonte", lat: -19.9167, lon: -43.9345, altM: 858 },
  { name: "Salvador", lat: -12.9777, lon: -38.5016, altM: 8 },
  { name: "Fortaleza", lat: -3.7172, lon: -38.5433, altM: 21 },
  { name: "Recife", lat: -8.0476, lon: -34.877, altM: 4 },
  { name: "Manaus", lat: -3.119, lon: -60.0217, altM: 92 },
  { name: "Belém", lat: -1.4558, lon: -48.4902, altM: 10 },
  { name: "Curitiba", lat: -25.4284, lon: -49.2733, altM: 935 },
  { name: "Porto Alegre", lat: -30.0346, lon: -51.2177, altM: 10 },
  { name: "Cuiabá", lat: -15.601, lon: -56.0974, altM: 165 },
  { name: "Campo Grande", lat: -20.4697, lon: -54.6201, altM: 532 },
];

export const PLACE_KEY = "zenite-place";
