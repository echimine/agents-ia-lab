import * as z from 'zod';
import { defineTool } from './Tool.js';

const schema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  unit: z.enum(['celsius', 'fahrenheit']).optional(),
});

export async function getCurrentWeather(params: z.output<typeof schema>) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(params.latitude));
  url.searchParams.set('longitude', String(params.longitude));
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
  );
  url.searchParams.set('timezone', 'auto');
  if (params.unit === 'fahrenheit')
    url.searchParams.set('temperature_unit', 'fahrenheit');

  const res = await fetch(url);
  if (!res.ok) return { error: `weather HTTP ${res.status}` };
  const data = await res.json();
  return { current: data.current, units: data.current_units };
}

export const getCurrentWeatherTool = defineTool({
  name: 'get_current_weather',
  description:
    'Current weather at GPS coordinates (obtained via search_city).',
  schema,
  execute: getCurrentWeather,
});
