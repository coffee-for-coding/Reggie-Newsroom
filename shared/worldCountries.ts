// Country -> world-region classification, approximating the standard geoscheme used on
// Wikipedia's "List of countries by regional classification". Coordinates are capital cities.
// `inBatch` marks the subset actively crawled for news each run (quota-constrained); the rest
// exist for region classification only and can be promoted into the batch later.

export interface WorldCountry {
  code: string; // ISO 3166-1 alpha-2
  name: string;
  worldRegion: string;
  lat: number;
  lng: number;
  inBatch: boolean;
}

export const WORLD_COUNTRIES: WorldCountry[] = [
  // North America
  { code: "US", name: "United States", worldRegion: "North America", lat: 38.9, lng: -77.0, inBatch: true },
  { code: "CA", name: "Canada", worldRegion: "North America", lat: 45.4, lng: -75.7, inBatch: true },
  { code: "MX", name: "Mexico", worldRegion: "North America", lat: 19.4, lng: -99.1, inBatch: true },

  // South America
  { code: "BR", name: "Brazil", worldRegion: "South America", lat: -15.8, lng: -47.9, inBatch: true },
  { code: "AR", name: "Argentina", worldRegion: "South America", lat: -34.6, lng: -58.4, inBatch: false },
  { code: "CO", name: "Colombia", worldRegion: "South America", lat: 4.7, lng: -74.1, inBatch: false },
  { code: "CL", name: "Chile", worldRegion: "South America", lat: -33.4, lng: -70.6, inBatch: false },
  { code: "PE", name: "Peru", worldRegion: "South America", lat: -12.0, lng: -77.0, inBatch: false },
  { code: "VE", name: "Venezuela", worldRegion: "South America", lat: 10.5, lng: -66.9, inBatch: false },

  // Europe
  { code: "GB", name: "United Kingdom", worldRegion: "Europe", lat: 51.5, lng: -0.1, inBatch: true },
  { code: "DE", name: "Germany", worldRegion: "Europe", lat: 52.5, lng: 13.4, inBatch: true },
  { code: "FR", name: "France", worldRegion: "Europe", lat: 48.9, lng: 2.3, inBatch: true },
  { code: "IT", name: "Italy", worldRegion: "Europe", lat: 41.9, lng: 12.5, inBatch: true },
  { code: "ES", name: "Spain", worldRegion: "Europe", lat: 40.4, lng: -3.7, inBatch: true },
  { code: "RU", name: "Russia", worldRegion: "Europe", lat: 55.8, lng: 37.6, inBatch: true },
  { code: "NL", name: "Netherlands", worldRegion: "Europe", lat: 52.4, lng: 4.9, inBatch: false },
  { code: "SE", name: "Sweden", worldRegion: "Europe", lat: 59.3, lng: 18.1, inBatch: false },
  { code: "PL", name: "Poland", worldRegion: "Europe", lat: 52.2, lng: 21.0, inBatch: false },
  { code: "UA", name: "Ukraine", worldRegion: "Europe", lat: 50.5, lng: 30.5, inBatch: false },
  { code: "CH", name: "Switzerland", worldRegion: "Europe", lat: 46.9, lng: 7.4, inBatch: false },
  { code: "BE", name: "Belgium", worldRegion: "Europe", lat: 50.8, lng: 4.4, inBatch: false },
  { code: "AT", name: "Austria", worldRegion: "Europe", lat: 48.2, lng: 16.4, inBatch: false },
  { code: "GR", name: "Greece", worldRegion: "Europe", lat: 38.0, lng: 23.7, inBatch: false },
  { code: "PT", name: "Portugal", worldRegion: "Europe", lat: 38.7, lng: -9.1, inBatch: false },
  { code: "NO", name: "Norway", worldRegion: "Europe", lat: 59.9, lng: 10.8, inBatch: false },
  { code: "FI", name: "Finland", worldRegion: "Europe", lat: 60.2, lng: 24.9, inBatch: false },
  { code: "DK", name: "Denmark", worldRegion: "Europe", lat: 55.7, lng: 12.6, inBatch: false },
  { code: "IE", name: "Ireland", worldRegion: "Europe", lat: 53.3, lng: -6.3, inBatch: false },
  { code: "CZ", name: "Czechia", worldRegion: "Europe", lat: 50.1, lng: 14.4, inBatch: false },

  // Sub-Saharan Africa
  { code: "NG", name: "Nigeria", worldRegion: "Sub-Saharan Africa", lat: 9.1, lng: 7.5, inBatch: true },
  { code: "ZA", name: "South Africa", worldRegion: "Sub-Saharan Africa", lat: -25.7, lng: 28.2, inBatch: true },
  { code: "KE", name: "Kenya", worldRegion: "Sub-Saharan Africa", lat: -1.3, lng: 36.8, inBatch: false },
  { code: "ET", name: "Ethiopia", worldRegion: "Sub-Saharan Africa", lat: 9.0, lng: 38.7, inBatch: false },
  { code: "GH", name: "Ghana", worldRegion: "Sub-Saharan Africa", lat: 5.6, lng: -0.2, inBatch: false },
  { code: "TZ", name: "Tanzania", worldRegion: "Sub-Saharan Africa", lat: -6.8, lng: 39.3, inBatch: false },
  { code: "UG", name: "Uganda", worldRegion: "Sub-Saharan Africa", lat: 0.3, lng: 32.6, inBatch: false },
  { code: "CD", name: "DR Congo", worldRegion: "Sub-Saharan Africa", lat: -4.3, lng: 15.3, inBatch: false },
  { code: "SN", name: "Senegal", worldRegion: "Sub-Saharan Africa", lat: 14.7, lng: -17.5, inBatch: false },

  // North Africa & Middle East
  { code: "EG", name: "Egypt", worldRegion: "North Africa & Middle East", lat: 30.0, lng: 31.2, inBatch: true },
  { code: "SA", name: "Saudi Arabia", worldRegion: "North Africa & Middle East", lat: 24.7, lng: 46.7, inBatch: true },
  { code: "AE", name: "United Arab Emirates", worldRegion: "North Africa & Middle East", lat: 24.5, lng: 54.4, inBatch: false },
  { code: "IL", name: "Israel", worldRegion: "North Africa & Middle East", lat: 31.8, lng: 35.2, inBatch: false },
  { code: "TR", name: "Turkey", worldRegion: "North Africa & Middle East", lat: 39.9, lng: 32.9, inBatch: false },
  { code: "IQ", name: "Iraq", worldRegion: "North Africa & Middle East", lat: 33.3, lng: 44.4, inBatch: false },
  { code: "IR", name: "Iran", worldRegion: "North Africa & Middle East", lat: 35.7, lng: 51.4, inBatch: false },
  { code: "JO", name: "Jordan", worldRegion: "North Africa & Middle East", lat: 31.9, lng: 35.9, inBatch: false },
  { code: "MA", name: "Morocco", worldRegion: "North Africa & Middle East", lat: 34.0, lng: -6.8, inBatch: false },
  { code: "DZ", name: "Algeria", worldRegion: "North Africa & Middle East", lat: 36.8, lng: 3.1, inBatch: false },
  { code: "QA", name: "Qatar", worldRegion: "North Africa & Middle East", lat: 25.3, lng: 51.5, inBatch: false },
  { code: "KW", name: "Kuwait", worldRegion: "North Africa & Middle East", lat: 29.4, lng: 47.9, inBatch: false },

  // South Asia
  { code: "IN", name: "India", worldRegion: "South Asia", lat: 28.6, lng: 77.2, inBatch: true },
  { code: "PK", name: "Pakistan", worldRegion: "South Asia", lat: 33.7, lng: 73.1, inBatch: false },
  { code: "BD", name: "Bangladesh", worldRegion: "South Asia", lat: 23.8, lng: 90.4, inBatch: false },
  { code: "LK", name: "Sri Lanka", worldRegion: "South Asia", lat: 6.9, lng: 79.9, inBatch: false },
  { code: "NP", name: "Nepal", worldRegion: "South Asia", lat: 27.7, lng: 85.3, inBatch: false },
  { code: "AF", name: "Afghanistan", worldRegion: "South Asia", lat: 34.5, lng: 69.2, inBatch: false },

  // East Asia
  { code: "CN", name: "China", worldRegion: "East Asia", lat: 39.9, lng: 116.4, inBatch: true },
  { code: "JP", name: "Japan", worldRegion: "East Asia", lat: 35.7, lng: 139.7, inBatch: true },
  { code: "KR", name: "South Korea", worldRegion: "East Asia", lat: 37.6, lng: 127.0, inBatch: true },
  { code: "TW", name: "Taiwan", worldRegion: "East Asia", lat: 25.0, lng: 121.6, inBatch: false },
  { code: "MN", name: "Mongolia", worldRegion: "East Asia", lat: 47.9, lng: 106.9, inBatch: false },
  { code: "HK", name: "Hong Kong", worldRegion: "East Asia", lat: 22.3, lng: 114.2, inBatch: false },

  // Southeast Asia
  { code: "ID", name: "Indonesia", worldRegion: "Southeast Asia", lat: -6.2, lng: 106.8, inBatch: true },
  { code: "TH", name: "Thailand", worldRegion: "Southeast Asia", lat: 13.8, lng: 100.5, inBatch: false },
  { code: "VN", name: "Vietnam", worldRegion: "Southeast Asia", lat: 21.0, lng: 105.8, inBatch: false },
  { code: "PH", name: "Philippines", worldRegion: "Southeast Asia", lat: 14.6, lng: 121.0, inBatch: false },
  { code: "MY", name: "Malaysia", worldRegion: "Southeast Asia", lat: 3.1, lng: 101.7, inBatch: false },
  { code: "SG", name: "Singapore", worldRegion: "Southeast Asia", lat: 1.35, lng: 103.8, inBatch: false },
  { code: "MM", name: "Myanmar", worldRegion: "Southeast Asia", lat: 16.8, lng: 96.2, inBatch: false },

  // Central Asia
  { code: "KZ", name: "Kazakhstan", worldRegion: "Central Asia", lat: 51.2, lng: 71.4, inBatch: false },
  { code: "UZ", name: "Uzbekistan", worldRegion: "Central Asia", lat: 41.3, lng: 69.2, inBatch: false },

  // Oceania
  { code: "AU", name: "Australia", worldRegion: "Oceania", lat: -35.3, lng: 149.1, inBatch: true },
  { code: "NZ", name: "New Zealand", worldRegion: "Oceania", lat: -41.3, lng: 174.8, inBatch: false },
  { code: "FJ", name: "Fiji", worldRegion: "Oceania", lat: -18.1, lng: 178.4, inBatch: false },
];

export const BATCH_COUNTRIES = WORLD_COUNTRIES.filter((c) => c.inBatch);
