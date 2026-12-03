import Groq from 'groq-sdk';
import { ProviderNotConfigured, type AiProvider, type TextPrompt } from './provider.js';

export class GroqProvider implements AiProvider {
  readonly name = 'groq' as const;
  private client: Groq | null;

  constructor(
    apiKey: string | undefined,
    private textModel: string | undefined,
    private visionModel: string | undefined,
  ) {
    // Les nouvelles tentatives sont gérées par notre file : pas de réessai caché dans le SDK.
    this.client = apiKey ? new Groq({ apiKey, maxRetries: 0 }) : null;
  }

  get configured() {
    return Boolean(this.client && this.textModel);
  }

  async generateText(prompt: TextPrompt, signal: AbortSignal): Promise<string> {
    if (!this.client || !this.textModel) throw new ProviderNotConfigured('Groq', 'modèle texte');
    const res = await this.client.chat.completions.create(
      {
        model: this.textModel,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        max_tokens: prompt.maxTokens ?? 400,
        temperature: 0.9,
      },
      { signal },
    );
    return res.choices[0]?.message?.content ?? '';
  }

  async describeImage(image: Buffer, mime: string, prompt: TextPrompt, signal: AbortSignal): Promise<string> {
    if (!this.client || !this.visionModel) throw new ProviderNotConfigured('Groq', 'modèle vision');
    const res = await this.client.chat.completions.create(
      {
        model: this.visionModel,
        messages: [
          { role: 'system', content: prompt.system },
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt.user },
              { type: 'image_url', image_url: { url: `data:${mime};base64,${image.toString('base64')}` } },
            ],
          },
        ],
        max_tokens: prompt.maxTokens ?? 200,
        temperature: 0.9,
      },
      { signal },
    );
    return res.choices[0]?.message?.content ?? '';
  }
}
