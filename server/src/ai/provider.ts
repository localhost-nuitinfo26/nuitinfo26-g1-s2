/** Couche abstraite : un fournisseur d'IA sait écrire du texte et décrire une image. */

export interface TextPrompt {
  system: string;
  user: string;
  maxTokens?: number;
}

export interface AiProvider {
  readonly name: 'gemini' | 'groq';
  /** Vrai si la clé et le nom de modèle sont renseignés. */
  readonly configured: boolean;
  generateText(prompt: TextPrompt, signal: AbortSignal): Promise<string>;
  describeImage(image: Buffer, mime: string, prompt: TextPrompt, signal: AbortSignal): Promise<string>;
}

export class ProviderNotConfigured extends Error {
  constructor(name: string, what: string) {
    super(`${name} : ${what} non configuré`);
  }
}
