import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldState } from '../../types/backend';
import { i18n } from '../../i18n';

const fixture = vi.hoisted(() => ({ state: { worldState: {
  progress: { objectives: [
    { objective_id: 'pending', label: 'objective.title', required: true, completed: false },
    { objective_id: 'done', label: 'objective.title', required: true, completed: true },
  ] },
} as unknown as WorldState } }));
vi.mock('../../store/useGameState', () => ({ useGameState: (selector: (state: typeof fixture.state) => unknown) => selector(fixture.state) }));
vi.mock('../../hooks/useResponsiveLayout', () => ({ useResponsiveLayout: () => ({ isMobile: true }) }));
import { ObjectiveHud } from './ObjectiveHud';
import { BakeryBook } from './BakeryBook';
import { CampRoll } from './CampRoll';
import { CourtNote } from './CourtNote';
import { GuildNote } from './GuildNote';
import { InkBook } from './InkBook';
import { WaysideNote } from './WaysideNote';

function luminance(channels: number[]) {
  return channels.map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
}

afterEach(async () => { cleanup(); await i18n.changeLanguage('zh-CN'); });

describe('Light objective card', () => {
  it('records the helper’s demonstration without crediting the traveler for a repair', async () => {
    await i18n.changeLanguage('en');
    const world = { wayside:{ config:{traveler_id:'nian',meal_id:'stew'}, example:{tick:20,helper_id:'tao',observer_ids:['nian']} },
      characters:{ nian:{label:'Nian',mind_graph:{action_episodes:[]}},tao:{label:'Tao'} } } as unknown as WorldState;
    render(<WaysideNote world={world} closing />);
    expect(screen.getByTestId('wayside-example').textContent).toBe('T20 · Tao fitted the first patch. Witnessed by: Nian.');
    expect(screen.queryByTestId('wayside-repair')).toBeNull();
    expect(screen.queryByTestId('wayside-meal')).toBeNull();
  });
  it('guides a fed traveler back to the track, then requests a new demonstration when the witnessed one expires', async () => {
    await i18n.changeLanguage('en');
    const world = { tick: 55, character_rooms: { nian:'camp' }, item_rooms: { stew:'camp','automated-city':'city' },
      wayside: { config:{ traveler_id:'nian',helper_id:'tao',friend_id:'qiao',host_id:'cen',meal_id:'stew',wild_room:'wilderness' },source:{tick:4,before:.7,after:.4},
        example:{tick:20,helper_id:'tao',observer_ids:['nian']} },
      characters:{ nian:{label:'Nian',mind_graph:{ nodes:{ visual:{schema_id:'it:concept/shared-help',active:true,created_at:20,ttl:36,observation:{emitter_id:'tao'}} },
        action_episodes:[{executed_at:14,choice_arrival:{item_id:'stew'},physical_outcome:{type:'OfferedItem',item_id:'stew',decision:'Consume',need_before:.65,need_after:0}}] }} }
    } as unknown as WorldState;
    const view = render(<WaysideNote world={world} />);
    expect(screen.getByTestId('wayside-note').textContent).toContain(i18n.t('wayside.missedTrack'));
    world.wayside!.exposure = { first_tick:12,last_tick:12,before:.1,after:.15 };
    view.rerender(<WaysideNote world={world} />);
    expect(screen.getByTestId('wayside-note').textContent).toContain(i18n.t('wayside.invite'));
    view.rerender(<WaysideNote world={{...world,tick:56}} />);
    expect(screen.getByTestId('wayside-note').textContent).toContain(i18n.t('wayside.repeatDemo'));
  });
  it('keeps reopening a stocked ink counter separate from a customer paying for a refill', async () => {
    await i18n.changeLanguage('en');
    const id = 'magic-product';
    const w = { progress: { objectives: [] }, characters: { 'citizen-1': { label: 'Lan', mind_graph: { nodes: {}, edges: {}, action_episodes: [] } } },
      economy: { assets: { [id]: { owner_id: 'maker', supply: 2, unit_price: 12 } }, markets: { [id]: {
        units_produced: 4, costs_incurred: 8, refill: { shuttered_at: 15, last_opening: { tick: 22, available_units: 2, observer_ids: ['citizen-1'] } } } },
        accounts: { maker: 24, 'citizen-1': 16 }, holdings: {}, transactions: [] } } as unknown as WorldState;
    render(<InkBook world={w} closing />);
    expect(screen.getByTestId('ink-opening').textContent).toContain('2 bottles available. Seen by: Lan');
    expect(screen.getByTestId('ink-customer-citizen-1').textContent).toContain('16 coins · 0 bottles');
    expect(screen.queryByTestId('ink-sale')).toBeNull();
    expect(screen.queryByTestId('ink-use')).toBeNull();
  });
  it('records raw lamp readings without turning a plate mismatch into a witnessed comparison', async () => {
    await i18n.changeLanguage('en');
    const rows = [{ id: 1, caster_id: 'believer', tick: 8, plate: 'restored', marks: 4, observer_ids: ['believer'] },
      { id: 2, caster_id: 'skeptic', tick: 17, plate: 'worn', marks: 2, observer_ids: ['believer', 'skeptic'] }];
    const w = { characters: { believer: { mind_graph: { action_episodes: [] } } }, lamp_lab: { plate: 'worn',
      config: { observer_id: 'believer', legacy_id: 'believer', first_generation_id: 'skeptic' }, trials: rows, comparisons: [] } } as unknown as WorldState;
    render(<GuildNote world={w} closing />);
    expect(screen.getAllByTestId('guild-row').map(r => r.textContent)).toEqual([
      expect.stringContaining('Cen · restored plate · 4 marks'), expect.stringContaining('Rui · worn plate · 2 marks')]);
    expect(screen.queryByTestId('guild-comparison')).toBeNull();
    expect(screen.queryByTestId('guild-answer')).toBeNull();
  });
  it('shows minister stamina and only the interval actually paid, not a cost for an early release', async () => {
    await i18n.changeLanguage('en');
    const answer = { autonomous: false, action_id: 'rest', action_schema_id: 'it:concept/rest-in-shade', executed_at: 12, physical_outcome: { type: 'Choice' },
      stimulus: { observation_schema_id: 'it:concept/court-recess', emitter_id: 'king', presented_at: 11, presentation_count: 1 } };
    const world = (paid: boolean) => ({ progress: { objectives: [] }, characters: { minister: { mind_graph: {
      nodes: { stamina: { schema_id: 'it:concept/stamina', value: paid ? .8 : 1 } },
      action_episodes: [answer, ...(paid ? [{ ...answer, action_id: 'stay', executed_at: 13, action_schema_id: 'it:concept/keep-ceremony', choice_cost: { resource_schema_id: 'it:concept/stamina', before: 1, after: .8 } }] : [])],
    } } } }) as unknown as WorldState;
    const view = render(<CourtNote world={world(false)} closing />);
    expect(screen.queryByTestId('court-cost')).toBeNull();
    expect(screen.getByTestId('court-stamina').textContent).toContain('1.00');
    view.rerender(<CourtNote world={world(true)} closing />);
    expect(screen.getByTestId('court-cost').textContent).toContain('1.00 → 0.80 (−0.20)');
  });
  it('attributes a prompted (not self-initiated) answer to its neutral question and recorded sources', async () => {
    await i18n.changeLanguage('en');
    const receipt = { autonomous: false, action_schema_id: 'it:concept/rebel', executed_at: 12, physical_outcome: { type: 'Choice' },
      stimulus: { observation_schema_id: 'it:concept/camp-choice', emitter_id: 'chen-sheng', presented_at: 11, presentation_count: 2 },
      choice_inputs: [{ observation_schema_id: 'it:concept/uncertain-future', emitter_id: 'wu-guang', presented_at: 9 }] };
    const world = { progress: { objectives: [] }, characters: { 'chen-sheng': { label: 'Chen' }, 'wu-guang': { label: 'Wu' },
      'soldier-1': { id: 'soldier-1', label: 'Conscript A', mind_graph: { nodes: {}, action_episodes: [receipt, { ...receipt, physical_outcome: null }, { ...receipt, stimulus: null }] } } } } as unknown as WorldState;
    render(<CampRoll world={world} closing />);
    const row = screen.getByTestId('camp-choice-receipt');
    expect(row.textContent).toContain('Asked by Chen, Conscript A chose to decline to report.');
    expect(row.textContent).toContain('from Wu at T9');
    expect(row.textContent).not.toContain('delay notice');
  });
  it('keeps demand separate from sales and counts only this bakery’s paid receipts', async () => {
    await i18n.changeLanguage('en');
    const world = { level_id: 'crowd', characters: {}, economy: {
      markets: { product: { opened: true, units_produced: 5, opening_cost: 8, costs_incurred: 18 } },
      assets: { product: { item_id: 'product', owner_id: 'owner', supply: 4, unit_price: 8, demand: 4 } },
      accounts: { owner: 8 }, transactions: ['owner', 'other'].map(seller_id =>
        ({ item_id: 'product', seller_id, buyer_id: 'Customer', quantity: 1, total_price: 8, tick: 4 })),
    } } as unknown as WorldState;
    render(<BakeryBook world={world} />);
    expect(screen.getByTestId('bakery-book').textContent).toContain('Sales ¢8 − costs ¢18 = net ¢-10');
    expect(screen.getByTestId('bakery-sale').textContent).toContain('Customer bought 1');
  });
  it('shows the remaining observation ticks only after a recorded dismissal', () => {
    const original = fixture.state.worldState;
    try {
      const world: WorldState = { ...original, level_id: 'the-wave', tick: 52, progress: { ...original.progress, status: 'InProgress',
        failure_rules: [{ rule_id: 'observation-window-ended', label: '', condition: { type: 'ticksAfterGroupDismissal', groupId: 'the-wave', minTicks: 12 } }] } };
      fixture.state.worldState = world;
      const view = render(<ObjectiveHud />);
      expect(screen.queryByTestId('wave-observation-remaining')).toBeNull();
      fixture.state.worldState = { ...world, dismissed_groups: { 'the-wave': 47 } };
      view.rerender(<ObjectiveHud />);
      expect(screen.getByTestId('wave-observation-remaining').textContent).toContain('7');
    } finally { fixture.state.worldState = original; }
  });
  it.each(['pending', 'done'])('keeps %s text readable over the translucent cream card', (id) => {
    render(<ObjectiveHud />);
    fireEvent.click(screen.getByLabelText(i18n.t('objective.toggle')));
    const foreground = getComputedStyle(screen.getByTestId(`objective-label-${id}`)).color.match(/[\d.]+/g)!.map(Number);
    const background = getComputedStyle(screen.getByTestId('objective-hud')).backgroundColor.match(/[\d.]+/g)!.map(Number);
    // Check both extremes behind the translucent card, not just a white test page.
    for (const backdrop of [0, 255]) {
      const alpha = background[3] ?? 1;
      const composite = background.slice(0, 3).map(channel => channel * alpha + backdrop * (1 - alpha));
      const a = luminance(foreground.slice(0, 3)), b = luminance(composite);
      expect((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['zh-CN', 'en'])('provides a touch-sized keyboard toggle in %s', async language => {
    await i18n.changeLanguage(language);
    render(<ObjectiveHud />);
    const toggle = screen.getByTestId('objective-hud').querySelector('[aria-expanded]')!;
    expect(parseFloat(getComputedStyle(toggle).minHeight)).toBeGreaterThanOrEqual(44);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(toggle, { key: 'Enter' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('objective-label-pending').textContent).toBe(i18n.t('objective.title'));
    fireEvent.keyDown(toggle, { key: ' ' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });
});
