import * as z from 'zod';
import { defineTool } from './Tool.js';

const schema = z.strictObject({
  name: z.string().min(1).describe('City name only, e.g. "Moutiers"'),
});

async function searchCity(params: z.output<typeof schema>) {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', params.name);
  url.searchParams.set('count', '5');
  url.searchParams.set('language', 'fr');

  const res = await fetch(url);
  if (!res.ok) return { error: `geocoding HTTP ${res.status}` };
  const data = await res.json();

  if (!data.results?.length)
    return { error: `no city found for "${params.name}"` };

  return data.results.map((r: any) => ({
    name: r.name,
    region: r.admin1,
    department: r.admin2,
    country: r.country_code,
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}

export const searchCityTool = defineTool({
  name: 'search_city',
  description:
    'Search for a city by name and return the matches with their coordinates. ' +
    'Call this BEFORE get_current_weather. If several cities match, pick one using the region/department.',
  schema,
  execute: searchCity,
});
