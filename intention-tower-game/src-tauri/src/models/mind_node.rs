use serde::{Deserialize, Serialize};

// ── Enums ──

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum NodeType {
    Observation,
    PriorInstinct,
    Motivation,
    Action,
    Meme,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Modality {
    Visual,
    Auditory,
    Olfactory,
    Gustatory,
    Tactile,
    Interoceptive,
    Chemical,
    Social,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ObservationSource {
    Environment,
    Body,
    Virtual,
    Implant,
    Chemical,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BrainRegion {
    Brainstem,
    Hypothalamus,
    Limbic,
    #[serde(rename = "PFC")]
    Pfc,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Valence {
    Positive,
    Negative,
    Neutral,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SpreadVector {
    Language,
    Visual,
    Auditory,
    DirectInjection,
    Chemical,
    Magic,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConflictResolution {
    BeliefWins,
    InstinctWins,
    StressDependent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Polarity {
    Excitatory,
    Inhibitory,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LearnType {
    Classical,
    Operant,
    Imprinting,
    Social,
    DirectInjection,
    MemeInfection,
    InnerCut,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SignalType {
    Status,
    Belonging,
    Threat,
    Approval,
    Rejection,
    Chemical,
}

// ── Threshold ──

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThresholdTrigger {
    pub trigger_id: String,
    pub spawn_schema_id: String,
    pub spawn_node_type: NodeType,
    pub activate_on_rising_above: f64,
    pub deactivate_on_falling_below: f64,
    /// Runtime: ID of the spawned instance, if currently active.
    pub managed_instance_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThresholdModifier {
    pub target_schema_id: String,
    pub affects_field: String, // "activateOnRisingAbove" | "deactivateOnFallingBelow"
    pub delta: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceCost {
    #[serde(alias = "resourceSchemaId")]
    pub resource_schema_id: String,
    pub amount: f64,
}

// ── Observation fields ──

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ObservationData {
    #[serde(default = "default_social_reward_scale", alias = "socialRewardScale")]
    pub social_reward_scale: f64,
    /// Number of distinct presentation ticks of this persistent percept.
    /// Passive simulation ticks are not exposures; old saves default to zero.
    #[serde(default)]
    pub presentation_count: u32,
    /// Tick of the last consumed social presentation, persisted across saves.
    #[serde(default)]
    pub social_consumed_at: Option<u64>,
    /// Immutable causal receipt, absent on legacy and ungated observations.
    #[serde(default)]
    pub action_credit: Option<super::mind_graph::ActionCreditPin>,
    pub modality: Option<Modality>,
    pub about: Option<String>,
    pub novelty_key: Option<String>,
    pub credibility: f64,
    pub satisfaction: f64,
    pub source: Option<ObservationSource>,
    pub is_signal: bool,
    pub signal_type: Option<SignalType>,
    pub emitter_id: Option<String>,
    pub group_context: Option<String>,
    pub replica_of: Option<String>,
}

pub fn default_social_reward_scale() -> f64 {
    1.0
}

impl Default for ObservationData {
    fn default() -> Self {
        Self {
            social_reward_scale: 1.0,
            presentation_count: 0,
            social_consumed_at: None,
            action_credit: None,
            modality: None,
            about: None,
            novelty_key: None,
            credibility: 0.0,
            satisfaction: 0.0,
            source: None,
            is_signal: false,
            signal_type: None,
            emitter_id: None,
            group_context: None,
            replica_of: None,
        }
    }
}

// ── PriorInstinct fields ──

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PriorInstinctData {
    pub set_point: f64,
    pub satisfied_by_about: Vec<String>,
    pub brain_region: Option<BrainRegion>,
    pub overridable_by_meme: bool,
    pub threshold_modifiers: Vec<ThresholdModifier>,
    pub is_mood: bool,
    pub valence: Option<Valence>,
    pub arousal: Option<f64>,
    pub is_resource: bool,
}

// ── Motivation fields ──

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MotivationData {
    pub spawned_by: Option<String>,
    pub lookback_window_sec: f64,
    pub goal: Option<String>,
    pub is_chained: bool,
    pub chain_target: Option<String>,
    pub target_entity: Option<String>,
    pub critical_period_end: Option<u64>,
    pub is_persistent: bool,
    pub suppressed_by: Vec<String>,
    /// Opt-in sensory and motor contract; unrelated motivations are unchanged.
    #[serde(default)]
    pub imprinting: Option<ImprintingConfig>,
    /// Only real acquisition and actual movement create evidence.
    #[serde(default)]
    pub imprinting_evidence: Option<ImprintingEvidence>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImprintingConfig {
    #[serde(alias = "observationSchemas")]
    pub observation_schemas: Vec<String>,
    #[serde(alias = "followActionSchema")]
    pub follow_action_schema: String,
    #[serde(alias = "separationInstinctSchema")]
    pub separation_instinct_schema: String,
    #[serde(alias = "followSpeed")]
    pub follow_speed: f64,
    #[serde(alias = "comfortRadius")]
    pub comfort_radius: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImprintingEvidence {
    pub target_entity: String,
    pub source_id: String,
    pub imprinted_at: u64,
    pub dopamine_spent: f64,
    pub followed_distance: f64,
    pub follow_ticks: u32,
    pub max_separation_distance: f64,
}

// ── Action fields ──

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ActionData {
    #[serde(default, skip_serializing_if = "Option::is_none", alias="waysideAct")]
    pub wayside_act: Option<super::wayside::Act>,
    #[serde(default, alias = "lampTrial")]
    pub lamp_trial: bool,
    #[serde(default, skip_serializing_if = "Option::is_none", alias = "atItem")]
    pub at_item: Option<ChoiceDestination>,
    /// A cue opens a choice, but current incoming graph relations determine
    /// its value. Alternative actions share and settle the same presentation.
    #[serde(default, alias = "graphDriven")]
    pub graph_driven: bool,
    #[serde(default, alias = "entersLayer")]
    pub enters_layer: bool,
    #[serde(default, alias = "exitsLayer")]
    pub exits_layer: bool,
    /// Use autonomous_need_schema_ids for reward attribution and competing
    /// need-directed choices as well as historical autonomy evidence.
    #[serde(default, alias = "needDirected")]
    pub need_directed: bool,
    #[serde(default, alias = "instructionCue")]
    pub instruction_cue: Option<InstructionCue>,
    #[serde(default, alias = "physicalEffect")]
    pub physical_effect: Option<ActionPhysicalEffect>,
    pub innate: bool,
    pub goap: bool,
    pub sub_action_schemas: Vec<String>,
    /// Observable sensory consequences produced once per execution episode.
    #[serde(default)]
    pub emitted_observation_schemas: Vec<String>,
    /// Optional authored restriction on which learned need can prove autonomy.
    #[serde(default)]
    pub autonomous_need_schema_ids: Vec<String>,
    #[serde(default)]
    pub autonomous_need_min_value: Option<f64>,
    pub proficiency_level: f64,
    /// Per-tick winner chosen by ActionSelectionSystem. Eligibility remains in
    /// MindNode.active, so losing one tick never removes an action forever.
    #[serde(default)]
    pub selected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ChoiceDestination {
    #[serde(default, alias = "offsetX")]
    pub offset_x: f64,
    #[serde(alias = "itemId")]
    pub item_id: String,
    pub posture: super::scene::CharacterPosture,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstructionCue {
    #[serde(alias = "observationSchemaIds")]
    pub observation_schema_ids: Vec<String>,
    #[serde(default, alias = "emitterId")]
    pub emitter_id: Option<String>,
    #[serde(default, alias = "groupContext")]
    pub group_context: Option<String>,
    #[serde(alias = "maxAgeTicks")]
    pub max_age_ticks: u64,
    #[serde(alias = "minValue")]
    pub min_value: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum ActionPhysicalEffect {
    UseProduct {
        #[serde(alias = "itemId")]
        item_id: String,
    },
    PurchaseProduct {
        #[serde(alias = "itemId")]
        item_id: String,
    },
    KeepGroupGesture {
        #[serde(alias = "groupId")]
        group_id: String,
        #[serde(alias = "identitySchemaId")]
        identity_schema_id: String,
        #[serde(alias = "minimumSocialWeight")]
        minimum_social_weight: f64,
        #[serde(alias = "minimumNeedValue")]
        minimum_need_value: f64,
    },
    Regurgitate {
        #[serde(alias = "consumeActionSchemaId")]
        consume_action_schema_id: String,
        #[serde(alias = "needSchemaId")]
        need_schema_id: String,
        #[serde(alias = "requiredContexts")]
        required_contexts: Vec<NodeRequirement>,
    },
    OfferedItem {
        #[serde(default, alias = "allowSelfVisual")]
        allow_self_visual: bool,
        #[serde(alias = "itemId")]
        item_id: String,
        decision: OfferedItemDecision,
        #[serde(alias = "needSchemaId")]
        need_schema_id: String,
        relief: f64,
    },
    SocialExclusion {
        #[serde(alias = "groupId")]
        group_id: String,
        target: SocialExclusionTarget,
        #[serde(alias = "targetNeedSchemaId")]
        target_need_schema_id: String,
        aggravation: f64,
        #[serde(alias = "identitySchemaId")]
        identity_schema_id: String,
        #[serde(alias = "minimumSocialWeight")]
        minimum_social_weight: f64,
        #[serde(alias = "minimumNeedValue")]
        minimum_need_value: f64,
    },
    ActorPosture {
        posture: super::scene::CharacterPosture,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeRequirement {
    #[serde(alias = "schemaId")]
    pub schema_id: String,
    #[serde(alias = "minValue")]
    pub min_value: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OfferedItemDecision {
    Consume,
    Decline,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum SocialExclusionTarget {
    StimulusEmitter,
}

// ── Meme fields ──

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MemeData {
    /// Authored needs relieved (or aggravated) by this group's social signals.
    #[serde(default)]
    pub social_need_bindings: Vec<SocialNeedBinding>,
    pub constituent_schemas: Vec<String>,
    pub binding_sites: Vec<String>,
    pub spread_vector: Option<SpreadVector>,
    pub is_magic: bool,
    pub is_belief: bool,
    pub overrides_instinct: Vec<String>,
    pub conflict_resolution: Option<ConflictResolution>,
    pub is_identity: bool,
    pub group_id: Option<String>,
    pub reinforced_by: Vec<String>,
    pub is_attention_flood: bool,
    pub flood_node_count: Option<u32>,
    pub flood_drain_rate_per_tick: Option<f64>,
    pub is_anti_meme: bool,
    pub anti_meme_target_pattern: Option<String>,
    /// How hard it is to remove this meme once installed (0.0 = trivial, 1.0 = thought-seal)
    /// Key for: 水是有毒的（思想钢印）, 信仰与意识形态
    pub resilience: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SocialNeedBinding {
    #[serde(alias = "needSchemaId")]
    pub need_schema_id: String,
    pub relief: f64,
}

// ── MindNode ──

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MindNode {
    pub instance_id: String,
    pub schema_id: String,
    pub label: String, // i18n key
    pub node_type: NodeType,
    pub value: f64,
    pub value_velocity: f64,
    pub strength: f64,
    pub active: bool,
    /// Recomputed by AttentionAllocationSystem. Unlike `active`, this is a
    /// transient working-memory budget decision and can recover next tick.
    #[serde(default = "default_attended")]
    pub attended: bool,
    /// Recomputed conflict pressure. This modifies effective strength without
    /// destructively eroding the authored/learned base strength.
    #[serde(default)]
    pub suppression: f64,
    pub created_at: u64,
    pub ttl: Option<u64>,
    pub hidden_by_default: bool,
    pub thresholds: Vec<ThresholdTrigger>,
    pub costs: Vec<ResourceCost>,

    // Type-specific data (only one should be populated)
    pub observation: Option<ObservationData>,
    pub prior_instinct: Option<PriorInstinctData>,
    pub motivation: Option<MotivationData>,
    pub action: Option<ActionData>,
    pub meme: Option<MemeData>,

    // Runtime tracking
    /// Previous tick's value, for threshold crossing detection
    pub prev_value: f64,
    /// 0 = base reality, 1+ = nested virtual context depth.
    /// Key for: 触发网瘾, 赛博梦中梦, 网瘾少年, 幻境挣扎
    pub reality_layer: u8,
    /// If true, this node was spawned in a virtual context (visual distinction)
    pub is_virtual: bool,
}

const fn default_attended() -> bool {
    true
}

impl MindNode {
    pub fn is_resource(&self) -> bool {
        self.prior_instinct
            .as_ref()
            .is_some_and(|pi| pi.is_resource)
    }

    pub fn is_mood(&self) -> bool {
        self.prior_instinct.as_ref().is_some_and(|pi| pi.is_mood)
    }

    pub fn effective_strength(&self) -> f64 {
        self.strength * (1.0 - self.suppression.clamp(0.0, 1.0))
    }
}

// ── AssociationEdge ──

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Evidence {
    /// Actual dopamine paid for positive Social strengthening only. Rejection
    /// payments and legacy/preseeded associations never establish belonging.
    #[serde(default)]
    pub social_dopamine_spent: f64,
    pub co_occurrence_count: u32,
    pub last_co_occurred_at: u64,
    pub window_sec: f64,
}

impl Default for Evidence {
    fn default() -> Self {
        Self {
            social_dopamine_spent: 0.0,
            co_occurrence_count: 0,
            last_co_occurred_at: 0,
            window_sec: 10.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssociationEdge {
    pub edge_id: String,
    pub source_instance_id: String,
    pub target_instance_id: String,
    pub polarity: Polarity,
    pub weight: f64,
    pub learnable: bool,
    pub decay_rate_per_tick: f64,
    pub learn_type: LearnType,
    pub evidence: Evidence,
}
