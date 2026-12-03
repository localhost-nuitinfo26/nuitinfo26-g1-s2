import { GoogleGenAI } from '@google/genai';
import { ProviderNotConfigured, type AiProvider, type TextPrompt } from './provider.js';

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini' as const;
  private client: GoogleGenAI | null;

  constructor(
    apiKey: string | undefined,
    private textModel: string | undefined,
    private visionModel: string | undefined,
  ) {
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  get configured() {
    return Boolean(this.client && this.textModel);
  }

  async generateText(prompt: TextPrompt, signal: AbortSignal): Promise<string> {
    if (!this.client || !this.textModel) throw new ProviderNotConfigured('Gemini', 'modèle texte');
    const res = await this.client.models.generateContent({
      model: this.textModel,
      contents: prompt.user,
      config: { systemInstruction: prompt.system, maxOutputTokens: prompt.maxTokens ?? 400, temperature: 0.9, abortSignal: signal },
    });
    return res.text ?? '';
  }

  async describeImage(image: Buffer, mime: string, prompt: TextPrompt, signal: AbortSignal): Promise<string> {
    const model = this.visionModel ?? this.textModel;
    if (!this.client || !model) throw new ProviderNotConfigured('Gemini', 'modèle vision');
    const res = await this.client.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: image.toString('base64') } }, { text: prompt.user }] }],
      config: { systemInstruction: prompt.system, maxOutputTokens: prompt.maxTokens ?? 200, temperature: 0.9, abortSignal: signal },
    });
    return res.text ?? '';
  }
}
