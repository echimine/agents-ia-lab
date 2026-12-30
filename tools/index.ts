import type { LlmToolCall } from '../client-ia/IaLlmService.js';
import { convertCurrencyTool } from './convertCurrency.js';
import { getCurrentWeatherTool } from './getCurrentWeather.js';
import { readFileTool } from './readFile.js';
import { readWebPageTool } from './readWebPage.js';
import { runCommandTool } from './runCommand.js';
import { searchCityTool } from './searchCity.js';
import { searchFileTool } from './searchFile.js';
import { searchWebTool } from './searchWeb.js';
import { writeFileTool } from './writeFile.js';
import type { AskConfirmation, Tool } from './Tool.js';

// pour ajouter un outil : créer son fichier, puis l'ajouter ici
export const tools: Tool[] = [
  searchCityTool,
  getCurrentWeatherTool,
  convertCurrencyTool,
  readFileTool,
  searchFileTool,
  runCommandTool,
  searchWebTool,
  readWebPageTool,
  writeFileTool,
];

// ne lève jamais d'erreur : tout échec est renvoyé au modèle
export async function executeTool(
  call: LlmToolCall,
  ask?: AskConfirmation,
): Promise<unknown> {
  const tool = tools.find((t) => t.name === call.name);
  if (!tool) return { error: `unknown tool: ${call.name}` };

  let args: unknown;
  try {
    args = JSON.parse(call.arguments);
  } catch (e) {
    return { error: `invalid arguments: ${String(e)}` };
  }

  try {
    return await tool.run(args, ask);
  } catch (e) {
    return { error: `tool ${call.name} failed: ${String(e)}` };
  }
}
