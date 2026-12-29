import type { Story, TextPair } from './model';
import { i18n } from '../i18n';

const stories = import.meta.glob<Story>('../../assets/levels/*/story.json', { eager: true, import: 'default' });

export function storyFor(levelId: string): Story | undefined {
  return stories[`../../assets/levels/${levelId}/story.json`];
}

export function say(text: TextPair, names: Record<string, string> = {}) {
  return text[i18n.language === 'en' ? 'en' : 'zh-CN']
    .replace(/\{\{(actor|target|item)\}\}/g, (_, key: string) => names[key] ?? '');
}
