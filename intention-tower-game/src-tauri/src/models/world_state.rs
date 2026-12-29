use super::commands::{CommandDTO, CommandDef};
use super::economy::EconomyState;
use super::events::WorldEvent;
use super::mind_graph::MindGraph;
use super::progress::LevelProgress;
use super::scene::{CharacterPosture, SceneDefinition};
use super::social::SocialGroupState;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Position in the 2D world
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Position {
    pub x: f64,
    pub y: f64,
}

/// An item in the world
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorldItem {
    pub id: String,
    pub schema_type: String, // schema.org type
    pub label: String,
    pub position: Position,
    pub abstract_type: Option<String>,
    #[serde(default)]
    pub owner_id: Option<String>,
    #[serde(default)]
    pub quantity: f64,
    #[serde(default = "default_unit_price")]
    pub unit_price: f64,
}

const fn default_unit_price() -> f64 {
    1.0
}

/// A character in the world
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorldCharacter {
    pub id: String,
    pub label: String,
    pub position: Position,
    pub mind_graph: MindGraph,
}

/// The complete world state
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorldState {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lamp_lab: Option<super::lamp_lab::LampLab>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub legacy_camp: Option<crate::save_slots::LegacyCamp>,
    /// Closed legacy product book; never part of the live factory's balance sheet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub legacy_crowd_book: Option<crate::save_slots::LegacyProductBook>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub legacy_consumer_book: Option<crate::save_slots::LegacyConsumerBook>,
    #[serde(default)]
    pub layered_world_migration: Option<crate::save_slots::LayeredMigrationReceipt>,
    #[serde(default)]
    pub layered_world: HashMap<String, crate::layered_world::LayeredState>,
    #[serde(default)]
    pub room_memory: HashMap<String, super::room_memory::ObserverRoomMemory>,
    pub tick: u64,
    pub time_speed: u8, // 0-4
    pub paused: bool,
    pub seed: u64,
    /// The level directory ID (e.g. "pavlov")
    #[serde(default)]
    pub level_id: String,
    /// Workshop saves carry their own definitions, independent of subsequent edits.
    #[serde(default)]
    pub workshop: bool,
    #[serde(default)]
    pub level_label: String,
    #[serde(default)]
    pub level_description: String,
    #[serde(default = "default_ui_mode")]
    pub initial_mode: String,
    #[serde(default)]
    pub default_actor_id: Option<String>,
    #[serde(default)]
    pub default_target_id: Option<String>,
    #[serde(default)]
    pub scene: SceneDefinition,
    #[serde(default)]
    pub character_postures: HashMap<String, CharacterPosture>,
    #[serde(default)]
    pub character_rooms: HashMap<String, String>,
    #[serde(default)]
    pub item_rooms: HashMap<String, String>,
    pub characters: HashMap<String, WorldCharacter>,
    pub items: HashMap<String, WorldItem>,
    /// Equipped tool by actor. Ownership lives only on WorldItem.
    #[serde(default)]
    pub left_hand: HashMap<String, String>,
    pub event_log: Vec<WorldEvent>,
    /// Available command definitions for the current level
    pub command_defs: Vec<CommandDef>,
    /// Tick-local pending events (cleared each tick)
    #[serde(skip)]
    pub pending_events: Vec<WorldEvent>,
    /// Commands queued by player/NPC for this tick.
    /// Visible to frontend so the UI can show "queued" buttons.
    #[serde(default)]
    pub pending_commands: Vec<CommandDTO>,
    /// Whether we are in a virtual context (cyber dream etc)
    pub in_virtual_context: bool,
    /// Serializable nesting stack for dream-within-dream and mixed reality levels.
    #[serde(default)]
    pub virtual_context_stack: Vec<String>,
    /// Derived cross-character identity groups and collective decisions.
    #[serde(default)]
    pub social_groups: HashMap<String, SocialGroupState>,
    /// Dismissal ends group cues, not the identity or its learned associations.
    #[serde(default)]
    pub dismissed_groups: HashMap<String, u64>,
    /// Serializable accounts, holdings, market assets, and transaction log.
    #[serde(default)]
    pub economy: EconomyState,
    /// Authoritative, serializable objective and outcome state.
    #[serde(default)]
    pub progress: LevelProgress,
}

fn default_ui_mode() -> String {
    "observe".to_string()
}

impl WorldState {
    pub fn set_item_quantity(&mut self, id: &str, quantity: f64) {
        let item = self.items.get_mut(id).unwrap();
        item.quantity = quantity;
        if let Some(asset) = self.economy.assets.get_mut(id) {
            asset.supply = quantity;
        }
        if quantity == 0.0 {
            item.owner_id = None;
            self.left_hand.retain(|_, held| held != id);
        }
    }

    // Keep the authored floor position for unowned items. Carried tools
    // follow the owner, unlike fixed market goods that also have owner_id.
    fn tool_carrier(&self, id: &str) -> Option<&str> {
        let owner = self.items.get(id)?.owner_id.as_deref()?;
        (self.characters.contains_key(owner)
            && self.command_defs.iter().any(|cmd| cmd.item_id.as_deref() == Some(id)))
            .then_some(owner)
    }

    pub fn entity_room(&self, entity: &str) -> Option<&str> {
        let id = entity.strip_prefix("it:entity/").unwrap_or(entity);
        let id = self.tool_carrier(id).unwrap_or(id);
        if let Some(c) = self.characters.get(id) {
            Some(
                self.character_rooms
                    .get(id)
                    .map(String::as_str)
                    .unwrap_or_else(|| self.scene.room_at(c.position.x, c.position.y)),
            )
        } else {
            self.items.get(id).map(|i| {
                self.item_rooms
                    .get(id)
                    .map(String::as_str)
                    .unwrap_or_else(|| self.scene.room_at(i.position.x, i.position.y))
            })
        }
    }
    pub fn same_room(&self, a: &str, b: &str) -> bool {
        self.entity_room(a)
            .zip(self.entity_room(b))
            .is_some_and(|(a, b)| a == b)
    }
    /// Query a real world entity, accepting its local ID or canonical entity IRI.
    /// Conceptual schemas are not entities and cannot be spatial targets.
    pub fn entity_position(&self, entity: &str) -> Option<Position> {
        let id = entity.strip_prefix("it:entity/").unwrap_or(entity);
        let id = self.tool_carrier(id).unwrap_or(id);
        self.characters
            .get(id)
            .map(|character| character.position.clone())
            .or_else(|| self.items.get(id).map(|item| item.position.clone()))
    }

    pub fn new(seed: u64) -> Self {
        Self {
            lamp_lab: None,
            legacy_camp: None,
            legacy_crowd_book: None,
            legacy_consumer_book: None,
            layered_world_migration: None,
            layered_world: HashMap::new(),
            room_memory: HashMap::new(),
            tick: 0,
            time_speed: 1,
            paused: false,
            seed,
            level_id: String::new(),
            workshop: false,
            level_label: String::new(),
            level_description: String::new(),
            initial_mode: default_ui_mode(),
            default_actor_id: None,
            default_target_id: None,
            scene: SceneDefinition::default(),
            character_postures: HashMap::new(),
            character_rooms: HashMap::new(),
            item_rooms: HashMap::new(),
            characters: HashMap::new(),
            items: HashMap::new(),
            left_hand: HashMap::new(),
            event_log: Vec::new(),
            command_defs: Vec::new(),
            pending_events: Vec::new(),
            pending_commands: Vec::new(),
            in_virtual_context: false,
            virtual_context_stack: Vec::new(),
            social_groups: HashMap::new(),
            dismissed_groups: HashMap::new(),
            economy: EconomyState::default(),
            progress: LevelProgress::default(),
        }
    }

    pub fn emit_event(&mut self, event: WorldEvent) {
        self.pending_events.push(event);
    }

    /// Flush pending events to the log and return them as StateDiff
    pub fn flush_events(&mut self) -> Vec<WorldEvent> {
        let events = std::mem::take(&mut self.pending_events);
        self.event_log.extend(events.clone());
        events
    }
}
