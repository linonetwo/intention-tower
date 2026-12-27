use crate::models::commands::*;
use crate::models::economy::{EconomyAsset, EconomyState, FactoryMarket};
use crate::models::mind_graph::MindGraph;
use crate::models::mind_node::*;
use crate::models::progress::{FailureRule, LevelCondition, LevelProgress, ObjectiveState};
use crate::models::world_state::{Position, WorldCharacter, WorldItem, WorldState};
use serde::Deserialize;

/// Errors during level loading
#[derive(Debug)]
pub enum LoadError {
    Io(std::io::Error),
    Json(serde_json::Error),
    NotFound(String),
    InvalidCommand(String),
    InvalidAction(String),
    InvalidMarket(String),
}

impl std::fmt::Display for LoadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            LoadError::Io(e) => write!(f, "IO error: {}", e),
            LoadError::Json(e) => write!(f, "JSON parse error: {}", e),
            LoadError::NotFound(s) => write!(f, "Not found: {}", s),
            LoadError::InvalidCommand(s) => write!(f, "Invalid command: {}", s),
            LoadError::InvalidAction(s) => write!(f, "Invalid action: {}", s),
            LoadError::InvalidMarket(s) => write!(f, "Invalid market: {}", s),
        }
    }
}

// ── JSON-LD Intermediate Representations ──

#[derive(Deserialize, Debug)]
struct LevelJson {
    #[serde(rename = "lampLab")]
    lamp_lab: Option<crate::models::lamp_lab::LabConfig>,
    #[serde(rename = "marketProducts", default)]
    market_products: Vec<MarketProductJson>,
    #[serde(rename = "openingBalances")]
    opening_balances: Option<std::collections::HashMap<String, f64>>,
    #[serde(rename = "@id")]
    id: String,
    label: Option<String>,
    comment: Option<String>,
    characters: Vec<CharacterJson>,
    items: Option<Vec<ItemJson>>,
    #[serde(rename = "initialMode")]
    initial_mode: Option<String>,
    objectives: Option<Vec<String>>,
    #[serde(rename = "objectiveRules", default)]
    objective_rules: Vec<ObjectiveRuleJson>,
    #[serde(rename = "failureRules", default)]
    failure_rules: Vec<FailureRuleJson>,
    #[serde(rename = "defaultActorId")]
    default_actor_id: Option<String>,
    #[serde(rename = "defaultTargetId")]
    default_target_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MarketProductJson {
    refill: Option<crate::models::economy::RefillStall>,
    item_id: String,
    factory_id: String,
    desire_schema_id: String,
    min_demanders: u32,
    opening_cost: f64,
    batch_cost: f64,
    batch_size: u32,
}

#[derive(Deserialize, Debug)]
struct ObjectiveRuleJson {
    #[serde(rename = "objectiveId")]
    objective_id: String,
    label: String,
    #[serde(default = "default_true")]
    required: bool,
    condition: LevelCondition,
}

#[derive(Deserialize, Debug)]
struct FailureRuleJson {
    #[serde(rename = "ruleId")]
    rule_id: String,
    label: String,
    condition: LevelCondition,
    #[serde(rename = "onlyIfNotWon", default)]
    only_if_not_won: bool,
}

const fn default_true() -> bool {
    true
}

#[derive(Deserialize, Debug)]
struct CharacterJson {
    #[serde(rename = "@id")]
    id: String,
    #[serde(rename = "@type")]
    _type: Option<String>,
    label: Option<String>,
    position: Option<PositionJson>,
    #[serde(rename = "mindGraphRef")]
    mind_graph_ref: Option<String>,
}

#[derive(Deserialize, Debug)]
struct ItemJson {
    #[serde(rename = "@id")]
    id: String,
    #[serde(
        rename = "@type",
        deserialize_with = "deserialize_string_or_array",
        default
    )]
    type_: Option<String>,
    label: Option<String>,
    position: Option<PositionJson>,
    #[serde(rename = "it:abstractType")]
    abstract_type: Option<String>,
    #[serde(rename = "ownerId")]
    owner_id: Option<String>,
    quantity: Option<f64>,
    #[serde(rename = "unitPrice")]
    unit_price: Option<f64>,
}

/// Deserialize a field that may be a single string or an array of strings.
/// If array, joins them with ", ".
fn deserialize_string_or_array<'de, D>(deserializer: D) -> Result<Option<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    use serde::de;

    struct StringOrArray;
    impl<'de> de::Visitor<'de> for StringOrArray {
        type Value = Option<String>;

        fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
            formatter.write_str("a string or an array of strings")
        }

        fn visit_str<E: de::Error>(self, v: &str) -> Result<Self::Value, E> {
            Ok(Some(v.to_string()))
        }

        fn visit_string<E: de::Error>(self, v: String) -> Result<Self::Value, E> {
            Ok(Some(v))
        }

        fn visit_seq<A: de::SeqAccess<'de>>(self, mut seq: A) -> Result<Self::Value, A::Error> {
            let mut parts = Vec::new();
            while let Some(s) = seq.next_element::<String>()? {
                parts.push(s);
            }
            if parts.is_empty() {
                Ok(None)
            } else {
                Ok(Some(parts.join(", ")))
            }
        }

        fn visit_none<E: de::Error>(self) -> Result<Self::Value, E> {
            Ok(None)
        }

        fn visit_unit<E: de::Error>(self) -> Result<Self::Value, E> {
            Ok(None)
        }
    }

    deserializer.deserialize_any(StringOrArray)
}

#[derive(Deserialize, Debug)]
struct PositionJson {
    x: f64,
    y: f64,
}

#[derive(Deserialize, Debug)]
struct MindGraphJson {
    #[serde(rename = "belongsToCharacter")]
    _belongs_to_character: Option<String>,
    nodes: Vec<NodeJson>,
    edges: Option<Vec<EdgeJson>>,
}

#[derive(Deserialize, Debug)]
struct NodeJson {
    #[serde(default)]
    costs: Vec<ResourceCost>,
    #[serde(rename = "instanceId")]
    instance_id: String,
    #[serde(rename = "schemaId")]
    schema_id: String,
    #[serde(rename = "nodeType")]
    node_type: String,
    value: Option<f64>,
    #[serde(rename = "valueVelocity")]
    value_velocity: Option<f64>,
    strength: Option<f64>,
    active: Option<bool>,
    thresholds: Option<Vec<ThresholdJson>>,
    label: Option<String>,
    ttl: Option<u64>,
    #[serde(rename = "hiddenByDefault")]
    hidden_by_default: Option<bool>,
    #[serde(rename = "realityLayer")]
    reality_layer: Option<u8>,
    #[serde(rename = "isVirtual")]
    is_virtual: Option<bool>,

    // Type-specific fields
    #[serde(rename = "it:priorInstinct")]
    prior_instinct: Option<PriorInstinctJson>,
    #[serde(rename = "it:action")]
    action: Option<ActionJson>,
    #[serde(rename = "it:observation")]
    observation: Option<ObservationJson>,
    #[serde(rename = "it:motivation")]
    motivation: Option<MotivationJson>,
    #[serde(rename = "it:meme")]
    meme: Option<MemeJson>,
}

#[derive(Deserialize, Debug)]
struct ThresholdJson {
    #[serde(rename = "triggerId")]
    trigger_id: String,
    #[serde(rename = "spawnSchemaId")]
    spawn_schema_id: String,
    #[serde(rename = "spawnNodeType")]
    spawn_node_type: String,
    #[serde(rename = "activateOnRisingAbove")]
    activate_on_rising_above: f64,
    #[serde(rename = "deactivateOnFallingBelow")]
    deactivate_on_falling_below: f64,
}

#[derive(Deserialize, Debug)]
struct PriorInstinctJson {
    #[serde(rename = "setPoint")]
    set_point: Option<f64>,
    #[serde(rename = "brainRegion")]
    brain_region: Option<String>,
    #[serde(rename = "satisfiedByAbout")]
    satisfied_by_about: Option<Vec<String>>,
    #[serde(rename = "overridableByMeme")]
    overridable_by_meme: Option<bool>,
    #[serde(rename = "isResource")]
    is_resource: Option<bool>,
    #[serde(rename = "isMood")]
    is_mood: Option<bool>,
}

#[derive(Deserialize, Debug)]
struct ActionJson {
    #[serde(rename = "lampTrial", default)]
    lamp_trial: bool,
    #[serde(rename = "atItem")]
    at_item: Option<ChoiceDestination>,
    #[serde(rename = "exitsLayer", default)]
    exits_layer: bool,
    #[serde(rename = "entersLayer", default)]
    enters_layer: bool,
    #[serde(rename = "graphDriven", default)]
    graph_driven: bool,
    #[serde(rename = "needDirected", default)]
    need_directed: bool,
    #[serde(rename = "instructionCue")]
    instruction_cue: Option<InstructionCue>,
    #[serde(rename = "physicalEffect")]
    physical_effect: Option<ActionPhysicalEffect>,
    innate: Option<bool>,
    #[serde(default)]
    silent: bool,
    goap: Option<bool>,
    #[serde(rename = "proficiencyLevel")]
    proficiency_level: Option<f64>,
    #[serde(rename = "subActionSchemas", default)]
    sub_action_schemas: Vec<String>,
    #[serde(rename = "emittedObservationSchemas", default)]
    emitted_observation_schemas: Vec<String>,
    #[serde(rename = "autonomousNeedSchemaIds", default)]
    autonomous_need_schema_ids: Vec<String>,
    #[serde(rename = "autonomousNeedMinValue")]
    autonomous_need_min_value: Option<f64>,
}

#[derive(Deserialize, Debug)]
struct ObservationJson {
    modality: Option<String>,
    about: Option<String>,
    #[serde(rename = "noveltyKey")]
    novelty_key: Option<String>,
    credibility: Option<f64>,
    satisfaction: Option<f64>,
    source: Option<String>,
}

#[derive(Deserialize, Debug)]
struct MotivationJson {
    #[serde(rename = "lookbackWindowSec")]
    lookback_window_sec: Option<f64>,
    goal: Option<String>,
    #[serde(rename = "isChained")]
    is_chained: Option<bool>,
    #[serde(rename = "chainTarget")]
    chain_target: Option<String>,
    #[serde(rename = "targetEntity")]
    target_entity: Option<String>,
    #[serde(rename = "criticalPeriodEnd")]
    critical_period_end: Option<u64>,
    imprinting: Option<ImprintingConfig>,
}

#[derive(Deserialize, Debug)]
struct MemeJson {
    #[serde(rename = "socialNeedBindings", default)]
    social_need_bindings: Vec<SocialNeedBinding>,
    #[serde(rename = "bindingSites")]
    binding_sites: Option<Vec<String>>,
    #[serde(rename = "isBelief")]
    is_belief: Option<bool>,
    #[serde(rename = "isIdentity")]
    is_identity: Option<bool>,
    #[serde(rename = "isAttentionFlood")]
    is_attention_flood: Option<bool>,
    #[serde(rename = "isAntiMeme")]
    is_anti_meme: Option<bool>,
    #[serde(rename = "isMagic")]
    is_magic: Option<bool>,
    #[serde(rename = "overridesInstinct")]
    overrides_instinct: Option<Vec<String>>,
    #[serde(rename = "groupId")]
    group_id: Option<String>,
    #[serde(rename = "conflictResolution")]
    conflict_resolution: Option<String>,
    resilience: Option<f64>,
    #[serde(rename = "floodNodeCount")]
    flood_node_count: Option<u32>,
    #[serde(rename = "floodDrainRatePerTick")]
    flood_drain_rate_per_tick: Option<f64>,
    #[serde(rename = "antiMemeTargetPattern")]
    anti_meme_target_pattern: Option<String>,
}

#[derive(Deserialize, Debug)]
struct EdgeJson {
    #[serde(rename = "edgeId")]
    edge_id: String,
    #[serde(rename = "sourceInstanceId")]
    source_instance_id: String,
    #[serde(rename = "targetInstanceId")]
    target_instance_id: String,
    polarity: String,
    weight: f64,
    learnable: Option<bool>,
    #[serde(rename = "decayRatePerTick")]
    decay_rate_per_tick: Option<f64>,
    #[serde(rename = "learnType")]
    learn_type: Option<String>,
    evidence: Option<EvidenceJson>,
}

#[derive(Deserialize, Debug)]
struct EvidenceJson {
    #[serde(rename = "coOccurrenceCount")]
    co_occurrence_count: Option<u32>,
    #[serde(rename = "lastCoOccurredAt")]
    last_co_occurred_at: Option<u64>,
    #[serde(rename = "windowSec")]
    window_sec: Option<f64>,
}

#[derive(Deserialize, Debug)]
struct CommandsJson {
    commands: Vec<serde_json::Value>,
}

#[derive(Deserialize, Debug)]
struct CommandDefJson {
    #[serde(rename = "itemId")]
    item_id: Option<String>,
    #[serde(rename = "commandId")]
    command_id: String,
    label: Option<String>,
    hotkey: Option<String>,
    targeting: Option<String>,
    preconditions: Option<Vec<PreconditionJson>>,
    effects: Vec<EffectJson>,
}

#[derive(Deserialize, Debug)]
struct PreconditionJson {
    #[serde(rename = "groupId")]
    group_id: Option<String>,
    #[serde(rename = "objectiveId")]
    objective_id: Option<String>,
    #[serde(rename = "type")]
    type_: String,
    #[serde(rename = "characterIds")]
    character_ids: Option<Vec<String>>,
    #[serde(rename = "itemSchemaId")]
    item_schema_id: Option<String>,
    #[serde(rename = "schemaId")]
    schema_id: Option<String>,
    #[serde(rename = "resourceSchemaId")]
    resource_schema_id: Option<String>,
    op: Option<String>,
    threshold: Option<f64>,
    value: Option<bool>,
}

#[derive(Deserialize, Debug)]
struct EffectJson {
    plate: Option<crate::models::lamp_lab::Plate>,
    #[serde(rename = "groupId")]
    group_id: Option<String>,
    #[serde(rename = "fromItemId")]
    from_item_id: Option<String>,
    #[serde(rename = "toItemId")]
    to_item_id: Option<String>,
    #[serde(default, alias = "socialRewardScale")]
    social_reward_scale: Option<f64>,
    #[serde(rename = "type")]
    type_: String,
    #[serde(rename = "schemaId")]
    schema_id: Option<String>,
    modality: Option<String>,
    about: Option<String>,
    ttl: Option<u64>,
    strength: Option<f64>,
    #[serde(rename = "signalType")]
    signal_type: Option<SignalType>,
    #[serde(rename = "groupContext")]
    group_context: Option<String>,
    #[serde(rename = "actionCredit")]
    action_credit: Option<crate::models::commands::ActionCreditConfig>,
    delta: Option<f64>,
    #[serde(rename = "deltaX")]
    delta_x: Option<f64>,
    #[serde(rename = "deltaY")]
    delta_y: Option<f64>,
    #[serde(rename = "targetCharacterId")]
    target_character_id: Option<String>,
    #[serde(rename = "resourceSchemaId")]
    resource_schema_id: Option<String>,
    amount: Option<f64>,
    #[serde(rename = "sourceSchemaId")]
    source_schema_id: Option<String>,
    #[serde(rename = "targetSchemaId")]
    target_schema_id: Option<String>,
    #[serde(rename = "characterId")]
    character_id: Option<String>,
    #[serde(rename = "memeSchemaId")]
    meme_schema_id: Option<String>,
    meme: Option<MemeJson>,
    #[serde(rename = "newRegenRate")]
    new_regen_rate: Option<f64>,
    value: Option<bool>,
    #[serde(rename = "itemId")]
    item_id: Option<String>,
    #[serde(rename = "unitPrice")]
    unit_price: Option<f64>,
    #[serde(rename = "buyerId")]
    buyer_id: Option<String>,
    #[serde(rename = "sellerId")]
    seller_id: Option<String>,
    quantity: Option<f64>,
}

// ── Loading Implementation ──

/// Load a level from Tauri's asset resolver (bundled assets).
#[cfg(feature = "desktop")]
pub fn load_level_from_assets(
    level_id: &str,
    app: &tauri::AppHandle,
) -> Result<WorldState, LoadError> {
    use tauri::Manager;

    let base_path = app
        .path()
        .resource_dir()
        .map_err(|_| LoadError::NotFound("Could not find resource directory".to_string()))?;
    let level_dir = base_path.join("assets").join("levels").join(level_id);

    let level_path = level_dir.join("level.jsonld");
    let level_text = std::fs::read_to_string(&level_path).map_err(LoadError::Io)?;

    let level_json: LevelJson = serde_json::from_str(&level_text).map_err(LoadError::Json)?;

    let mut world = WorldState::new(42);

    // Load characters
    for char_json in &level_json.characters {
        let pos = char_json.position.as_ref();
        let char_id = extract_local_id(&char_json.id);

        // Load mind graph if referenced
        let mind_graph = if let Some(ref mg_ref) = char_json.mind_graph_ref {
            // Derive filename from mindGraphRef: extract last segment + ".jsonld"
            let mg_local = extract_local_id(mg_ref);
            let mg_filename = format!("{}.jsonld", mg_local);
            let mg_path = level_dir.join(&mg_filename);
            if mg_path.exists() {
                let mg_text = std::fs::read_to_string(&mg_path).map_err(LoadError::Io)?;
                let mg_json: MindGraphJson =
                    serde_json::from_str(&mg_text).map_err(LoadError::Json)?;
                parse_mind_graph(&char_id, &mg_json)?
            } else {
                // Fallback: try {char_id}-mind.jsonld for backwards compatibility
                let fallback_filename = format!("{}-mind.jsonld", char_id);
                let fallback_path = level_dir.join(&fallback_filename);
                if fallback_path.exists() {
                    let mg_text = std::fs::read_to_string(&fallback_path).map_err(LoadError::Io)?;
                    let mg_json: MindGraphJson =
                        serde_json::from_str(&mg_text).map_err(LoadError::Json)?;
                    parse_mind_graph(&char_id, &mg_json)?
                } else {
                    MindGraph::new(char_id.clone())
                }
            }
        } else {
            MindGraph::new(char_id.clone())
        };

        let character = WorldCharacter {
            id: char_id.clone(),
            label: char_json.label.clone().unwrap_or_default(),
            position: Position {
                x: pos.map_or(0.0, |p| p.x),
                y: pos.map_or(0.0, |p| p.y),
            },
            mind_graph,
        };
        world.characters.insert(char_id, character);
    }

    // Load items
    if let Some(items) = &level_json.items {
        for item_json in items {
            let item_id = extract_local_id(&item_json.id);
            let pos = item_json.position.as_ref();
            let item = WorldItem {
                id: item_id.clone(),
                schema_type: item_json.type_.clone().unwrap_or_default(),
                label: item_json.label.clone().unwrap_or_default(),
                position: Position {
                    x: pos.map_or(0.0, |p| p.x),
                    y: pos.map_or(0.0, |p| p.y),
                },
                abstract_type: item_json.abstract_type.clone(),
                owner_id: item_json.owner_id.as_deref().map(extract_local_id),
                quantity: item_json.quantity.unwrap_or(0.0).max(0.0),
                unit_price: item_json.unit_price.unwrap_or(1.0).max(0.0),
            };
            world.items.insert(item_id, item);
        }
    }

    // Load commands
    let commands_path = level_dir.join("commands.jsonld");
    if commands_path.exists() {
        let cmd_text = std::fs::read_to_string(&commands_path).map_err(LoadError::Io)?;
        let cmd_json: CommandsJson = serde_json::from_str(&cmd_text).map_err(LoadError::Json)?;
        world.command_defs = parse_command_defs(&cmd_json)?;
    }

    apply_level_metadata(&mut world, &level_json)?;
    crate::scene_loader::load_scene_from_path(&mut world, &level_dir)?;

    Ok(world)
}

/// Load a level from a filesystem path (for testing without Tauri runtime).
pub fn load_level_from_path(level_dir: &std::path::Path) -> Result<WorldState, LoadError> {
    let level_path = level_dir.join("level.jsonld");
    let level_text = std::fs::read_to_string(&level_path).map_err(LoadError::Io)?;
    let level_json: LevelJson = serde_json::from_str(&level_text).map_err(LoadError::Json)?;

    let mut world = WorldState::new(42);

    for char_json in &level_json.characters {
        let pos = char_json.position.as_ref();
        let char_id = extract_local_id(&char_json.id);

        let mind_graph = if let Some(ref mg_ref) = char_json.mind_graph_ref {
            let mg_local = extract_local_id(mg_ref);
            let mg_filename = format!("{}.jsonld", mg_local);
            let mg_path = level_dir.join(&mg_filename);
            if mg_path.exists() {
                let mg_text = std::fs::read_to_string(&mg_path).map_err(LoadError::Io)?;
                let mg_json: MindGraphJson =
                    serde_json::from_str(&mg_text).map_err(LoadError::Json)?;
                parse_mind_graph(&char_id, &mg_json)?
            } else {
                let fallback_filename = format!("{}-mind.jsonld", char_id);
                let fallback_path = level_dir.join(&fallback_filename);
                if fallback_path.exists() {
                    let mg_text = std::fs::read_to_string(&fallback_path).map_err(LoadError::Io)?;
                    let mg_json: MindGraphJson =
                        serde_json::from_str(&mg_text).map_err(LoadError::Json)?;
                    parse_mind_graph(&char_id, &mg_json)?
                } else {
                    MindGraph::new(char_id.clone())
                }
            }
        } else {
            MindGraph::new(char_id.clone())
        };

        let character = WorldCharacter {
            id: char_id.clone(),
            label: char_json.label.clone().unwrap_or_default(),
            position: Position {
                x: pos.map_or(0.0, |p| p.x),
                y: pos.map_or(0.0, |p| p.y),
            },
            mind_graph,
        };
        world.characters.insert(char_id, character);
    }

    if let Some(items) = &level_json.items {
        for item_json in items {
            let item_id = extract_local_id(&item_json.id);
            let pos = item_json.position.as_ref();
            let item = WorldItem {
                id: item_id.clone(),
                schema_type: item_json.type_.clone().unwrap_or_default(),
                label: item_json.label.clone().unwrap_or_default(),
                position: Position {
                    x: pos.map_or(0.0, |p| p.x),
                    y: pos.map_or(0.0, |p| p.y),
                },
                abstract_type: item_json.abstract_type.clone(),
                owner_id: item_json.owner_id.as_deref().map(extract_local_id),
                quantity: item_json.quantity.unwrap_or(0.0).max(0.0),
                unit_price: item_json.unit_price.unwrap_or(1.0).max(0.0),
            };
            world.items.insert(item_id, item);
        }
    }

    let commands_path = level_dir.join("commands.jsonld");
    if commands_path.exists() {
        let cmd_text = std::fs::read_to_string(&commands_path).map_err(LoadError::Io)?;
        let cmd_json: CommandsJson = serde_json::from_str(&cmd_text).map_err(LoadError::Json)?;
        world.command_defs = parse_command_defs(&cmd_json)?;
    }

    apply_level_metadata(&mut world, &level_json)?;
    crate::scene_loader::load_scene_from_path(&mut world, level_dir)?;

    Ok(world)
}

// ── Parse Helpers ──

fn validate_conditions(level: &LevelJson, world: &WorldState) -> Result<(), LoadError> {
    fn valid(condition: &LevelCondition, world: &WorldState) -> bool {
        match condition {
            LevelCondition::LampEvidence { .. } => world.lamp_lab.is_some(),
            LevelCondition::InformedChoice(rule) => rule.valid_for(world),
            LevelCondition::MarketDemand { item_id, min_buyers } => !item_id.trim().is_empty() && *min_buyers > 0,
            LevelCondition::FactoryProduction { item_id, min_units } => !item_id.trim().is_empty() && *min_units > 0,
            LevelCondition::MarketProfit { item_id, distinct_buyers, min_profit } =>
                !item_id.trim().is_empty() && *distinct_buyers > 0 && min_profit.is_finite() && *min_profit > 0.0,
            LevelCondition::TicksAfterGroupDismissal { group_id, min_ticks } =>
                !group_id.trim().is_empty() && *min_ticks > 0,
            LevelCondition::KeptGroupGesture { character_id, group_id, action_schema_id } =>
                [character_id, group_id, action_schema_id].iter().all(|id| !id.trim().is_empty()),
            LevelCondition::StableActionChoice { character_id, stimulus_schema_id, initial_action_schema_id, chosen_action_schema_id, min_count } =>
                *min_count > 0 && initial_action_schema_id != chosen_action_schema_id
                    && [character_id, stimulus_schema_id, initial_action_schema_id, chosen_action_schema_id]
                        .iter().all(|id| !id.trim().is_empty()),
            LevelCondition::Not { condition } => valid(condition, world),
            LevelCondition::ItemQuantity { item_id, value, .. } => !item_id.trim().is_empty() && value.is_finite(),
            LevelCondition::OfferedItemDecision { character_id, item_id, need_schema_id, after_item_id, after_decision, .. } =>
                [character_id, item_id, need_schema_id].iter().all(|id| !id.trim().is_empty())
                    && after_item_id.as_ref().is_none_or(|id| !id.trim().is_empty() && after_decision.is_some()),
            LevelCondition::ActionEpisodes {
                social_exclusion: Some(filter),
                ..
            } => {
                filter.min_increase.is_finite()
                    && (0.0..=1.0).contains(&filter.min_increase)
                    && [
                        &filter.target_character_id,
                        &filter.group_id,
                        &filter.target_need_schema_id,
                    ]
                    .iter()
                    .all(|s| s.as_ref().is_none_or(|v| !v.trim().is_empty()))
            }
            LevelCondition::All { conditions } | LevelCondition::Any { conditions } => {
                conditions.iter().all(|c| valid(c, world))
            }
            _ => true,
        }
    }
    for (id, condition) in level.objective_rules.iter().map(|r| (&r.objective_id, &r.condition))
        .chain(level.failure_rules.iter().map(|r| (&r.rule_id, &r.condition))) {
        if !valid(condition, world) {
            return Err(LoadError::InvalidAction(format!("objective/failure rule '{id}' has invalid condition: {condition:?}")));
        }
    }
    Ok(())
}

fn extract_local_id(full_id: &str) -> String {
    // "it:entity/dog" → "dog", "it:level/pavlov/dog-mind" → "dog-mind"
    full_id.rsplit('/').next().unwrap_or(full_id).to_string()
}

fn apply_level_metadata(world: &mut WorldState, level: &LevelJson) -> Result<(), LoadError> {
    crate::models::lamp_lab::initialize(world, level.lamp_lab.as_ref()).map_err(LoadError::InvalidAction)?;
    for command in &world.command_defs {
        if let Some(id) = &command.item_id {
            if !world.items.contains_key(id) {
                return Err(LoadError::InvalidCommand(format!("{} references missing tool {id}", command.command_id)));
            }
        }
        if command.effect_templates.iter().any(|e| matches!(e, CommandEffect::SetLampPlate { .. }))
            && (world.lamp_lab.is_none() || command.targeting != TargetingMode::NoTarget) {
            return Err(LoadError::InvalidCommand(format!("{} requires a lampLab and NoTarget fitting", command.command_id)));
        }
    }
    validate_conditions(level, world)?;
    world.level_id = extract_local_id(&level.id);
    world.level_label = level.label.clone().unwrap_or_default();
    world.level_description = level.comment.clone().unwrap_or_default();
    world.initial_mode = level
        .initial_mode
        .clone()
        .unwrap_or_else(|| "observe".to_string());

    let ordered_character_ids: Vec<String> = level
        .characters
        .iter()
        .map(|character| extract_local_id(&character.id))
        .collect();
    world.default_actor_id = level
        .default_actor_id
        .as_deref()
        .map(extract_local_id)
        .or_else(|| ordered_character_ids.first().cloned());
    world.default_target_id = level
        .default_target_id
        .as_deref()
        .map(extract_local_id)
        .or_else(|| ordered_character_ids.get(1).cloned())
        .or_else(|| ordered_character_ids.first().cloned());

    let objectives = if level.objective_rules.is_empty() {
        // Backward-compatible migration: every legacy objective is associated with
        // the command in the same position. Content can opt into richer predicates
        // by declaring objectiveRules in level.jsonld.
        level
            .objectives
            .clone()
            .unwrap_or_default()
            .into_iter()
            .enumerate()
            .filter_map(|(index, label)| {
                let command = world
                    .command_defs
                    .get(index)
                    .or_else(|| world.command_defs.last())?;
                Some(ObjectiveState {
                    objective_id: format!("objective-{}", index),
                    label,
                    condition: LevelCondition::CommandUsed {
                        command_id: command.command_id.clone(),
                        min_count: 1,
                        distinct_targets: 0,
                    },
                    required: true,
                    completed: false,
                    completed_at_tick: None,
                })
            })
            .collect()
    } else {
        level
            .objective_rules
            .iter()
            .map(|rule| ObjectiveState {
                objective_id: rule.objective_id.clone(),
                label: rule.label.clone(),
                condition: rule.condition.clone(),
                required: rule.required,
                completed: false,
                completed_at_tick: None,
            })
            .collect()
    };

    world.progress = LevelProgress {
        objectives,
        failure_rules: level
            .failure_rules
            .iter()
            .map(|rule| FailureRule {
                rule_id: rule.rule_id.clone(),
                label: rule.label.clone(),
                condition: rule.condition.clone(),
                only_if_not_won: rule.only_if_not_won,
            })
            .collect(),
        ..LevelProgress::default()
    };
    initialize_economy(world, level)
}

fn initialize_economy(world: &mut WorldState, level: &LevelJson) -> Result<(), LoadError> {
    let mut economy = EconomyState::default();
    economy.accounts = match &level.opening_balances {
        Some(balances) if balances.len() == world.characters.len()
            && balances.iter().all(|(id, cash)| world.characters.contains_key(id) && cash.is_finite() && *cash >= 0.0)
            => balances.clone(),
        None if level.market_products.is_empty() => world.characters.keys().map(|id| (id.clone(), 100.0)).collect(),
        _ => return Err(LoadError::InvalidMarket("openingBalances must specify a finite nonnegative balance for every character".into())),
    };
    for character_id in world.characters.keys() {
        economy.holdings.entry(character_id.clone()).or_default();
    }
    for config in &level.market_products {
        let authored = level.items.iter().flatten().find(|i| extract_local_id(&i.id) == config.item_id);
        let valid_opening = if let Some(stall) = &config.refill {
            config.min_demanders == 0 && config.opening_cost == 0. && world.items.contains_key(&stall.sign_id)
                && !stall.brand_schema_id.is_empty() && !stall.opening_schema_id.is_empty() && stall.opening_schema_id != config.desire_schema_id
                && stall.shuttered_at.is_none() && stall.last_opening.is_none() && stall.ad_lit_until.is_none()
        } else { config.min_demanders >= 2 && config.opening_cost.is_finite() && config.opening_cost > 0. };
        if !authored.is_some_and(|i| i.quantity == Some(0.0) && i.unit_price.is_some_and(|p| p.is_finite() && p > 0.0))
            || !world.items.get(&config.item_id).and_then(|i| i.owner_id.as_ref()).is_some_and(|id| world.characters.contains_key(id))
            || config.factory_id == config.item_id || !world.items.contains_key(&config.factory_id)
            || config.desire_schema_id.trim().is_empty() || !valid_opening
            || config.batch_size == 0 || !(config.batch_cost.is_finite() && config.batch_cost > 0.)
            || economy.markets.contains_key(&config.item_id)
        {
            return Err(LoadError::InvalidMarket(format!("{} needs an owned zero-stock product, posted price, factory, and positive production terms", config.item_id)));
        }
        economy.markets.insert(config.item_id.clone(), FactoryMarket {
            factory_id: config.factory_id.clone(), desire_schema_id: config.desire_schema_id.clone(),
            min_demanders: config.min_demanders, opening_cost: config.opening_cost,
            batch_size: config.batch_size, batch_cost: config.batch_cost,
            refill: config.refill.clone(), opened: config.refill.is_some(), units_produced: 0, costs_incurred: 0.0,
        });
    }
    for character in world.characters.values() {
        for node in character.mind_graph.nodes.values() {
            let Some(action) = &node.action else { continue; };
            if let Some(ActionPhysicalEffect::UseProduct {item_id} | ActionPhysicalEffect::PurchaseProduct {item_id}) = &action.physical_effect {
                let first_use = matches!(action.physical_effect, Some(ActionPhysicalEffect::UseProduct {..}));
                let refill = economy.markets.get(item_id).is_some_and(|m| m.refill.is_some());
                if !economy.markets.contains_key(item_id) || node.node_type != NodeType::Action || action.innate || action.instruction_cue.is_some()
                    || (first_use && !refill) || (refill && !action.at_item.as_ref().is_some_and(|d| first_use || d.item_id == *item_id)) {
                    return Err(LoadError::InvalidAction(format!("{} needs a voluntary uncued market motor (grounded for refills)", node.instance_id)));
                }
            }
        }
    }
    for command in &world.command_defs {
        for effect in &command.effect_templates {
            let valid = match effect {
                CommandEffect::OpenRefillCounter {item_id} | CommandEffect::ShutterAd {item_id} =>
                    command.targeting == TargetingMode::NoTarget && economy.markets.get(item_id).is_some_and(|m| m.refill.is_some()),
                CommandEffect::AdvertiseProduct { item_id, .. } | CommandEffect::OpenFactory { item_id }
                | CommandEffect::ProduceBatch { item_id } => economy.markets.contains_key(item_id) && command.targeting == TargetingMode::NoTarget,
                CommandEffect::TradeAsset { item_id, .. } => !economy.markets.contains_key(item_id),
                _ => true,
            };
            if !valid {
                return Err(LoadError::InvalidCommand(format!("{} has incompatible market effect or targeting", command.command_id)));
            }
        }
    }
    for item in world.items.values() {
        if item.quantity <= 0.0 && !economy.markets.contains_key(&item.id) {
            continue;
        }
        economy.assets.insert(
            item.id.clone(),
            EconomyAsset {
                item_id: item.id.clone(),
                owner_id: item.owner_id.clone(),
                supply: item.quantity,
                unit_price: item.unit_price,
                demand: 0.0,
            },
        );
        if let Some(owner_id) = &item.owner_id {
            *economy
                .holdings
                .entry(owner_id.clone())
                .or_default()
                .entry(item.id.clone())
                .or_default() += item.quantity;
        }
    }
    world.economy = economy;
    Ok(())
}

fn parse_node_type(s: &str) -> NodeType {
    match s {
        "Observation" => NodeType::Observation,
        "PriorInstinct" => NodeType::PriorInstinct,
        "Motivation" => NodeType::Motivation,
        "Action" => NodeType::Action,
        "Meme" => NodeType::Meme,
        _ => NodeType::Observation,
    }
}

fn parse_modality(s: &str) -> Modality {
    match s {
        "Visual" => Modality::Visual,
        "Auditory" => Modality::Auditory,
        "Olfactory" => Modality::Olfactory,
        "Gustatory" => Modality::Gustatory,
        "Tactile" => Modality::Tactile,
        "Interoceptive" => Modality::Interoceptive,
        "Chemical" => Modality::Chemical,
        "Social" => Modality::Social,
        _ => Modality::Visual,
    }
}

fn parse_polarity(s: &str) -> Polarity {
    match s {
        "Inhibitory" => Polarity::Inhibitory,
        _ => Polarity::Excitatory,
    }
}

fn parse_learn_type(s: &str) -> LearnType {
    match s {
        "Classical" => LearnType::Classical,
        "Operant" => LearnType::Operant,
        "Imprinting" => LearnType::Imprinting,
        "Social" => LearnType::Social,
        "DirectInjection" => LearnType::DirectInjection,
        "MemeInfection" => LearnType::MemeInfection,
        "InnerCut" => LearnType::InnerCut,
        _ => LearnType::Classical,
    }
}

fn parse_brain_region(s: &str) -> BrainRegion {
    match s {
        "Brainstem" => BrainRegion::Brainstem,
        "Hypothalamus" => BrainRegion::Hypothalamus,
        "Limbic" => BrainRegion::Limbic,
        "PFC" => BrainRegion::Pfc,
        _ => BrainRegion::Limbic,
    }
}

fn parse_conflict_resolution(s: &str) -> Option<ConflictResolution> {
    match s {
        "BeliefWins" => Some(ConflictResolution::BeliefWins),
        "InstinctWins" => Some(ConflictResolution::InstinctWins),
        "StressDependent" => Some(ConflictResolution::StressDependent),
        _ => None,
    }
}

fn parse_observation_source(s: &str) -> ObservationSource {
    match s {
        "Environment" => ObservationSource::Environment,
        "Body" => ObservationSource::Body,
        "Virtual" => ObservationSource::Virtual,
        "Implant" => ObservationSource::Implant,
        "Chemical" => ObservationSource::Chemical,
        _ => ObservationSource::Environment,
    }
}

fn parse_mind_graph(char_id: &str, mg: &MindGraphJson) -> Result<MindGraph, LoadError> {
    let mut graph = MindGraph::new(char_id.to_string());

    for node_json in &mg.nodes {
        if node_json.action.as_ref().is_some_and(|a| ((a.enters_layer || a.exits_layer) && !a.graph_driven)
            || (a.enters_layer && a.exits_layer)) {
            return Err(LoadError::InvalidAction(format!(
                "character '{}', node '{}': a layer choice requires graphDriven and exactly one transition direction",
                char_id, node_json.instance_id)));
        }
        if node_json.action.as_ref().is_some_and(|a| a.graph_driven
            && (a.instruction_cue.is_none() || a.physical_effect.is_some() || a.innate == Some(true))) {
            return Err(LoadError::InvalidAction(format!(
                "character '{}', node '{}': graphDriven requires a voluntary cue-gated action without another physical effect",
                char_id, node_json.instance_id)));
        }
        if let Some(action) = &node_json.action {
            if let Some(ActionPhysicalEffect::KeepGroupGesture {
                group_id, identity_schema_id, minimum_social_weight, minimum_need_value
            }) = &action.physical_effect {
                if action.instruction_cue.is_some() || action.innate == Some(true)
                    || group_id.trim().is_empty() || identity_schema_id.trim().is_empty()
                    || [*minimum_social_weight, *minimum_need_value].iter()
                        .any(|v| !(0.0 < *v && *v <= 1.0))
                {
                    return Err(LoadError::InvalidAction(format!(
                        "character '{char_id}', node '{}': invalid uncued voluntary KeepGroupGesture",
                        node_json.instance_id)));
                }
            }
        }
        if let Some(ActionPhysicalEffect::SocialExclusion {
            group_id,
            target_need_schema_id,
            identity_schema_id,
            aggravation,
            minimum_social_weight,
            minimum_need_value,
            ..
        }) = node_json
            .action
            .as_ref()
            .and_then(|a| a.physical_effect.as_ref())
        {
            let cue = node_json
                .action
                .as_ref()
                .and_then(|a| a.instruction_cue.as_ref());
            if [group_id, target_need_schema_id, identity_schema_id]
                .iter()
                .any(|s| s.trim().is_empty())
                || [aggravation, minimum_social_weight, minimum_need_value]
                    .iter()
                    .any(|v| !v.is_finite() || !(0.0..=1.0).contains(*v))
                || *aggravation <= 0.0
                || *minimum_social_weight <= 0.0
                || *minimum_need_value <= 0.0
                || cue.is_none()
                || cue.is_some_and(|c| {
                    c.group_context.as_ref().is_some_and(|g| g != group_id)
                        || c.emitter_id
                            .as_ref()
                            .is_some_and(|e| e.trim().is_empty() || e == char_id)
                })
            {
                return Err(LoadError::InvalidAction(format!("character '{}', node '{}': invalid SocialExclusion config or incompatible instructionCue", char_id, node_json.instance_id)));
            }
        }
        if let Some(cue) = node_json
            .action
            .as_ref()
            .and_then(|action| action.instruction_cue.as_ref())
        {
            if cue.observation_schema_ids.is_empty()
                || cue
                    .observation_schema_ids
                    .iter()
                    .any(|schema| schema.trim().is_empty())
                || cue.max_age_ticks == 0
                || !cue.min_value.is_finite()
                || !(0.0..=1.0).contains(&cue.min_value)
            {
                return Err(LoadError::InvalidAction(format!(
                    "character '{}', node '{}': instructionCue requires nonempty observationSchemaIds, positive maxAgeTicks and finite minValue in [0,1]",
                    char_id, node_json.instance_id
                )));
            }
        }
        let node_type = parse_node_type(&node_json.node_type);

        let thresholds: Vec<ThresholdTrigger> = node_json
            .thresholds
            .as_ref()
            .map(|ts| {
                ts.iter()
                    .map(|t| ThresholdTrigger {
                        trigger_id: t.trigger_id.clone(),
                        spawn_schema_id: t.spawn_schema_id.clone(),
                        spawn_node_type: parse_node_type(&t.spawn_node_type),
                        activate_on_rising_above: t.activate_on_rising_above,
                        deactivate_on_falling_below: t.deactivate_on_falling_below,
                        managed_instance_id: None,
                    })
                    .collect()
            })
            .unwrap_or_default();

        let prior_instinct = node_json
            .prior_instinct
            .as_ref()
            .map(|pi| PriorInstinctData {
                set_point: pi.set_point.unwrap_or(0.0),
                satisfied_by_about: pi.satisfied_by_about.clone().unwrap_or_default(),
                brain_region: pi.brain_region.as_deref().map(parse_brain_region),
                overridable_by_meme: pi.overridable_by_meme.unwrap_or(false),
                threshold_modifiers: Vec::new(),
                is_mood: pi.is_mood.unwrap_or(false),
                valence: None,
                arousal: None,
                is_resource: pi.is_resource.unwrap_or(false),
            });

        let action = node_json.action.as_ref().map(|a| ActionData {
            lamp_trial: a.lamp_trial,
            at_item: a.at_item.clone(),
            exits_layer: a.exits_layer,
            enters_layer: a.enters_layer,
            graph_driven: a.graph_driven,
            need_directed: a.need_directed,
            instruction_cue: a.instruction_cue.clone(),
            physical_effect: a.physical_effect.clone(),
            innate: a.innate.unwrap_or(false),
            silent: a.silent,
            goap: a.goap.unwrap_or(false),
            sub_action_schemas: a.sub_action_schemas.clone(),
            emitted_observation_schemas: a.emitted_observation_schemas.clone(),
            autonomous_need_schema_ids: a.autonomous_need_schema_ids.clone(),
            autonomous_need_min_value: a.autonomous_need_min_value,
            proficiency_level: a.proficiency_level.unwrap_or(0.0),
            selected: false,
        });

        let observation = node_json.observation.as_ref().map(|o| ObservationData {
            modality: o.modality.as_deref().map(parse_modality),
            about: o.about.clone(),
            novelty_key: o.novelty_key.clone(),
            credibility: o.credibility.unwrap_or(1.0),
            satisfaction: o.satisfaction.unwrap_or(0.0),
            source: o.source.as_deref().map(parse_observation_source),
            ..Default::default()
        });

        let motivation = node_json.motivation.as_ref().map(|m| MotivationData {
            spawned_by: None,
            lookback_window_sec: m.lookback_window_sec.unwrap_or(10.0),
            goal: m.goal.clone(),
            is_chained: m.is_chained.unwrap_or(false),
            chain_target: m.chain_target.clone(),
            target_entity: m.target_entity.clone(),
            critical_period_end: m.critical_period_end,
            is_persistent: false,
            suppressed_by: Vec::new(),
            imprinting: m.imprinting.clone(),
            imprinting_evidence: None,
        });

        let meme = node_json.meme.as_ref().map(parse_meme_data);

        let value = node_json.value.unwrap_or(0.0);
        let node = MindNode {
            instance_id: node_json.instance_id.clone(),
            schema_id: node_json.schema_id.clone(),
            label: node_json
                .label
                .clone()
                .unwrap_or_else(|| node_json.schema_id.clone()),
            node_type,
            value,
            value_velocity: node_json.value_velocity.unwrap_or(0.0),
            strength: node_json.strength.unwrap_or(0.5),
            active: node_json.active.unwrap_or(true),
            attended: true,
            suppression: 0.0,
            created_at: 0,
            ttl: node_json.ttl,
            hidden_by_default: node_json.hidden_by_default.unwrap_or(false),
            thresholds,
            costs: node_json.costs.clone(),
            observation,
            prior_instinct,
            motivation,
            action,
            meme,
            prev_value: value,
            reality_layer: node_json.reality_layer.unwrap_or(0),
            is_virtual: node_json.is_virtual.unwrap_or(false),
        };

        graph.add_node(node);
    }

    // Load edges
    if let Some(edges) = &mg.edges {
        for edge_json in edges {
            let edge = AssociationEdge {
                edge_id: edge_json.edge_id.clone(),
                source_instance_id: edge_json.source_instance_id.clone(),
                target_instance_id: edge_json.target_instance_id.clone(),
                polarity: parse_polarity(&edge_json.polarity),
                weight: edge_json.weight,
                learnable: edge_json.learnable.unwrap_or(false),
                decay_rate_per_tick: edge_json.decay_rate_per_tick.unwrap_or(0.0),
                learn_type: edge_json
                    .learn_type
                    .as_deref()
                    .map(parse_learn_type)
                    .unwrap_or(LearnType::Classical),
                evidence: Evidence {
                    social_dopamine_spent: 0.0,
                    co_occurrence_count: edge_json
                        .evidence
                        .as_ref()
                        .and_then(|e| e.co_occurrence_count)
                        .unwrap_or(0),
                    last_co_occurred_at: edge_json
                        .evidence
                        .as_ref()
                        .and_then(|e| e.last_co_occurred_at)
                        .unwrap_or(0),
                    window_sec: edge_json
                        .evidence
                        .as_ref()
                        .and_then(|e| e.window_sec)
                        .unwrap_or(10.0),
                },
            };
            graph.add_edge(edge);
        }
    }

    for node in graph.nodes.values() {
        if node.action.as_ref().is_some_and(|a| a.at_item.is_some()
            && (node.node_type != NodeType::Action || (!a.graph_driven && !matches!(a.physical_effect,
                Some(ActionPhysicalEffect::PurchaseProduct {..} | ActionPhysicalEffect::UseProduct {..}))) || a.enters_layer || a.exits_layer)) {
            return Err(LoadError::InvalidAction(format!("character '{char_id}', node '{}': atItem needs a non-transition graph-driven choice", node.instance_id)));
        }
        if !node.costs.is_empty() && !(node.node_type == NodeType::Action
            && node.action.as_ref().is_some_and(|a| a.graph_driven && !a.enters_layer && !a.exits_layer)
            && matches!(node.costs.as_slice(), [c] if c.amount > 0.0 && c.amount <= 1.0
                && graph.find_by_schema(&c.resource_schema_id).is_some_and(MindNode::is_resource))) {
            return Err(LoadError::InvalidAction(format!(
                "character '{char_id}', node '{}': costs requires one positive personal resource cost <= 1 on a non-transition graph-driven choice",
                node.instance_id)));
        }
        let Some(action) = node.action.as_ref().filter(|a| a.need_directed) else { continue; };
        if action.autonomous_need_schema_ids.is_empty()
            || action.autonomous_need_schema_ids.iter().any(|schema|
                graph.find_by_schema(schema).is_none_or(|need| {
                    need.prior_instinct.as_ref().is_none_or(|data|
                        data.is_resource || data.is_mood || data.satisfied_by_about.is_empty())
                }))
            || action.autonomous_need_min_value.is_some_and(|value|
                !value.is_finite() || !(0.0..=1.0).contains(&value))
        {
            return Err(LoadError::InvalidAction(format!(
                "character '{}', node '{}': needDirected requires rewardable non-resource non-mood autonomousNeedSchemaIds and a finite minimum in [0,1]",
                char_id, node.instance_id)));
        }
    }
    Ok(graph)
}

fn parse_command_defs(cmd_json: &CommandsJson) -> Result<Vec<CommandDef>, LoadError> {
    let mut ids = std::collections::HashSet::new();
    cmd_json
        .commands
        .iter()
        .map(|raw| {
            let id = raw
                .get("commandId")
                .and_then(serde_json::Value::as_str)
                .unwrap_or("<missing commandId>");
            let invalid = |reason: String| {
                LoadError::InvalidCommand(format!("commandId '{}': {}", id, reason))
            };
            let cd: CommandDefJson =
                serde_json::from_value(raw.clone()).map_err(|error| invalid(error.to_string()))?;
            if cd.command_id.is_empty() || !ids.insert(cd.command_id.clone()) {
                return Err(invalid("empty or duplicate commandId".into()));
            }
            if cd.effects.is_empty() {
                return Err(invalid("effects must not be empty".into()));
            }
            let preconditions = cd
                .preconditions
                .as_ref()
                .map(|pres| {
                    pres.iter()
                        .map(|pre| {
                            parse_precondition(pre).ok_or_else(|| {
                                invalid(format!(
                                    "unknown or incomplete precondition '{}'",
                                    pre.type_
                                ))
                            })
                        })
                        .collect::<Result<Vec<_>, _>>()
                })
                .transpose()?
                .unwrap_or_default();

            let effect_templates = cd
                .effects
                .iter()
                .map(|effect| {
                    parse_effect(effect).ok_or_else(|| {
                        invalid(format!("unknown or incomplete effect '{}'", effect.type_))
                    })
                })
                .collect::<Result<Vec<_>, _>>()?;

            let targeting = match cd.targeting.as_deref() {
                Some("RequiresTarget") => TargetingMode::RequiresTarget,
                Some("NoTarget") => TargetingMode::NoTarget,
                Some("OptionalTarget") => TargetingMode::OptionalTarget,
                None => TargetingMode::NoTarget,
                Some(other) => return Err(invalid(format!("unknown targeting '{}'", other))),
            };

            Ok(CommandDef {
                item_id: cd.item_id.as_deref().map(extract_local_id),
                command_id: cd.command_id.clone(),
                label: cd.label.clone().unwrap_or_default(),
                hotkey: cd.hotkey.clone(),
                targeting,
                preconditions,
                effect_templates,
            })
        })
        .collect()
}

fn parse_precondition(p: &PreconditionJson) -> Option<Precondition> {
    match p.type_.as_str() {
        "GroupNotDismissed" => Some(Precondition::GroupNotDismissed {
            group_id: p.group_id.clone().filter(|id| !id.trim().is_empty())?,
        }),
        "ActorIs" | "TargetIs" => {
            let character_ids = p.character_ids.clone()?;
            if character_ids.is_empty() || character_ids.iter().any(|id| id.is_empty()) {
                return None;
            }
            Some(if p.type_ == "ActorIs" {
                Precondition::ActorIs { character_ids }
            } else {
                Precondition::TargetIs { character_ids }
            })
        }
        "ObjectiveComplete" => Some(Precondition::ObjectiveComplete {
            objective_id: p.objective_id.clone().filter(|id| !id.trim().is_empty())?,
        }),
        "TargetIsNotActor" => Some(Precondition::TargetIsNotActor),
        "EnvHasItem" => Some(Precondition::EnvHasItem {
            item_schema_id: p.item_schema_id.clone()?,
        }),
        "TargetHasNode" => Some(Precondition::TargetHasNode {
            schema_id: p.schema_id.clone()?,
        }),
        "TargetNodeActive" => Some(Precondition::TargetNodeActive {
            schema_id: p.schema_id.clone()?,
        }),
        "TargetActionSelected" => Some(Precondition::TargetActionSelected {
            schema_id: p.schema_id.clone()?,
        }),
        "TargetActionExecuted" => Some(Precondition::TargetActionExecuted {
            schema_id: p.schema_id.clone()?,
        }),
        "TargetNodeValue" => Some(Precondition::TargetNodeValue {
            schema_id: p.schema_id.clone()?,
            op: parse_compare_op(p.op.as_deref()?)?,
            threshold: p.threshold?,
        }),
        "ActorResource" => Some(Precondition::ActorResource {
            resource_schema_id: p.resource_schema_id.clone()?,
            op: parse_compare_op(p.op.as_deref()?)?,
            threshold: p.threshold?,
        }),
        "IsVirtualContext" => Some(Precondition::IsVirtualContext { value: p.value? }),
        _ => None,
    }
}

fn parse_compare_op(s: &str) -> Option<CompareOp> {
    Some(match s {
        "GT" => CompareOp::GT,
        "LT" => CompareOp::LT,
        "GTE" => CompareOp::GTE,
        "LTE" => CompareOp::LTE,
        "EQ" => CompareOp::EQ,
        _ => return None,
    })
}

fn parse_effect(e: &EffectJson) -> Option<CommandEffect> {
    if e.social_reward_scale
        .is_some_and(|v| !v.is_finite() || !(0.0..=1.0).contains(&v))
    {
        return None;
    }
    if let Some(config) = &e.action_credit {
        if e.type_ != "SpawnObservation"
            || e.modality.as_deref() != Some("Social")
            || !matches!(
                e.signal_type,
                Some(SignalType::Approval | SignalType::Belonging)
            )
            || e.group_context.as_deref() != Some(config.group_context.as_str())
            || !config.valid()
        {
            return None;
        }
    }
    match e.type_.as_str() {
        "DismissGroup" => Some(CommandEffect::DismissGroup {
            group_id: e.group_id.clone().filter(|id| !id.trim().is_empty())?,
        }),
        "SetLampPlate" => Some(CommandEffect::SetLampPlate { plate: e.plate? }),
        "ShutterAd" => Some(CommandEffect::ShutterAd { item_id: extract_local_id(e.item_id.as_deref()?) }),
        "OpenRefillCounter" => Some(CommandEffect::OpenRefillCounter { item_id: extract_local_id(e.item_id.as_deref()?) }),
        "EraseBoardPiece" => Some(CommandEffect::EraseBoardPiece { action_schema_id: e.schema_id.clone()? }),
        "EnterLayer" => Some(CommandEffect::EnterLayer),
        "ExitLayer" => Some(CommandEffect::ExitLayer),
        "ObserveLayer" => Some(CommandEffect::ObserveLayer),
        "CompareLayers" => Some(CommandEffect::CompareLayers),
        "EarnLayerReward" => Some(CommandEffect::EarnLayerReward),
        "SatisfyLayerNeed" => Some(CommandEffect::SatisfyLayerNeed),
        "ApplyMemoryDrug" => Some(CommandEffect::ApplyMemoryDrug),
        "AnchorCurrentRoom" => Some(CommandEffect::AnchorCurrentRoom),
        "RecallRoomWithWitness" => Some(CommandEffect::RecallRoomWithWitness),
        "ObserveCurrentRoom" => Some(CommandEffect::ObserveCurrentRoom),
        "SpawnObservation" => Some(CommandEffect::SpawnObservation {
            schema_id: e.schema_id.clone()?,
            modality: match e.modality.as_deref()? {
                "Visual" | "Auditory" | "Olfactory" | "Gustatory" | "Tactile" | "Interoceptive"
                | "Chemical" | "Social" => parse_modality(e.modality.as_deref()?),
                _ => return None,
            },
            about: e.about.clone()?,
            ttl: e.ttl?,
            strength: e.strength?,
            social_reward_scale: e.social_reward_scale.unwrap_or(1.0),
            signal_type: e.signal_type,
            group_context: e.group_context.clone(),
            action_credit: e.action_credit.clone(),
            target_character_id: e.target_character_id.clone(),
        }),
        "ModifyNodeValue" => Some(CommandEffect::ModifyNodeValue {
            schema_id: e.schema_id.clone()?,
            delta: e.delta?,
            target_character_id: e.target_character_id.clone(),
        }),
        "ConsumeResource" => Some(CommandEffect::ConsumeResource {
            resource_schema_id: e.resource_schema_id.clone()?,
            amount: e.amount?,
            target_character_id: e.target_character_id.clone(),
        }),
        "ReinforceEdge" => Some(CommandEffect::ReinforceEdge {
            source_schema_id: e.source_schema_id.clone()?,
            target_schema_id: e.target_schema_id.clone()?,
            delta: e.delta?,
            character_id: e.character_id.clone(),
        }),
        "WeakenEdge" => Some(CommandEffect::WeakenEdge {
            source_schema_id: e.source_schema_id.clone()?,
            target_schema_id: e.target_schema_id.clone()?,
            delta: e.delta?,
            character_id: e.character_id.clone(),
        }),
        "InjectMeme" => Some(CommandEffect::InjectMeme {
            meme_schema_id: e.meme_schema_id.clone()?,
            target_character_id: e.target_character_id.clone(),
            meme: e.meme.as_ref().map(parse_meme_data).unwrap_or_default(),
        }),
        "DeleteNode" => Some(CommandEffect::DeleteNode {
            schema_id: e.schema_id.clone()?,
            target_character_id: e.target_character_id.clone(),
        }),
        "ModifyResourceRegen" => Some(CommandEffect::ModifyResourceRegen {
            resource_schema_id: e.resource_schema_id.clone()?,
            new_regen_rate: e.new_regen_rate?,
            target_character_id: e.target_character_id.clone(),
        }),
        "TransformItem" => Some(CommandEffect::TransformItem {
            from_item_id: extract_local_id(e.from_item_id.as_deref()?),
            to_item_id: extract_local_id(e.to_item_id.as_deref()?),
        }),
        "MoveCharacter" => Some(CommandEffect::MoveCharacter {
            delta_x: e.delta_x?,
            delta_y: e.delta_y?,
            target_character_id: e.target_character_id.clone(),
        }),
        "SetVirtualContext" => Some(CommandEffect::SetVirtualContext { value: e.value? }),
        "AdvertiseProduct" => Some(CommandEffect::AdvertiseProduct {
            item_id: extract_local_id(e.item_id.as_deref()?), meme: parse_meme_data(e.meme.as_ref()?),
        }),
        "OpenFactory" => Some(CommandEffect::OpenFactory { item_id: extract_local_id(e.item_id.as_deref()?) }),
        "ProduceBatch" => Some(CommandEffect::ProduceBatch { item_id: extract_local_id(e.item_id.as_deref()?) }),
        "SetAssetPrice" => Some(CommandEffect::SetAssetPrice {
            item_id: e.item_id.as_deref().map(extract_local_id)?,
            unit_price: e.unit_price?.max(0.0),
        }),
        "TradeAsset" => Some(CommandEffect::TradeAsset {
            item_id: e.item_id.as_deref().map(extract_local_id)?,
            buyer_id: e.buyer_id.clone().unwrap_or_else(|| "__target".to_owned()),
            seller_id: e.seller_id.clone().unwrap_or_else(|| "__actor".to_owned()),
            quantity: e.quantity?.max(0.0),
        }),
        _ => None,
    }
}

fn parse_meme_data(meme: &MemeJson) -> MemeData {
    MemeData {
        social_need_bindings: meme.social_need_bindings.clone(),
        binding_sites: meme.binding_sites.clone().unwrap_or_default(),
        is_belief: meme.is_belief.unwrap_or(false),
        is_identity: meme.is_identity.unwrap_or(false),
        is_attention_flood: meme.is_attention_flood.unwrap_or(false),
        is_anti_meme: meme.is_anti_meme.unwrap_or(false),
        is_magic: meme.is_magic.unwrap_or(false),
        overrides_instinct: meme.overrides_instinct.clone().unwrap_or_default(),
        group_id: meme.group_id.clone(),
        conflict_resolution: meme
            .conflict_resolution
            .as_deref()
            .and_then(parse_conflict_resolution),
        resilience: meme.resilience.unwrap_or(0.0),
        flood_node_count: meme.flood_node_count,
        flood_drain_rate_per_tick: meme.flood_drain_rate_per_tick,
        anti_meme_target_pattern: meme.anti_meme_target_pattern.clone(),
        ..Default::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::events::WorldEvent;
    use std::path::PathBuf;

    fn assets_dir() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("assets")
            .join("levels")
    }

    #[test]
    fn informed_choice_requires_an_actual_input_edge_not_merely_a_named_observation() {
        let dir = assets_dir().join("chen-sheng-uprising");
        let mut world = load_level_from_path(&dir).unwrap();
        let level: LevelJson = serde_json::from_str(&std::fs::read_to_string(dir.join("level.jsonld")).unwrap()).unwrap();
        let graph = &mut world.characters.get_mut("soldier-1").unwrap().mind_graph;
        graph.edges.remove("delay-to-decline").unwrap();
        assert!(matches!(validate_conditions(&level, &world), Err(LoadError::InvalidAction(_))));
    }

    #[test]
    fn a_factory_market_rejects_unfunded_defaults_stock_and_forced_checkout() {
        let level_dir = assets_dir().join("crowd");
        let mut world = load_level_from_path(&level_dir).unwrap();
        let text = std::fs::read_to_string(level_dir.join("level.jsonld")).unwrap();
        let level = || serde_json::from_str::<LevelJson>(&text).unwrap();

        let mut missing_cash = level();
        missing_cash.opening_balances = None;
        assert!(matches!(initialize_economy(&mut world, &missing_cash), Err(LoadError::InvalidMarket(_))));
        let mut stocked = level();
        stocked.items.as_mut().unwrap().iter_mut().find(|i| extract_local_id(&i.id) == "product").unwrap().quantity = Some(1.0);
        assert!(matches!(initialize_economy(&mut world, &stocked), Err(LoadError::InvalidMarket(_))));
        world.command_defs[0].effect_templates.push(CommandEffect::TradeAsset {
            item_id: "product".into(), buyer_id: "citizen-1".into(), seller_id: "__actor".into(), quantity: 1.0,
        });
        assert!(matches!(initialize_economy(&mut world, &level()), Err(LoadError::InvalidCommand(_))));
    }

    #[test]
    fn instruction_cues_fail_closed_before_a_mind_graph_is_loaded() {
        let base = serde_json::json!({"nodes": [{
            "instanceId": "student-sit", "schemaId": "it:concept/sit-on-command", "nodeType": "Action",
            "active": false, "value": 0.0, "it:action": {
                "instructionCue": {"observationSchemaIds": ["it:concept/instruction-sit"],
                    "emitterId": "teacher-wenger", "groupContext": "the-wave", "maxAgeTicks": 3, "minValue": 0.5},
                "physicalEffect": {"type": "ActorPosture", "posture": "sitting"}
            }
        }]});
        let valid: MindGraphJson = serde_json::from_value(base.clone()).unwrap();
        let graph = parse_mind_graph("student", &valid).unwrap();
        let action = graph.nodes["student-sit"].action.as_ref().unwrap();
        assert_eq!(action.instruction_cue.as_ref().unwrap().max_age_ticks, 3);
        assert!(matches!(
            action.physical_effect.as_ref(),
            Some(ActionPhysicalEffect::ActorPosture {
                posture: crate::models::scene::CharacterPosture::Sitting
            })
        ));

        for (field, value) in [
            ("observationSchemaIds", serde_json::json!([])),
            ("observationSchemaIds", serde_json::json!([""])),
            ("maxAgeTicks", serde_json::json!(0)),
            ("minValue", serde_json::json!(-0.1)),
            ("minValue", serde_json::json!(1.1)),
        ] {
            let mut raw = base.clone();
            raw["nodes"][0]["it:action"]["instructionCue"][field] = value;
            let malformed: MindGraphJson = serde_json::from_value(raw).unwrap();
            let error = parse_mind_graph("student", &malformed)
                .unwrap_err()
                .to_string();
            assert!(
                error.contains("student-sit") && error.contains("instructionCue"),
                "{error}"
            );
        }
        for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            let mut malformed: MindGraphJson = serde_json::from_value(base.clone()).unwrap();
            malformed.nodes[0]
                .action
                .as_mut()
                .unwrap()
                .instruction_cue
                .as_mut()
                .unwrap()
                .min_value = value;
            assert!(parse_mind_graph("student", &malformed).is_err());
        }
        for invalid in [
            serde_json::json!({"type": "ActorPosture", "posture": "flying"}),
            serde_json::json!({"type": "UnrecognizedEffect", "posture": "sitting"}),
        ] {
            let mut raw = base.clone();
            raw["nodes"][0]["it:action"]["physicalEffect"] = invalid;
            assert!(serde_json::from_value::<MindGraphJson>(raw).is_err());
        }
    }

    #[test]
    fn test_load_pavlov_level() {
        let level_dir = assets_dir().join("pavlov");
        let world = load_level_from_path(&level_dir).expect("Should load pavlov level");

        // Basic structure
        assert_eq!(world.characters.len(), 3, "Pavlov and two dogs");
        assert!(world.characters.contains_key("pavlov"), "has pavlov");
        assert!(world.characters.contains_key("dog"), "has dog");
        assert!(world.items.len() >= 2, "has items");
        assert!(!world.command_defs.is_empty(), "has commands");

        // Dog's mind graph should have nodes
        let dog = &world.characters["dog"];
        assert!(!dog.mind_graph.nodes.is_empty(), "dog has mind nodes");

        // Check that key nodes exist
        let has_hunger = dog
            .mind_graph
            .nodes
            .values()
            .any(|n| n.schema_id == "it:concept/hunger");
        let has_attention = dog
            .mind_graph
            .nodes
            .values()
            .any(|n| n.schema_id == "it:concept/attention");
        assert!(has_hunger, "dog has hunger node");
        assert!(has_attention, "dog has attention node");

        // Check that resource nodes are loaded correctly
        let attention = dog
            .mind_graph
            .find_by_schema("it:concept/attention")
            .unwrap();
        assert!(
            attention.prior_instinct.is_some(),
            "attention has prior_instinct data"
        );
        assert!(
            attention.prior_instinct.as_ref().unwrap().is_resource,
            "attention is a resource"
        );

        println!(
            "Pavlov level loaded: {} chars, {} items, {} commands",
            world.characters.len(),
            world.items.len(),
            world.command_defs.len()
        );
        println!("Dog nodes: {}", dog.mind_graph.nodes.len());
        println!("Dog edges: {}", dog.mind_graph.edges.len());
    }

    #[test]
    fn test_load_all_levels() {
        let levels_dir = assets_dir();
        let mut loaded = 0;
        let mut failed = Vec::new();

        for entry in std::fs::read_dir(&levels_dir).unwrap() {
            let entry = entry.unwrap();
            if entry.file_type().unwrap().is_dir() {
                let level_dir = entry.path();
                let level_id = level_dir.file_name().unwrap().to_str().unwrap().to_string();
                match load_level_from_path(&level_dir) {
                    Ok(world) => {
                        loaded += 1;
                        println!(
                            "✓ {}: {} chars, {} items, {} cmds, {} total nodes",
                            level_id,
                            world.characters.len(),
                            world.items.len(),
                            world.command_defs.len(),
                            world
                                .characters
                                .values()
                                .map(|c| c.mind_graph.nodes.len())
                                .sum::<usize>(),
                        );
                    }
                    Err(e) => {
                        failed.push(format!("{}: {}", level_id, e));
                    }
                }
            }
        }

        println!("\nLoaded {} levels, {} failed", loaded, failed.len());
        for f in &failed {
            eprintln!("  FAIL: {}", f);
        }
        assert!(
            failed.is_empty(),
            "Some levels failed to load: {:?}",
            failed
        );
        assert!(
            loaded >= 3,
            "Should load at least 3 levels (tutorial levels)"
        );
    }

    #[test]
    fn test_simulation_tick() {
        let level_dir = assets_dir().join("pavlov");
        let mut world = load_level_from_path(&level_dir).expect("load pavlov");
        let runner = crate::systems::runner::SimulationRunner::new();

        // Run 10 ticks
        for _ in 0..10 {
            let events = runner.tick(&mut world, 0.5);
            // Should produce at least a TickCompleted event
            assert!(
                events
                    .iter()
                    .any(|e| matches!(e, WorldEvent::TickCompleted { .. })),
                "Each tick should emit TickCompleted"
            );
        }

        assert_eq!(world.tick, 10, "Should have advanced 10 ticks");

        // Check that hunger has increased (velocity > 0)
        let dog = &world.characters["dog"];
        let hunger = dog.mind_graph.find_by_schema("it:concept/hunger").unwrap();
        assert!(
            hunger.value > 0.3,
            "Hunger should have increased from initial 0.3, got {}",
            hunger.value
        );

        println!("After 10 ticks: dog hunger = {:.3}", hunger.value);
    }
}
