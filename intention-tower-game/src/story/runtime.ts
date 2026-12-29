import type { Story, TextPair } from './model';
import { projectFor } from '../data/levels/projects';
import { i18n } from '../i18n';

export function storyFor(levelId: string): Story | undefined {
  return projectFor(levelId)?.files['story.json'];
}

export function say(text: TextPair, names: Record<string, string> = {}) {
  return text[i18n.language === 'en' ? 'en' : 'zh-CN']
    .replace(/\{\{(actor|target|item)\}\}/g, (_, key: string) => names[key] ?? '');
}
