// Approximate country centroids [lat, lon], used only to place bubbles on the threat-origin map.
export const CENTROIDS: Record<string, [number, number, string]> = {
  US: [39.8, -98.6, 'United States'], CA: [56.1, -106.3, 'Canada'], MX: [23.6, -102.5, 'Mexico'], BR: [-14.2, -51.9, 'Brazil'], AR: [-38.4, -63.6, 'Argentina'],
  CL: [-35.7, -71.5, 'Chile'], CO: [4.6, -74.3, 'Colombia'], PE: [-9.2, -75.0, 'Peru'], VE: [6.4, -66.6, 'Venezuela'], EC: [-1.8, -78.2, 'Ecuador'],
  GB: [54.0, -2.0, 'United Kingdom'], IE: [53.4, -8.2, 'Ireland'], FR: [46.2, 2.2, 'France'], DE: [51.2, 10.4, 'Germany'], ES: [40.5, -3.7, 'Spain'],
  PT: [39.4, -8.2, 'Portugal'], IT: [41.9, 12.6, 'Italy'], NL: [52.1, 5.3, 'Netherlands'], BE: [50.5, 4.5, 'Belgium'], CH: [46.8, 8.2, 'Switzerland'],
  AT: [47.5, 14.6, 'Austria'], SE: [60.1, 18.6, 'Sweden'], NO: [60.5, 8.5, 'Norway'], FI: [61.9, 25.7, 'Finland'], DK: [56.3, 9.5, 'Denmark'],
  PL: [51.9, 19.1, 'Poland'], CZ: [49.8, 15.5, 'Czechia'], RO: [45.9, 24.9, 'Romania'], BG: [42.7, 25.5, 'Bulgaria'], GR: [39.1, 21.8, 'Greece'],
  HU: [47.2, 19.5, 'Hungary'], UA: [48.4, 31.2, 'Ukraine'], BY: [53.7, 27.9, 'Belarus'], RU: [61.5, 105.3, 'Russia'], TR: [38.96, 35.2, 'Türkiye'],
  MD: [47.4, 28.4, 'Moldova'], LT: [55.2, 23.9, 'Lithuania'], LV: [56.9, 24.6, 'Latvia'], EE: [58.6, 25.0, 'Estonia'], RS: [44.0, 21.0, 'Serbia'],
  SK: [48.7, 19.7, 'Slovakia'], HR: [45.1, 15.2, 'Croatia'], IS: [64.9, -19.0, 'Iceland'], LU: [49.8, 6.1, 'Luxembourg'],
  CN: [35.9, 104.2, 'China'], HK: [22.3, 114.2, 'Hong Kong'], TW: [23.7, 121.0, 'Taiwan'], JP: [36.2, 138.3, 'Japan'], KR: [35.9, 127.8, 'South Korea'],
  KP: [40.3, 127.5, 'North Korea'], IN: [20.6, 79.0, 'India'], PK: [30.4, 69.3, 'Pakistan'], BD: [23.7, 90.4, 'Bangladesh'], LK: [7.9, 80.8, 'Sri Lanka'],
  NP: [28.4, 84.1, 'Nepal'], ID: [-0.8, 113.9, 'Indonesia'], MY: [4.2, 102.0, 'Malaysia'], SG: [1.35, 103.8, 'Singapore'], TH: [15.9, 100.99, 'Thailand'],
  VN: [14.1, 108.3, 'Vietnam'], PH: [12.9, 121.8, 'Philippines'], KH: [12.6, 104.99, 'Cambodia'], MM: [21.9, 95.96, 'Myanmar'], KZ: [48.0, 66.9, 'Kazakhstan'],
  UZ: [41.4, 64.6, 'Uzbekistan'], IR: [32.4, 53.7, 'Iran'], IQ: [33.2, 43.7, 'Iraq'], SA: [23.9, 45.1, 'Saudi Arabia'], AE: [23.4, 53.8, 'UAE'],
  IL: [31.0, 34.9, 'Israel'], SY: [34.8, 38.99, 'Syria'], JO: [30.6, 36.2, 'Jordan'], LB: [33.9, 35.9, 'Lebanon'], QA: [25.4, 51.2, 'Qatar'],
  KW: [29.3, 47.5, 'Kuwait'], AF: [33.9, 67.7, 'Afghanistan'], AZ: [40.1, 47.6, 'Azerbaijan'], GE: [42.3, 43.4, 'Georgia'], AM: [40.1, 45.0, 'Armenia'],
  EG: [26.8, 30.8, 'Egypt'], LY: [26.3, 17.2, 'Libya'], DZ: [28.0, 1.7, 'Algeria'], MA: [31.8, -7.1, 'Morocco'], TN: [33.9, 9.5, 'Tunisia'],
  NG: [9.1, 8.7, 'Nigeria'], GH: [7.9, -1.0, 'Ghana'], KE: [-0.02, 37.9, 'Kenya'], ET: [9.1, 40.5, 'Ethiopia'], TZ: [-6.4, 34.9, 'Tanzania'],
  UG: [1.4, 32.3, 'Uganda'], ZA: [-30.6, 22.9, 'South Africa'], SN: [14.5, -14.5, 'Senegal'], CI: [7.5, -5.5, "Côte d'Ivoire"], CM: [7.4, 12.4, 'Cameroon'],
  SD: [12.9, 30.2, 'Sudan'], AO: [-11.2, 17.9, 'Angola'], ZW: [-19.0, 29.2, 'Zimbabwe'], MZ: [-18.7, 35.5, 'Mozambique'],
  AU: [-25.3, 133.8, 'Australia'], NZ: [-40.9, 174.9, 'New Zealand'], CU: [21.5, -77.8, 'Cuba'], DO: [18.7, -70.2, 'Dominican Rep.'], PA: [8.5, -80.8, 'Panama'],
  CR: [9.7, -83.8, 'Costa Rica'], GT: [15.8, -90.2, 'Guatemala'], UY: [-32.5, -55.8, 'Uruguay'], PY: [-23.4, -58.4, 'Paraguay'], BO: [-16.3, -63.6, 'Bolivia'],
  SC: [-4.7, 55.5, 'Seychelles'], MU: [-20.3, 57.6, 'Mauritius'], CY: [35.1, 33.4, 'Cyprus'], MT: [35.9, 14.4, 'Malta'],
};
export const countryName = (cc: string) => CENTROIDS[cc]?.[2] ?? cc;
export const flag = (cc: string) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 127397 + c.charCodeAt(0))) : '');
