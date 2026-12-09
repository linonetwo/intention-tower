/**
 * TypeScript types matching Rust serialized structures (serde snake_case).
 * These mirror the Rust models exactly as they appear in JSON.
 */

// ── Geometry ──

export interface Position {
  x: number;
  y: number;
}

export type CharacterPosture = 'standing' | 'sitting';
export interface ScenePlatform { id: string; x_min: number; x_max: number; y: number }
export interface SceneConnector { id: string; kind: 'stairs' | 'ladder'; from_platform: string; to_platform: string; from_x: number; to_x: number }
export interface SceneRoom { id: string; label: string; x_min: number; x_max: number; platform_ids: string[]; background_key?: string | null }
export interface ScenePortal { id: string; from_room: string; to_room: string; from_platform: string; to_platform: string; x: number }
export interface SceneRoomMemoryConfig {
  observer_ids: string[]; witness_ids: string[];
  rooms: { room_id: string; variants: { id: string; background_key: string }[] }[];
  fade_after_ticks: number; forget_after_ticks: number; drug_duration_ticks: number;
  drug_item_id: string; observation_schema_id: string; observation_node_ids: Record<string, string>;
}
export type RoomMemoryPhase = 'visible' | 'remembered' | 'fading' | 'forgotten' | 'anchored';
export interface ForgottenRoomRevisit { left_at_tick: number; forgotten_at_tick: number; revisited_at_tick: number; generation: number; previous_variant_id: string; variant_id: string }
export interface AnchoredRoomRevisit { left_at_tick: number; returned_at_tick: number; anchored_at_tick: number; drug_used_at_tick: number; drug_until_tick: number; generation: number; variant_id: string }
export interface RoomWitnessRecall { witness_id: string; meeting_room_id: string; recalled_at_tick: number; revisited_at_tick: number; generation: number }
export interface RoomMemoryEntry {
  phase: RoomMemoryPhase; generation: number; variant_id: string; background_key: string;
  visit_count: number; entered_at_tick: number; last_seen_tick: number; left_at_tick: number | null;
  forgotten_at_tick: number | null; forgotten_count: number; revisit_count: number;
  anchored_at_tick: number | null; anchor_drug_used_at_tick: number | null; anchor_drug_until_tick: number | null; anchored_revisit_count: number;
  forgotten_revisits: ForgottenRoomRevisit[]; anchored_revisits: AnchoredRoomRevisit[]; witness_recalls: RoomWitnessRecall[];
}
export interface ObserverRoomMemory { drug_until_tick: number | null; drug_used_at_tick: number | null; rooms: Record<string, RoomMemoryEntry> }
export interface LayerContext { id: string; room_ids: string[]; arrival: Position; arrival_room: string; entry_item_id: string | null; return_item_id: string | null; cue_item_id: string | null; cue_fact: string | null }
export interface LayeredConfig { actor_ids: string[]; initially_immersed_actor_id?: string | null; contexts: LayerContext[]; interaction_range: number; need_schema_id: string | null; meal_item_id: string | null; need_relief: number | null; need_max: number | null }
export interface LayerObservation { sequence: number; id: string; context_id: string; room_id: string; item_id: string; position: Position; fact: string; depth: number; is_virtual: boolean; observed_at_tick: number }
export interface LayerTransition { sequence: number; kind: 'entered' | 'returned'; source_action_id?: string | null; authored_initial?: boolean; from_context_id: string; to_context_id: string; from_room: string; to_room: string; from_position: Position; to_position: Position; at_tick: number }
export interface LayerComparison { sequence: number; observation_ids: string[]; compared_at_tick: number }
export interface LayerNeedReceipt { sequence: number; item_id: string; room_id: string; position: Position; before: number; after: number; satisfied_at_tick: number }
export interface LayerMigrationReceipt { level_id: string; migrated_at_tick: number; legacy_in_virtual_context: boolean; legacy_virtual_context_stack: string[]; legacy_progress: LevelProgress; message_key: string }
export interface LayeredState { board_piece_erased_at?: number | null; next_sequence: number; context_id: string; stack: { context_id: string; room_id: string; position: Position; entered_at_tick: number }[]; observations: Record<string, LayerObservation>; comparison: LayerComparison | null; max_depth: number; unwind_count: number; transitions: LayerTransition[]; need_receipt: LayerNeedReceipt | null; rewards: Record<string, number>; legacy_virtual_context_stack: string[]; legacy_in_virtual_context: boolean }
export interface SceneDefinition { platforms: ScenePlatform[]; connectors: SceneConnector[]; rooms?: SceneRoom[]; portals?: ScenePortal[]; non_blocking_characters?: string[]; room_memory?: SceneRoomMemoryConfig | null; layered_world?: LayeredConfig | null }

// ── World State ──

export type LampPlate = 'worn' | 'restored';
export interface Wayside {
  config: { traveler_id: string; friend_id: string; host_id: string; helper_id: string; wild_room: string; meal_id: string; shelter_id: string; old_story_schema_id: string; hunger_schema_id: string; participation_schema_id: string; meaning_edge_id: string };
  source?: { tick: number; before: number; after: number };
  exposure?: { first_tick: number; last_tick: number; before: number; after: number };
  example?: { tick: number; helper_id: string; observer_ids: string[] };
  repair?: { tick: number; actor_id: string; invited_at: number; example_at: number; participation_before: number; participation_after: number; meaning_edge_before: number; meaning_edge_after: number };
}
export interface LampLab {
  config: {
    station_id: string; legacy_id: string; first_generation_id: string; observer_id: string; tutor_id: string;
    rule_edge_id: string; question_schema_id: string; initial_action_schema_id: string; chosen_action_schema_id: string; weakening: number;
  };
  plate: LampPlate;
  reading_id?: number;
  trials: { id: number; tick: number; caster_id: string; station_id: string; plate: LampPlate; marks: number; observer_ids: string[] }[];
  comparisons: { plate: LampPlate; observer_id: string; legacy_trial_id: number; first_generation_trial_id: number; tick: number; edge_id: string; before: number; after: number }[];
}

export interface WorldState {
  wayside?: Wayside;
  lamp_lab?: LampLab;
  tick: number;
  time_speed: number;
  paused: boolean;
  seed: number;
  /** The level directory ID, e.g. "pavlov" */
  level_id: string;
  level_label: string;
  level_description: string;
  initial_mode: 'observe' | 'micro' | 'graph';
  default_actor_id: string | null;
  default_target_id: string | null;
  characters: Record<string, WorldCharacter>;
  scene?: SceneDefinition;
  character_postures?: Record<string, CharacterPosture>;
  character_rooms?: Record<string, string>;
  item_rooms?: Record<string, string>;
  room_memory?: Record<string, ObserverRoomMemory>;
  layered_world?: Record<string, LayeredState>;
  layered_world_migration?: LayerMigrationReceipt | null;
  items: Record<string, WorldItem>;
  event_log: WorldEvent[];
  command_defs: CommandDef[];
  pending_commands: PendingCommand[];
  in_virtual_context: boolean;
  virtual_context_stack: string[];
  social_groups: Record<string, SocialGroupState>;
  dismissed_groups?: Record<string, number>;
  economy: EconomyState;
  legacy_crowd_book?: LegacyProductBook;
  legacy_consumer_book?: LegacyProductBook & { signals: Record<string, MindNode[]>; bindings: Record<string, AssociationEdge[]>; brand_group: SocialGroupState | null };
  progress: LevelProgress;
}

export interface SocialGroupState {
  group_id: string;
  members: string[];
  cohesion: number;
  consensus_action: string | null;
}

export interface EconomyAsset {
  item_id: string;
  owner_id: string | null;
  supply: number;
  unit_price: number;
  demand: number;
}

export interface EconomyTransaction {
  tick: number;
  item_id: string;
  seller_id: string;
  buyer_id: string;
  quantity: number;
  total_price: number;
}

export interface LegacyProductBook {
  migrated_at_tick: number; item: WorldItem; asset: EconomyAsset; accounts: Record<string, number>; holdings: Record<string, number>; transactions: EconomyTransaction[]; progress: LevelProgress;
}
export interface RefillStall {
  sign_id: string; brand_schema_id: string; opening_schema_id: string; shuttered_at?: number; ad_lit_until?: number;
  last_opening?: { tick: number; available_units: number; observer_ids: string[] };
}
export interface EconomyState {
  markets?: Record<string, { factory_id: string; desire_schema_id: string; min_demanders: number; opening_cost: number; batch_cost: number; batch_size: number; opened: boolean; units_produced: number; costs_incurred: number; refill?: RefillStall }>;
  accounts: Record<string, number>;
  holdings: Record<string, Record<string, number>>;
  assets: Record<string, EconomyAsset>;
  transactions: EconomyTransaction[];
}

export type LevelStatus = 'InProgress' | 'Won' | 'Lost';

export interface LevelProgress {
  status: LevelStatus;
  objectives: ObjectiveState[];
  failure_rules: FailureRule[];
  command_counts: Record<string, number>;
  command_targets: Record<string, string[]>;
  completed_at_tick: number | null;
  outcome_label: string | null;
}

export interface ObjectiveState {
  objective_id: string;
  label: string;
  condition: LevelCondition;
  required: boolean;
  completed: boolean;
  completed_at_tick: number | null;
}

export interface FailureRule {
  rule_id: string;
  label: string;
  condition: LevelCondition;
  only_if_not_won?: boolean;
}

export type LevelCondition =
  | { type: 'waysideEvidence'; stage: 'source' | 'meal' | 'repair' }
  | { type: 'refillEvidence'; itemId: string; stage: 'trials' | 'used' | 'return' }
  | { type: 'lampEvidence'; stage: 'initial' | 'comparison' | 'revised' }
  | { type: 'informedChoice'; stage: 'initial' | 'informed' | 'changed' | 'reconsidered'; characterId: string; stimulusSchemaId: string; emitterId: string; initialActionSchemaId: string; chosenActionSchemaId: string; considerations: { schemaId: string; emitterId: string }[] }
  | { type: 'marketDemand'; itemId: string; minBuyers: number }
  | { type: 'factoryProduction'; itemId: string; minUnits: number }
  | { type: 'marketProfit'; itemId: string; distinctBuyers: number; minProfit: number }
  | { type: 'ticksAfterGroupDismissal'; groupId: string; minTicks: number }
  | { type: 'keptGroupGesture'; characterId: string; actionSchemaId: string; groupId: string }
  | { type: 'narrativeImmersion'; characterId: string; actionSchemaId: string; bodyErased?: boolean }
  | { type: 'choiceReturn'; characterId: string; actionSchemaId: string; observedItemId?: string | null }
  | { type: 'stableActionChoice'; characterId: string; stimulusSchemaId: string; initialActionSchemaId: string; chosenActionSchemaId: string; minCount: number }
  | { type: 'offeredItemDecision'; characterId: string; itemId: string; decision: OfferedItemDecision; needSchemaId: string; afterDecision?: OfferedItemDecision | null; afterItemId?: string | null }
  | { type: 'regurgitated' | 'regurgitationReady'; characterId: string; actionSchemaId: string }
  | { type: 'not'; condition: LevelCondition }
  | Record<string, unknown>;

export interface ActionEpisodesCondition {
  type: 'actionEpisodes';
  characterId: string;
  actionSchemaId: string;
  minCount?: number;
  rewarded?: boolean;
  autonomous?: boolean;
  needChoice?: boolean;
  stimulus?: { observationSchemaId?: string; emitterId?: string; groupContext?: string } | null;
  physicalPosture?: 'standing' | 'sitting' | null;
  socialExclusion?: {
    targetCharacterId?: string | null;
    groupId?: string | null;
    targetNeedSchemaId?: string | null;
    minIncrease?: number;
    requirePaidIdentityLearning?: boolean;
  } | null;
}

export interface ImprintedTargetCondition {
  type: 'imprintedTarget';
  characterId: string;
  motivationSchemaId: string;
  targetEntity: string;
}

export interface FollowedTargetCondition {
  type: 'followedTarget';
  characterId: string;
  motivationSchemaId: string;
  targetEntity: string;
  minDistance: number;
  minTicks: number;
  minSeparationDistance: number;
  maxTargetDistance: number;
}

/** A command queued for execution on the next tick. */
export interface PendingCommand {
  command_id: string;
  actor_id: string;
  target_id: string | null;
}

export interface WorldCharacter {
  id: string;
  label: string;
  position: Position;
  mind_graph: MindGraph;
}

export interface WorldItem {
  id: string;
  schema_type: string;
  label: string;
  position: Position;
  abstract_type: string | null;
  owner_id: string | null;
  quantity: number;
  unit_price: number;
}

// ── Mind Graph ──

export interface MindGraph {
  character_id: string;
  nodes: Record<string, MindNode>;
  edges: Record<string, AssociationEdge>;
  conditioning_trials?: ConditioningTrial[];
  conditioning_stats?: Record<string, ConditioningStats>;
  action_episodes?: ActionEpisode[];
  consumed_action_stimuli?: ConsumedActionStimulus[];
  last_external_observation_at?: number | null;
}

export interface ActionEpisode {
  lamp_trial_id?: number;
  choice_arrival?: { item_id: string; x: number; y: number; posture: CharacterPosture } | null;
  choice_cost?: { resource_schema_id: string; before: number; after: number } | null;
  choice_inputs?: ActionStimulus[];
  social_reward_expectation?: SocialRewardExpectation | null;
  stimulus?: ActionStimulus | null;
  physical_outcome?: ActionPhysicalOutcome | null;
  action_id: string;
  action_schema_id: string;
  executed_at: number;
  contexts: ActionContext[];
  autonomous: boolean;
  need_choice?: { need: ActionContext; alternative: ActionContext | null } | null;
  reward_consumed_at?: number | null;
  social_reward_delivered_at?: number | null;
  reinforcement_dopamine_spent?: number;
  rewarded_at: number | null;
}

export interface ActionContext {
  instance_id: string;
  schema_id: string;
  value: number;
}

export interface SocialRewardExpectation {
  config: ActionCreditConfig;
  deadline: number;
  sources: ActionContext[];
  prediction: number;
  settled_at?: number | null;
  outcome?: 'delivered' | 'omitted' | null;
  reward?: number | null;
  extinction_dopamine_spent: number;
}

export interface ActionStimulus {
  observation_instance_id: string;
  observation_schema_id: string;
  emitter_id: string | null;
  group_context: string | null;
  presented_at: number;
  presentation_count: number;
}

export interface ConsumedActionStimulus {
  action_id: string;
  stimulus: ActionStimulus;
}

export interface ActionCreditConfig {
  actions: { action_schema_id: string; stimulus_schema_id: string; posture: CharacterPosture }[];
  emitter_id: string;
  group_context: string;
  max_age_ticks: number;
}

export interface ActionCreditPin {
  target_character_id: string;
  episode_index: number;
  action_id: string;
  executed_at: number;
  stimulus: ActionStimulus;
  config: ActionCreditConfig;
  reserved_at: number;
}

export type OfferedItemDecision = 'Consume' | 'Decline';
export type ActionPhysicalOutcome =
  | { type: 'PurchaseProduct'; item_id: string; seller_id: string; total_price: number; desire_schema_id: string }
  | { type: 'UsedProduct'; item_id: string; purchased_at: number; quantity_before: number; quantity_after: number }
  | { type: 'KeptGroupGesture'; group_id: string; dismissed_at: number; learned_identity_instance_id: string; social_edge_id: string; social_dopamine_spent: number }
  | { type: 'Choice' }
  | { type: 'OfferedItem'; decision: OfferedItemDecision; item_id: string; need_schema_id: string; quantity_before: number; quantity_after: number; need_before: number; need_after: number }
  | { type: 'Regurgitated'; consume_action_id: string; consumed_at: number; item_id: string; need_schema_id: string; need_before: number; need_after: number }
  | { type: 'ActorPosture'; from: CharacterPosture; to: CharacterPosture }
  | { type: 'SocialExclusion'; target_character_id: string; group_id: string; target_need_schema_id: string; from: number; to: number; learned_identity_instance_id: string; social_edge_id: string; social_dopamine_spent: number };
export type ActionPhysicalEffect =
  | { type: 'UseProduct'; item_id: string }
  | { type: 'PurchaseProduct'; item_id: string }
  | { type: 'KeepGroupGesture'; group_id: string; identity_schema_id: string; minimum_social_weight: number; minimum_need_value: number }
  | { type: 'OfferedItem'; item_id: string; decision: OfferedItemDecision; need_schema_id: string; relief: number; allow_self_visual?: boolean }
  | { type: 'Regurgitate'; consume_action_schema_id: string; need_schema_id: string; required_contexts: { schema_id: string; min_value: number }[] }
  | { type: 'ActorPosture'; posture: CharacterPosture }
  | { type: 'SocialExclusion'; group_id: string; target: 'StimulusEmitter'; target_need_schema_id: string; aggravation: number; identity_schema_id: string; minimum_social_weight: number; minimum_need_value: number };

export interface InstructionCue {
  observation_schema_ids: string[];
  emitter_id: string | null;
  group_context: string | null;
  max_age_ticks: number;
  min_value: number;
}

export interface ConditioningTrial {
  source_schema_id: string;
  target_schema_id: string;
  trained_source_schema_id: string | null;
  quiet_invalid: boolean;
  source_id: string;
  target_id: string;
  started_at: number;
  deadline: number;
  prediction: number;
  reward: number;
  responded: boolean;
}

export interface ConditioningStats {
  source_schema_id: string;
  target_schema_id: string;
  trained_source_schema_id: string | null;
  quiet_probes: number;
  paired_trials: number;
  independent_responses: number;
  omitted_rewards: number;
}

export type NodeType = 'Observation' | 'PriorInstinct' | 'Motivation' | 'Action' | 'Meme';

export interface MindNode {
  instance_id: string;
  schema_id: string;
  label: string;
  node_type: NodeType;
  value: number;
  value_velocity: number;
  strength: number;
  active: boolean;
  attended: boolean;
  suppression: number;
  created_at: number;
  ttl: number | null;
  hidden_by_default: boolean;
  thresholds: ThresholdTrigger[];
  costs: ResourceCost[];
  observation: ObservationData | null;
  prior_instinct: PriorInstinctData | null;
  motivation: MotivationData | null;
  action: ActionData | null;
  meme: MemeData | null;
  prev_value: number;
  reality_layer: number;
  is_virtual: boolean;
}

export interface ThresholdTrigger {
  trigger_id: string;
  spawn_schema_id: string;
  spawn_node_type: NodeType;
  activate_on_rising_above: number;
  deactivate_on_falling_below: number;
  managed_instance_id: string | null;
}

export interface ResourceCost {
  resource_schema_id: string;
  amount: number;
}

export interface ObservationData {
  social_reward_scale?: number;
  action_credit?: ActionCreditPin | null;
  presentation_count?: number;
  social_consumed_at?: number | null;
  modality: string | null;
  about: string | null;
  novelty_key: string | null;
  credibility: number;
  satisfaction: number;
  source: string | null;
  is_signal?: boolean;
  signal_type?: SignalType | null;
  emitter_id?: string | null;
  group_context?: string | null;
  replica_of?: string | null;
}

export type SignalType = 'Status' | 'Belonging' | 'Threat' | 'Approval' | 'Rejection' | 'Chemical';

export interface SocialNeedBinding {
  need_schema_id: string;
  relief: number;
}

export interface PriorInstinctData {
  set_point: number;
  satisfied_by_about: string[];
  brain_region: string | null;
  overridable_by_meme: boolean;
  is_mood: boolean;
  is_resource: boolean;
}

export interface MotivationData {
  goal: string | null;
  is_chained: boolean;
  chain_target: string | null;
  target_entity: string | null;
  critical_period_end: number | null;
  lookback_window_sec: number;
  imprinting?: ImprintingConfig | null;
  imprinting_evidence?: ImprintingEvidence | null;
}

export interface ImprintingConfig {
  observation_schemas: string[];
  follow_action_schema: string;
  separation_instinct_schema: string;
  follow_speed: number;
  comfort_radius: number;
}

export interface ImprintingEvidence {
  target_entity: string;
  source_id: string;
  imprinted_at: number;
  dopamine_spent: number;
  followed_distance: number;
  follow_ticks: number;
  max_separation_distance: number;
}

export interface ActionData {
  enters_layer?: boolean;
  exits_layer?: boolean;
  graph_driven?: boolean;
  lamp_trial?: boolean;
  wayside_act?: 'readSource' | 'showPatch' | 'rest' | 'repair';
  at_item?: { item_id: string; posture: CharacterPosture; offset_x?: number } | null;
  need_directed?: boolean;
  instruction_cue?: InstructionCue | null;
  physical_effect?: ActionPhysicalEffect | null;
  sub_action_schemas?: string[];
  emitted_observation_schemas?: string[];
  autonomous_need_schema_ids?: string[];
  autonomous_need_min_value?: number | null;
  innate: boolean;
  goap: boolean;
  proficiency_level: number;
  selected: boolean;
}

export interface MemeData {
  social_need_bindings?: SocialNeedBinding[];
  constituent_schemas: string[];
  binding_sites: string[];
  spread_vector: string | null;
  is_belief: boolean;
  is_identity: boolean;
  is_attention_flood: boolean;
  is_anti_meme: boolean;
  is_magic: boolean;
  overrides_instinct: string[];
  conflict_resolution: string | null;
  group_id: string | null;
  reinforced_by: string[];
  resilience: number;
  flood_node_count: number | null;
  flood_drain_rate_per_tick: number | null;
  anti_meme_target_pattern: string | null;
}

// ── Edges ──

export interface AssociationEdge {
  edge_id: string;
  source_instance_id: string;
  target_instance_id: string;
  polarity: 'Excitatory' | 'Inhibitory';
  weight: number;
  learnable: boolean;
  decay_rate_per_tick: number;
  learn_type: string;
  evidence: Evidence;
}

export interface Evidence {
  social_dopamine_spent?: number;
  co_occurrence_count: number;
  last_co_occurred_at: number;
  window_sec: number;
}

// ── Commands ──

export interface CommandDef {
  command_id: string;
  label: string;
  hotkey: string | null;
  targeting: 'RequiresTarget' | 'NoTarget' | 'OptionalTarget';
  preconditions: Precondition[];
  effect_templates: CommandEffect[];
}

export type Precondition =
  | { GroupNotDismissed: { group_id: string } }
  | { ObjectiveComplete: { objective_id: string } }
  | { ActorIs: { character_ids: string[] } }
  | { TargetIs: { character_ids: string[] } }
  | 'TargetIsNotActor'
  | { EnvHasItem: { item_schema_id: string } }
  | { TargetHasNode: { schema_id: string } }
  | { TargetNodeActive: { schema_id: string } }
  | { TargetActionSelected: { schema_id: string } }
  | { TargetActionExecuted: { schema_id: string } }
  | { TargetNodeValue: { schema_id: string; op: string; threshold: number } }
  | { ActorResource: { resource_schema_id: string; op: string; threshold: number } }
  | { IsVirtualContext: { value: boolean } };

export type CommandEffect =
  | { AdvertiseProduct: { item_id: string; meme: MemeData } }
  | { OpenFactory: { item_id: string } }
  | { ProduceBatch: { item_id: string } }
  | { DismissGroup: { group_id: string } }
  | { EraseBoardPiece: { action_schema_id: string } }
  | 'EnterLayer' | 'ExitLayer' | 'ObserveLayer' | 'CompareLayers' | 'EarnLayerReward' | 'SatisfyLayerNeed'
  | 'ApplyMemoryDrug' | 'AnchorCurrentRoom' | 'RecallRoomWithWitness' | 'ObserveCurrentRoom'
  | { SpawnObservation: { schema_id: string; modality: string; about: string; ttl: number; strength: number; social_reward_scale?: number; signal_type?: SignalType | null; group_context?: string | null; action_credit?: ActionCreditConfig | null; target_character_id: string | null } }
  | { ModifyNodeValue: { schema_id: string; delta: number; target_character_id: string | null } }
  | { ConsumeResource: { resource_schema_id: string; amount: number; target_character_id: string | null } }
  | { ReinforceEdge: { source_schema_id: string; target_schema_id: string; delta: number; character_id: string | null } }
  | { WeakenEdge: { source_schema_id: string; target_schema_id: string; delta: number; character_id: string | null } }
  | { InjectMeme: { meme_schema_id: string; target_character_id: string | null; meme: MemeData } }
  | { DeleteNode: { schema_id: string; target_character_id: string | null } }
  | { ModifyResourceRegen: { resource_schema_id: string; new_regen_rate: number; target_character_id: string | null } }
  | { MoveCharacter: { delta_x: number; delta_y: number; target_character_id: string | null } }
  | { SetVirtualContext: { value: boolean } }
  | { SetAssetPrice: { item_id: string; unit_price: number } }
  | { TransformItem: { from_item_id: string; to_item_id: string } }
  | { TradeAsset: { item_id: string; buyer_id: string; seller_id: string; quantity: number } };

// ── Events ──
// Rust tagged enum serialized by serde: {"VariantName": {fields}}

export type WorldEvent =
  | { GroupDismissed: { actor_id: string; group_id: string; dismissed_at: number } }
  | { GroupGestureKept: { character_id: string; group_id: string } }
  | { LayeredWorldChanged: { actor_id: string; context_id: string; depth: number; kind: string; fact: LayerMigrationReceipt | LayerObservation | LayerTransition | LayerComparison | LayerNeedReceipt | { actor_id: string; target_id: string; body_position: Position; health_before: number; health_after: number } | { context_id: string; quantity: number; physical_need_relief: number } | null } }
  | { RoomMemoryChanged: { observer_id: string; room_id: string | null; variant_id?: string | null; drug_ticks_remaining?: number | null; kind: string; tick: number } }
  | { NodeSpawned: { character_id: string; instance_id: string; schema_id: string; node_type: string } }
  | { NodeDespawned: { character_id: string; instance_id: string } }
  | { NodeValueChanged: { character_id: string; instance_id: string; old_value: number; new_value: number } }
  | { NodeActivated: { character_id: string; instance_id: string } }
  | { NodeDeactivated: { character_id: string; instance_id: string } }
  | { NodeAttentionChanged: { character_id: string; instance_id: string; attended: boolean } }
  | { NodeSuppressionChanged: { character_id: string; instance_id: string; suppression: number } }
  | { ActionSelected: { character_id: string; instance_id: string } }
  | { ActionExecuted: { character_id: string; instance_id: string; executed_at: number; autonomous: boolean } }
  | { CharacterMoved: { character_id: string; from_x: number; from_y: number; to_x: number; to_y: number } }
  | { SocialGroupUpdated: { group_id: string; member_count: number; cohesion: number; consensus_action: string | null } }
  | { AssetPriceChanged: { item_id: string; old_price: number; new_price: number } }
  | { AssetTraded: { item_id: string; seller_id: string; buyer_id: string; quantity: number; total_price: number } }
  | { AssetTradeRejected: { item_id: string; buyer_id: string; reason: string } }
  | { EdgeCreated: { character_id: string; edge_id: string; source_id: string; target_id: string; weight: number } }
  | { EdgeWeightChanged: { character_id: string; edge_id: string; old_weight: number; new_weight: number } }
  | { LearningUpdated: { character_id: string; edge_id: string; source_id: string; target_id: string; reward: number; prediction: number; prediction_error: number; dopamine_spent: number; old_weight: number; new_weight: number; phase: 'created' | 'reinforced' | 'extinguished' } }
  | { EdgeRemoved: { character_id: string; edge_id: string } }
  | { ResourceConsumed: { character_id: string; resource_schema_id: string; amount: number; remaining: number } }
  | { CommandExecuted: { actor_id: string; command_id: string; target_id: string | null } }
  | { CommandRejected: { actor_id: string; command_id: string; target_id: string | null; reason: string } }
  | { NodeDeletionResisted: { character_id: string; instance_id: string; remaining_resilience: number } }
  | { SoundEmitted: { source_entity_id: string; about: string; modality: string } }
  | { FoodPresented: { source_entity_id: string; about: string } }
  | { ThresholdCrossed: { character_id: string; instance_id: string; trigger_id: string; direction: string } }
  | { VirtualContextChanged: { value: boolean; depth: number } }
  | { ObjectiveCompleted: { objective_id: string; label: string } }
  | { LevelWon: { level_id: string; tick: number } }
  | { LevelLost: { level_id: string; tick: number; reason: string } }
  | { TickCompleted: { tick: number } };

// ── Save / Load ──

export interface SaveMeta {
  slot: string;
  level_id: string;
  tick: number;
  timestamp: string;
}

/** Helper: get the event type name */
export function eventType(e: WorldEvent): string {
  return Object.keys(e)[0];
}

/** Helper: get the event payload */
export function eventPayload(e: WorldEvent): Record<string, unknown> {
  return Object.values(e)[0] as Record<string, unknown>;
}
