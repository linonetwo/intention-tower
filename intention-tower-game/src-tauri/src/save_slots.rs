#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct LayeredMigrationReceipt {
    pub level_id: String,
    pub migrated_at_tick: u64,
    pub legacy_in_virtual_context: bool,
    pub legacy_virtual_context_stack: Vec<String>,
    pub legacy_progress: crate::models::progress::LevelProgress,
    pub message_key: String,
}

/// The old officer-directed rally and its motor associations are historical
/// facts, not the soldier's present testimony in an independent interview.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct LegacyCamp {
    pub migrated_at_tick: u64,
    pub progress: crate::models::progress::LevelProgress,
    pub soldiers: std::collections::BTreeMap<String, RetiredCampInputs>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct RetiredCampInputs {
    pub observations: Vec<crate::models::mind_node::MindNode>,
    pub action_edges: Vec<crate::models::mind_node::AssociationEdge>,
}

const FIRST_CAMP_REPORT: &str = "camp-first-report";
fn camp_restart() -> String {
    "This camp save needs the new personal-choice rules; please restart the level. The original save was not changed.".into()
}

fn migrate_camp(
    mut saved: crate::models::world_state::WorldState,
    fresh: crate::models::world_state::WorldState,
) -> Result<crate::models::world_state::WorldState, String> {
    if saved.legacy_camp.is_some()
        || !saved.progress.objectives.iter().any(|o| o.objective_id == "rally-soldiers")
        || !fresh.progress.objectives.iter().any(|o| o.objective_id == FIRST_CAMP_REPORT)
    {
        return Err(camp_restart());
    }
    let mut history = LegacyCamp {
        migrated_at_tick: saved.tick,
        progress: std::mem::replace(&mut saved.progress, fresh.progress),
        soldiers: Default::default(),
    };
    // 2bc82a6 grounded/spaced the three authored x=400 soldiers at 400/360/440.
    // Upgrade untouched spawns to the new layout; retain actual player movement.
    for (id, old_x) in [("chen-sheng", 200.0), ("wu-guang", 300.0), ("soldier-1", 400.0),
        ("soldier-2", 360.0), ("soldier-3", 440.0)] {
        let old = saved.characters.get_mut(id).ok_or_else(camp_restart)?;
        let new = fresh.characters.get(id).ok_or_else(camp_restart)?;
        if old.position.x == old_x || (old.position.x == 400.0 && old.position.y != 300.0) {
            old.position = new.position.clone();
        }
        if !id.starts_with("soldier-") { continue; }
        let graph = &mut old.mind_graph;
        let mut retired = RetiredCampInputs::default();
        for (node_id, authored) in &new.mind_graph.nodes {
            if authored.observation.is_some() {
                // Old announcements shared the rain observation's persistent ID.
                // Close that presentation with the old rules, not as today's news.
                if let Some(previous) = graph.nodes.insert(node_id.clone(), authored.clone()) {
                    retired.observations.push(previous);
                }
            } else if matches!(node_id.as_str(), "sol-rebel" | "sol-surrender") {
                let node = graph.nodes.get_mut(node_id).ok_or_else(camp_restart)?;
                node.strength = authored.strength;
                node.label = authored.label.clone();
                let action = node.action.as_mut().ok_or_else(camp_restart)?;
                let configured = authored.action.as_ref().ok_or_else(camp_restart)?;
                action.graph_driven = configured.graph_driven;
                action.instruction_cue = configured.instruction_cue.clone();
            } else {
                graph.nodes.entry(node_id.clone()).or_insert_with(|| authored.clone());
            }
        }
        graph.edges.retain(|key, edge| {
            // Only these four old authored action inputs are superseded. Preserve
            // personal associations elsewhere, including the fish-belief binding.
            if matches!(key.as_str(), "hope-to-rebel" | "despair-to-surrender" | "fear-to-surrender" | "obey-law-to-surrender")
                && matches!(edge.target_instance_id.as_str(), "sol-rebel" | "sol-surrender") {
                retired.action_edges.push(edge.clone());
                false
            } else { true }
        });
        for (key, association) in &new.mind_graph.edges {
            if graph.edges.insert(key.clone(), association.clone()).is_some() { return Err(camp_restart()); }
        }
        history.soldiers.insert(id.into(), retired);
    }
    saved.legacy_camp = Some(history);
    saved.scene = fresh.scene;
    saved.character_rooms.extend(fresh.character_rooms);
    saved.item_rooms.extend(fresh.item_rooms);
    for (id, item) in fresh.items {
        if let Some(old) = saved.items.get_mut(&id) {
            old.position = item.position;
            old.abstract_type = item.abstract_type;
        } else { saved.items.insert(id, item); }
    }
    if saved.items.get("fish-prophecy").is_some_and(|i| i.owner_id.is_none() && i.quantity == 0.0) {
        saved.items.remove("fish-prophecy");
    }
    saved.command_defs = fresh.command_defs;
    saved.pending_commands.clear();
    saved.default_actor_id = fresh.default_actor_id;
    saved.default_target_id = fresh.default_target_id;
    let mut saved = prepare_restored_world(saved)?;
    crate::models::scene::resolve_spawn_overlaps(&mut saved);
    Ok(saved)
}

/// bf92a40's map quantity stayed at 100 even when the asset's supply fell.
/// Keep both historical facts; neither is proof the new factory produced stock.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct LegacyProductBook {
    pub migrated_at_tick: u64,
    pub item: crate::models::world_state::WorldItem,
    pub asset: crate::models::economy::EconomyAsset,
    pub accounts: std::collections::HashMap<String, f64>,
    pub holdings: std::collections::HashMap<String, f64>,
    pub transactions: Vec<crate::models::economy::EconomyTransaction>,
    pub progress: crate::models::progress::LevelProgress,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct LegacyConsumerBook {
    #[serde(flatten)]
    pub book: LegacyProductBook,
    /// The old commanded brand and long-lived ads share today's schema IDs,
    /// but neither is an earned seal or a presentation at the reopened shop.
    pub signals: std::collections::BTreeMap<String, Vec<crate::models::mind_node::MindNode>>,
    pub bindings: std::collections::BTreeMap<String, Vec<crate::models::mind_node::AssociationEdge>>,
    pub brand_group: Option<crate::models::social::SocialGroupState>,
}

fn replace_product_book(
    saved: &mut crate::models::world_state::WorldState,
    fresh: &crate::models::economy::EconomyState,
    product: &str,
    accounts: std::collections::HashMap<String, f64>,
    restart: fn() -> String,
) -> Result<LegacyProductBook, String> {
    let mut holdings = std::collections::HashMap::new();
    for (owner, inventory) in &mut saved.economy.holdings {
        if let Some(units) = inventory.remove(product) {
            holdings.insert(owner.clone(), units);
        }
    }
    for (owner, inventory) in &fresh.holdings {
        if let Some(units) = inventory.get(product) {
            saved.economy.holdings.entry(owner.clone()).or_default().insert(product.into(), *units);
        }
    }
    let (transactions, other) = std::mem::take(&mut saved.economy.transactions).into_iter().partition(|t| t.item_id == product);
    saved.economy.transactions = other;
    let item = saved.items.remove(product).ok_or_else(restart)?;
    let asset = saved.economy.assets.insert(product.into(), fresh.assets.get(product).ok_or_else(restart)?.clone()).ok_or_else(restart)?;
    Ok(LegacyProductBook { migrated_at_tick: saved.tick, item, asset, accounts, holdings, transactions, progress: saved.progress.clone() })
}

fn crowd_restart() -> String {
    "This Crowd save cannot open a new factory book; please restart the level. The original save was not changed.".into()
}

const INK_PRODUCT: &str = "magic-product";
fn ink_restart() -> String {
    "This ink-shop save cannot open a new refill book; please restart the level. The original save was not changed.".into()
}

fn migrate_ink_shop(
    mut saved: crate::models::world_state::WorldState,
    fresh: crate::models::world_state::WorldState,
) -> Result<crate::models::world_state::WorldState, String> {
    let market = fresh.economy.markets.get(INK_PRODUCT).ok_or_else(ink_restart)?;
    let refill = market.refill.as_ref().ok_or_else(ink_restart)?;
    if saved.legacy_consumer_book.is_some() || !saved.progress.objectives.iter().any(|o| o.objective_id == "sustain-demand") {
        return Err(ink_restart());
    }
    let accounts = fresh.economy.accounts.keys().map(|id|
        Ok((id.clone(), *saved.economy.accounts.get(id).ok_or_else(ink_restart)?)))
        .collect::<Result<std::collections::HashMap<_, _>, String>>()?;
    let price = fresh.economy.assets.get(INK_PRODUCT).ok_or_else(ink_restart)?.unit_price;
    // The unbranded comparison shopper must also be able to buy at reopening:
    // otherwise their non-purchase could simply be an empty wallet.
    if accounts.iter().filter(|(id, cash)| id.as_str() != "magic-merchant" && **cash >= 2.0 * price).count() < 2 {
        return Err("Two shoppers must each be able to afford a first bottle and a refill for this comparison. Please restart this level; the original save was not changed.".into());
    }
    if accounts.get("magic-merchant").is_none_or(|v| *v < market.batch_cost) {
        return Err("The merchant's saved wallet cannot fund the first ink batch. Please restart this level; the original save was not changed.".into());
    }
    // Unlike the older Crowd economy, keep each wallet exactly as it stood at
    // closure. Only SKU-specific stock and receipts move into the old book.
    let mut archive = LegacyConsumerBook {
        book: replace_product_book(&mut saved, &fresh.economy, INK_PRODUCT, accounts, ink_restart)?,
        signals: Default::default(), bindings: Default::default(), brand_group: saved.social_groups.remove("magic-brand"),
    };
    for (id, spawn_x) in [("magic-merchant", 260.0), ("citizen-1", 200.0), ("citizen-2", 300.0), ("citizen-3", 400.0)] {
        let old = saved.characters.get_mut(id).ok_or_else(ink_restart)?;
        let new = fresh.characters.get(id).ok_or_else(ink_restart)?;
        if old.position.x == spawn_x { old.position = new.position.clone(); }
        let graph = &mut old.mind_graph;
        let keys: std::collections::HashSet<_> = graph.nodes.iter().filter(|(_, n)|
            (n.schema_id == market.desire_schema_id && n.observation.is_some())
                || (n.schema_id == refill.brand_schema_id && n.meme.is_some()))
            .map(|(key, _)| key.clone()).collect();
        if !keys.is_empty() {
            let mut retired = Vec::new();
            graph.nodes.retain(|key, node| {
                if !keys.contains(key) { return true; }
                retired.push(node.clone());
                false
            });
            archive.signals.insert(id.into(), retired);
            let mut retired_edges = Vec::new();
            graph.edges.retain(|_, edge| {
                if !keys.contains(&edge.source_instance_id) && !keys.contains(&edge.target_instance_id) { return true; }
                retired_edges.push(edge.clone());
                false
            });
            archive.bindings.insert(id.into(), retired_edges);
        }
        if id != "magic-merchant" {
            let buy = graph.nodes.get_mut("cit-buy-magic-product").ok_or_else(ink_restart)?;
            let configured = new.mind_graph.nodes.get("cit-buy-magic-product").ok_or_else(ink_restart)?;
            let action = buy.action.as_mut().ok_or_else(ink_restart)?;
            let authored = configured.action.as_ref().ok_or_else(ink_restart)?;
            buy.strength = configured.strength;
            action.physical_effect = authored.physical_effect.clone();
            action.at_item = authored.at_item.clone();
        }
    }
    saved.legacy_consumer_book = Some(archive);
    saved.economy.markets.insert(INK_PRODUCT.into(), market.clone());
    add_authored_choice_scene(saved, fresh, ink_restart)
}

const COURT_FIRST_RECESS: &str = "court-first-recess";
fn court_restart() -> String {
    "This court save needs the current recess rules; please restart the level. The original save was not changed.".into()
}

fn migrate_court(
    mut saved: crate::models::world_state::WorldState,
    fresh: crate::models::world_state::WorldState,
) -> Result<crate::models::world_state::WorldState, String> {
    if !saved.progress.objectives.iter().any(|o| o.objective_id == "face-over-survival")
        || !fresh.progress.objectives.iter().any(|o| o.objective_id == COURT_FIRST_RECESS) {
        return Err(court_restart());
    }
    let raw_pair = saved.characters.get("king").is_some_and(|c| c.position.x == 300.0 && c.position.y == 100.0);
    for (id, old_spawn_x) in [("king", 300.0), ("minister", 260.0)] {
        let old = saved.characters.get_mut(id).ok_or_else(court_restart)?;
        let current = fresh.characters.get(id).ok_or_else(court_restart)?;
        // a2546df projected the stacked x=300 authored pair onto the ground at
        // 300 and 260. Replace only old spawn coordinates, not deliberate movement.
        if old.position.x == old_spawn_x || (raw_pair && id == "minister" && old.position.x == 300.0) {
            old.position = current.position.clone();
        }
    }
    let mut saved = add_authored_choice_scene(saved, fresh, court_restart)?;
    crate::models::scene::resolve_spawn_overlaps(&mut saved);
    Ok(saved)
}

fn guild_restart() -> String {
    "This guild save needs the current lamp experiment; please restart the level. The original save was not changed.".into()
}

fn wayside_restart() -> String {
    "This older city save cannot start the new journey without changing its history. Please restart this level; the original save was not changed.".into()
}

fn migrate_wayside(
    mut saved: crate::models::world_state::WorldState,
    mut fresh: crate::models::world_state::WorldState,
) -> Result<crate::models::world_state::WorldState, String> {
    let wayside = fresh.wayside.take().ok_or_else(wayside_restart)?;
    if !saved.progress.objectives.iter().any(|o| o.objective_id == "create-shared-meaning")
        || fresh.items.keys().any(|id| id != "automated-city" && saved.items.contains_key(id)) {
        return Err(wayside_restart());
    }
    let c = &wayside.config;
    let traveler = saved.characters.get_mut(&c.traveler_id).ok_or_else(wayside_restart)?;
    let g = &mut traveler.mind_graph;
    // Require the old record, not headroom in it. A repair may confirm
    // participation or meaning at 1.0 without changing either value.
    if g.find_by_schema(&c.hunger_schema_id).is_none()
        || g.find_by_schema(&c.participation_schema_id).is_none()
        || !g.edges.contains_key(&c.meaning_edge_id) {
        return Err(wayside_restart());
    }
    // Preserve the obsolete node's personal history and incident edges, but
    // never reintroduce this unused old placeholder as a selectable action.
    if let Some(node) = g.nodes.get_mut("pro-suicide-attempt") {
        node.action = None;
        node.active = false;
        node.hidden_by_default = true;
    }
    // The old camp was decoration. Place the host's household in their
    // authored room and leave existing city positions alone.
    let camp = fresh.entity_room(&c.host_id).ok_or_else(wayside_restart)?;
    for (id, actor) in &fresh.characters {
        if fresh.entity_room(id) == Some(camp) {
            saved.characters.get_mut(id).ok_or_else(wayside_restart)?.position = actor.position.clone();
        }
    }
    for id in ["automated-city", "wilderness", "vagrant-camp"] {
        if saved.items.get(id).is_some_and(|i| i.owner_id.is_none() && i.quantity == 0.0) {
            saved.items.remove(id);
        }
    }
    saved.wayside = Some(wayside);
    add_authored_choice_scene(saved, fresh, wayside_restart)
}

/// Retain the old graphs while installing distinct new motors and scenery.
/// Old command counts are history, never new physical receipts.
fn add_authored_choice_scene(
    mut saved: crate::models::world_state::WorldState,
    fresh: crate::models::world_state::WorldState,
    restart: fn() -> String,
) -> Result<crate::models::world_state::WorldState, String> {
    for (id, current) in &fresh.characters {
        let old = saved.characters.get_mut(id).ok_or_else(restart)?;
        for (key, node) in &current.mind_graph.nodes {
            old.mind_graph.nodes.entry(key.clone()).or_insert_with(|| node.clone());
        }
        for (key, edge) in &current.mind_graph.edges {
            old.mind_graph.edges.entry(key.clone()).or_insert_with(|| edge.clone());
        }
    }
    saved.scene = fresh.scene;
    saved.character_rooms.extend(fresh.character_rooms);
    saved.item_rooms.extend(fresh.item_rooms);
    for (id, item) in fresh.items {
        if let Some(old) = saved.items.get_mut(&id) {
            old.position = item.position;
            old.abstract_type = item.abstract_type;
        } else { saved.items.insert(id, item); }
    }
    saved.command_defs = fresh.command_defs;
    saved.pending_commands.clear();
    saved.default_actor_id = fresh.default_actor_id;
    saved.default_target_id = fresh.default_target_id;
    let old_progress = std::mem::replace(&mut saved.progress, fresh.progress);
    saved.progress.command_counts = old_progress.command_counts;
    saved.progress.command_targets = old_progress.command_targets;
    prepare_restored_world(saved)
}

fn migrate_crowd_book(
    mut saved: crate::models::world_state::WorldState,
    fresh: crate::models::world_state::WorldState,
) -> Result<crate::models::world_state::WorldState, String> {
    const PRODUCT: &str = "product";
    const ORIGINAL_CAST: [&str; 6] = ["player-capitalist", "citizen-1", "citizen-2", "citizen-3", "citizen-4", "citizen-5"];
    if saved.legacy_crowd_book.is_some()
        || !saved.progress.objectives.iter().any(|o| o.objective_id == "convert-crowd")
        || !fresh.economy.markets.contains_key(PRODUCT)
        || ORIGINAL_CAST.iter().any(|id| !saved.characters.contains_key(*id) || !fresh.characters.contains_key(*id))
    {
        return Err(crowd_restart());
    }

    let mut accounts = std::collections::HashMap::new();
    for (id, actor) in fresh.characters {
        let opening = *fresh.economy.accounts.get(&id).ok_or_else(crowd_restart)?;
        if ORIGINAL_CAST.contains(&id.as_str()) {
            let old = saved.characters.get_mut(&id).ok_or_else(crowd_restart)?;
            // Preserve the original street positions, including a player's movement,
            // as well as active ad memes, old motivations, learned edges and episodes.
            if id != "player-capitalist" {
                let buy = old.mind_graph.nodes.get_mut("cit-buy").ok_or_else(crowd_restart)?;
                let authored = actor.mind_graph.nodes.get("cit-buy").ok_or_else(crowd_restart)?;
                buy.strength = authored.strength;
                buy.action.as_mut().ok_or_else(crowd_restart)?.physical_effect =
                    authored.action.as_ref().ok_or_else(crowd_restart)?.physical_effect.clone();
            }
            let balance = saved.economy.accounts.get_mut(&id).ok_or_else(crowd_restart)?;
            accounts.insert(id, std::mem::replace(balance, opening));
        } else {
            // A newly authored neighborhood must not overwrite an unrelated actor or wallet.
            if saved.characters.contains_key(&id) || saved.economy.accounts.contains_key(&id) {
                return Err(crowd_restart());
            }
            saved.economy.accounts.insert(id.clone(), opening);
            saved.economy.holdings.entry(id.clone()).or_default();
            saved.characters.insert(id, actor);
        }
    }
    saved.legacy_crowd_book = Some(replace_product_book(&mut saved, &fresh.economy, PRODUCT, accounts, crowd_restart)?);
    saved.progress = fresh.progress;
    saved.economy.markets.extend(fresh.economy.markets);
    saved.scene = fresh.scene;
    saved.character_rooms.extend(fresh.character_rooms);
    saved.item_rooms.extend(fresh.item_rooms);
    for (id, item) in fresh.items {
        if let Some(old) = saved.items.get_mut(&id) {
            old.position = item.position;
        } else {
            saved.items.insert(id, item);
        }
    }
    // Old scenery only: do not delete anyone's carried goods.
    if saved.items.get("meme-workbench").is_some_and(|i| i.owner_id.is_none() && i.quantity == 0.0) {
        saved.items.remove("meme-workbench");
    }
    saved.command_defs = fresh.command_defs;
    saved.pending_commands.clear();
    saved.default_actor_id = fresh.default_actor_id;
    saved.default_target_id = fresh.default_target_id;
    let demand = crate::systems::economy::demanders(&saved, PRODUCT) as f64;
    saved.economy.assets.get_mut(PRODUCT).ok_or_else(crowd_restart)?.demand = demand;
    prepare_restored_world(saved)
}

/// Validate before using an untrusted snapshot's level ID in asset lookup paths.
pub fn validate_level_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 80
        || !id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
    {
        return Err("invalid saved level ID".into());
    }
    Ok(())
}

/// Both restore callers resolve authoring with their existing asset resolver.
/// No snapshot-controlled paths are opened by this shared transformation.
pub fn prepare_restored_world_with_authoring(
    mut saved: crate::models::world_state::WorldState,
    authored: Option<crate::models::world_state::WorldState>,
) -> Result<crate::models::world_state::WorldState, String> {
    let Some(mut fresh) = authored else {
        return prepare_restored_world(saved);
    };
    validate_level_id(&saved.level_id)?;
    if fresh.level_id != saved.level_id {
        return Err("saved level differs from authored lookup".into());
    }
    if saved.level_id == "postmodern-vagrant" && saved.wayside.is_none() {
        return migrate_wayside(saved, fresh);
    }
    if saved.level_id == "consumerism-magic" && !saved.economy.markets.contains_key(INK_PRODUCT) {
        return migrate_ink_shop(saved, fresh);
    }
    if saved.level_id == "ideology" && saved.lamp_lab.is_none() {
        if !saved.progress.objectives.iter().any(|o| o.objective_id == "test-belief") {
            return Err(guild_restart()); // A damaged current book must not be reseeded.
        }
        saved.lamp_lab = Some(fresh.lamp_lab.take().ok_or_else(guild_restart)?);
        return add_authored_choice_scene(saved, fresh, guild_restart);
    }
    if saved.level_id == "face-saving" && !saved.progress.objectives.iter().any(|o| o.objective_id == COURT_FIRST_RECESS) {
        return migrate_court(saved, fresh);
    }
    if saved.level_id == "chen-sheng-uprising" && !saved.progress.objectives.iter().any(|o| o.objective_id == FIRST_CAMP_REPORT) {
        return migrate_camp(saved, fresh);
    }
    if saved.level_id == "crowd" && !saved.economy.markets.contains_key("product") {
        return migrate_crowd_book(saved, fresh);
    }
    const WAVE_GESTURE_OBJECTIVE: &str = "observe-gesture-after-dismissal";
    if saved.level_id == "the-wave"
        && !saved.progress.objectives.iter().any(|o| o.objective_id == WAVE_GESTURE_OBJECTIVE)
    {
        use crate::models::progress::LevelStatus;
        let restart = || "This Wave save cannot be upgraded; please restart the level. The original save was not changed.".to_owned();
        if !fresh.progress.objectives.iter().any(|o| o.objective_id == WAVE_GESTURE_OBJECTIVE) {
            return Err(restart());
        }
        for member in ["tim", "student-a", "student-b"] {
            let id = format!("{member}-keep-group-gesture");
            let node = fresh.characters.get(member).and_then(|c| c.mind_graph.nodes.get(&id)).ok_or_else(restart)?;
            saved.characters.get_mut(member).ok_or_else(restart)?.mind_graph.nodes.insert(id, node.clone());
        }
        // A formerly terminal snapshot is not a dismissal. Keep the paid learning
        // history and actual motor receipts; upgrade the rules, not the evidence.
        for new in &mut fresh.progress.objectives {
            if let Some(old) = saved.progress.objectives.iter().find(|o| o.objective_id == new.objective_id) {
                if old.completed && (new.objective_id == "seed-group-identity" || new.condition.evaluate(&saved)) {
                    new.completed = true;
                    new.completed_at_tick = old.completed_at_tick;
                }
            }
        }
        saved.progress.objectives = fresh.progress.objectives;
        saved.progress.failure_rules = fresh.progress.failure_rules;
        saved.command_defs = fresh.command_defs;
        saved.pending_commands.clear();
        if saved.progress.status == LevelStatus::Won {
            saved.progress.status = LevelStatus::InProgress;
            saved.progress.completed_at_tick = None;
            saved.progress.outcome_label = None;
        }
        return prepare_restored_world(saved);
    }
    if saved.level_id == "illusion-trap" && saved.scene.layered_world.is_none() {
        let restart = || "This illusion-trap save cannot be upgraded; please restart the level. The original save was not changed.".to_owned();
        let source = fresh.characters.get("trapped-person").ok_or_else(restart)?;
        let target = saved.characters.get_mut("trapped-person").ok_or_else(restart)?;
        for (id, node) in &source.mind_graph.nodes { target.mind_graph.nodes.entry(id.clone()).or_insert_with(|| node.clone()); }
        for id in ["tp-stay-in-illusion", "tp-break-free"] {
            let node = target.mind_graph.nodes.get_mut(id).ok_or_else(restart)?;
            let authored = source.mind_graph.nodes.get(id).ok_or_else(restart)?;
            node.strength = authored.strength;
            node.reality_layer = authored.reality_layer;
            let action = node.action.as_mut().ok_or_else(restart)?;
            let configured = authored.action.as_ref().ok_or_else(restart)?;
            action.graph_driven = configured.graph_driven;
            action.exits_layer = configured.exits_layer;
            action.instruction_cue = configured.instruction_cue.clone();
        }
        target.mind_graph.nodes.get_mut("tp-real-identity").ok_or_else(restart)?.active = true;
        for (id, edge) in &source.mind_graph.edges { target.mind_graph.edges.entry(id.clone()).or_insert_with(|| edge.clone()); }
        saved.scene = fresh.scene.clone();
        saved.character_rooms = fresh.character_rooms.clone();
        saved.characters.get_mut("illusionist").ok_or_else(restart)?.position = fresh.characters.get("illusionist").ok_or_else(restart)?.position.clone();
        // This was an authored scene placeholder, not a carried item.
        if saved.items.get("illusion-world").is_some_and(|item| item.owner_id.is_none()) {
            saved.items.remove("illusion-world");
        }
        for (id, item) in &fresh.items { saved.items.entry(id.clone()).or_insert_with(|| item.clone()); }
        saved.item_rooms = fresh.item_rooms.clone();
        saved.default_actor_id = fresh.default_actor_id.clone();
        saved.default_target_id = fresh.default_target_id.clone();
        saved.command_defs = fresh.command_defs.clone();
        saved.pending_commands.clear();
        saved.progress.objectives = fresh.progress.objectives.clone();
        saved.progress.failure_rules = fresh.progress.failure_rules.clone();
        if saved.progress.status == crate::models::progress::LevelStatus::Won {
            saved.progress.status = crate::models::progress::LevelStatus::InProgress;
            saved.progress.completed_at_tick = None;
            saved.progress.outcome_label = None;
        }
        return prepare_restored_world(saved);
    }
    if saved.level_id == "trigger-addiction" && !saved.progress.objectives.iter().any(|o| o.objective_id == "guard-holds-post") {
        let restart = || "This trigger-addiction save cannot be upgraded; please restart the level. The original save was not changed.".to_owned();
        if saved.characters.get("enemy-target").and_then(|c| c.mind_graph.find_by_schema("it:concept/health")).is_none_or(|n| n.value <= 0.0) {
            return Err("The old board piece has no health; please restart this level. The original save was not changed.".into());
        }
        let source = fresh.characters.get("enemy-target").ok_or_else(restart)?;
        let enemy = saved.characters.get_mut("enemy-target").ok_or_else(restart)?;
        for (id, node) in &source.mind_graph.nodes { enemy.mind_graph.nodes.entry(id.clone()).or_insert_with(|| node.clone()); }
        for id in ["enemy-guard-post", "enemy-play-game"] {
            let old_node = enemy.mind_graph.nodes.get_mut(id).ok_or_else(restart)?;
            let new_node = source.mind_graph.nodes.get(id).ok_or_else(restart)?;
            old_node.strength = new_node.strength;
            let old = old_node.action.as_mut().ok_or_else(restart)?;
            let new = new_node.action.as_ref().ok_or_else(restart)?;
            old.graph_driven = new.graph_driven;
            old.instruction_cue = new.instruction_cue.clone();
            old.enters_layer = new.enters_layer;
        }
        for (id, edge) in &source.mind_graph.edges {
            let key = if enemy.mind_graph.edges.get(id).is_some_and(|old| old.source_instance_id != edge.source_instance_id || old.target_instance_id != edge.target_instance_id) { format!("authored-{id}") } else { id.clone() };
            enemy.mind_graph.edges.entry(key.clone()).or_insert_with(|| { let mut added = edge.clone(); added.edge_id = key; added });
        }
        for id in ["player-agent", "enemy-target"] {
            let position = &saved.characters.get(id).ok_or_else(restart)?.position;
            if fresh.scene.support_in_room(position.x, position.y, "base-board").is_none() { return Err(restart()); }
        }
        saved.scene = fresh.scene.clone();
        for id in ["player-agent", "enemy-target"] { saved.character_rooms.insert(id.into(), "base-board".into()); }
        for id in saved.items.keys() { saved.item_rooms.insert(id.clone(), "base-board".into()); }
        saved.items.insert("story-token".into(), fresh.items.get("story-token").ok_or_else(restart)?.clone());
        saved.item_rooms.insert("story-token".into(), "base-board".into());
        saved.command_defs = fresh.command_defs.clone();
        saved.pending_commands.clear();
        saved.progress.objectives = fresh.progress.objectives.clone();
        saved.progress.failure_rules = fresh.progress.failure_rules.clone();
        if saved.progress.status == crate::models::progress::LevelStatus::Won {
            saved.progress.status = crate::models::progress::LevelStatus::InProgress;
            saved.progress.completed_at_tick = None;
            saved.progress.outcome_label = None;
        }
        return prepare_restored_world(saved);
    }
    if saved.level_id == "internet-addict" && !saved.progress.objectives.iter().any(|o| o.objective_id == "stable-real-choice") {
        let restart = || "This internet-addict save cannot be upgraded; please restart the level. The original save was not changed.".to_owned();
        let source = fresh.characters.get("addict-teen").ok_or_else(restart)?;
        let teen = saved.characters.get_mut("addict-teen").ok_or_else(restart)?;
        for id in ["teen-play-game", "teen-real-study"] {
            let node = teen.mind_graph.nodes.get_mut(id).ok_or_else(restart)?;
            let authored_node = source.mind_graph.nodes.get(id).ok_or_else(restart)?;
            node.strength = authored_node.strength;
            let current = node.action.as_mut().ok_or_else(restart)?;
            let authored = authored_node.action.as_ref().ok_or_else(restart)?;
            current.graph_driven = authored.graph_driven;
            current.instruction_cue = authored.instruction_cue.clone();
        }
        for id in ["teen-game-rank", "teen-game-achievement", "teen-game-social", "teen-virtual-pleasure"] {
            teen.mind_graph.nodes.get_mut(id).ok_or_else(restart)?.is_virtual = true;
        }
        teen.mind_graph.nodes.get_mut("teen-game-rank").and_then(|n| n.meme.as_mut()).ok_or_else(restart)?.is_attention_flood = source.mind_graph.nodes.get("teen-game-rank").and_then(|n| n.meme.as_ref()).ok_or_else(restart)?.is_attention_flood;
        let friendship = teen.mind_graph.nodes.get_mut("teen-real-friendship").ok_or_else(restart)?;
        let authored_friendship = source.mind_graph.nodes.get("teen-real-friendship").ok_or_else(restart)?;
        friendship.active = authored_friendship.active;
        friendship.strength = authored_friendship.strength;
        for (id, edge) in &source.mind_graph.edges { teen.mind_graph.edges.entry(id.clone()).or_insert_with(|| edge.clone()); }
        saved.characters.insert("real-friend".into(), fresh.characters.get("real-friend").ok_or_else(restart)?.clone());
        if let Some(room) = fresh.character_rooms.get("real-friend") { saved.character_rooms.insert("real-friend".into(), room.clone()); }
        saved.default_actor_id = fresh.default_actor_id.clone();
        saved.default_target_id = fresh.default_target_id.clone();
        saved.command_defs = fresh.command_defs.clone();
        saved.pending_commands.clear();
        saved.progress.objectives = fresh.progress.objectives.clone();
        saved.progress.failure_rules = fresh.progress.failure_rules.clone();
        if saved.progress.status == crate::models::progress::LevelStatus::Won {
            saved.progress.status = crate::models::progress::LevelStatus::InProgress;
            saved.progress.completed_at_tick = None;
            saved.progress.outcome_label = None;
        }
    }
    if saved.level_id == "pavlov" && !saved.progress.objectives.iter().any(|o| o.objective_id == "verify-slow-discrimination") {
        let Some(objective) = fresh.progress.objectives.iter().find(|o| o.objective_id == "verify-slow-discrimination") else {
            return Err("This Pavlov save needs updated level data; please restart the level. The original save was not changed.".into());
        };
        for id in ["fast-metronome", "slow-metronome"] {
            let (Some(old), Some(new)) = (saved.items.get_mut(id), fresh.items.get(id)) else {
                return Err("This Pavlov save is missing a metronome; please restart the level. The original save was not changed.".into());
            };
            old.schema_type = new.schema_type.clone();
        }
        for id in ["ring-bell", "ring-slow-metronome"] {
            let Some(command) = fresh.command_defs.iter().find(|c| c.command_id == id) else {
                return Err("This Pavlov save needs updated commands; please restart the level. The original save was not changed.".into());
            };
            saved.command_defs.retain(|c| c.command_id != id);
            saved.command_defs.push(command.clone());
        }
        saved.progress.objectives.push(objective.clone());
        if saved.progress.status == crate::models::progress::LevelStatus::Won {
            saved.progress.status = crate::models::progress::LevelStatus::InProgress;
            saved.progress.completed_at_tick = None;
            saved.progress.outcome_label = None;
        }
    }
    if saved.level_id == "smart-cat" && !saved.progress.objectives.iter().any(|o| o.objective_id == "verify-catnip-choice") {
        let restart = || "This Billi save cannot be upgraded; please restart the level. The original save was not changed.".to_owned();
        let source = fresh.characters.get("cat-billi").ok_or_else(restart)?;
        let cat = saved.characters.get_mut("cat-billi").ok_or_else(restart)?;
        let curiosity = cat.mind_graph.nodes.get_mut("cat-curiosity").and_then(|n| n.prior_instinct.as_mut()).ok_or_else(restart)?;
        curiosity.satisfied_by_about = source.mind_graph.nodes.get("cat-curiosity").and_then(|n| n.prior_instinct.as_ref()).ok_or_else(restart)?.satisfied_by_about.clone();
        for id in ["cat-hunger", "cat-curiosity"] {
            cat.mind_graph.nodes.get_mut(id).ok_or_else(restart)?.value_velocity = source.mind_graph.nodes.get(id).ok_or_else(restart)?.value_velocity;
        }
        let food = cat.mind_graph.nodes.get_mut("cat-press-button").and_then(|n| n.action.as_mut()).ok_or_else(restart)?;
        let authored_food = source.mind_graph.nodes.get("cat-press-button").and_then(|n| n.action.as_ref()).ok_or_else(restart)?;
        food.need_directed = authored_food.need_directed;
        food.autonomous_need_schema_ids = authored_food.autonomous_need_schema_ids.clone();
        food.autonomous_need_min_value = authored_food.autonomous_need_min_value;
        for (id, node) in &source.mind_graph.nodes { cat.mind_graph.nodes.entry(id.clone()).or_insert_with(|| node.clone()); }
        let catnip = cat.mind_graph.nodes.get_mut("cat-press-catnip-button").and_then(|n| n.action.as_mut()).ok_or_else(restart)?;
        let authored_catnip = source.mind_graph.nodes.get("cat-press-catnip-button").and_then(|n| n.action.as_ref()).ok_or_else(restart)?;
        catnip.need_directed = authored_catnip.need_directed;
        catnip.autonomous_need_schema_ids = authored_catnip.autonomous_need_schema_ids.clone();
        catnip.autonomous_need_min_value = authored_catnip.autonomous_need_min_value;
        for (id, edge) in &source.mind_graph.edges { cat.mind_graph.edges.entry(id.clone()).or_insert_with(|| edge.clone()); }
        for id in ["feed", "feed-after-press", "demonstrate-catnip-press", "offer-catnip", "reward-catnip-press"] {
            let command = fresh.command_defs.iter().find(|c| c.command_id == id).ok_or_else(restart)?;
            saved.command_defs.retain(|c| c.command_id != id);
            saved.command_defs.push(command.clone());
        }
        for id in ["verify-catnip-choice"] {
            let objective = fresh.progress.objectives.iter().find(|o| o.objective_id == id).ok_or_else(restart)?;
            saved.progress.objectives.push(objective.clone());
        }
        let food_choice = saved.progress.objectives.iter_mut().find(|o| o.objective_id == "verify-cat-action").ok_or_else(restart)?;
        food_choice.completed = false;
        food_choice.completed_at_tick = None;
        food_choice.condition = fresh.progress.objectives.iter().find(|o| o.objective_id == "verify-cat-action").ok_or_else(restart)?.condition.clone();
        if saved.progress.status == crate::models::progress::LevelStatus::Won {
            saved.progress.status = crate::models::progress::LevelStatus::InProgress;
            saved.progress.completed_at_tick = None;
            saved.progress.outcome_label = None;
        }
    }
    if saved.level_id == "water-is-poison" {
        // These two authored predicates distinguish the new physical-choice rules
        // from the former command-count rules. Do not manufacture old decisions.
        use crate::models::progress::{LevelCondition, LevelStatus};
        for id in ["test-choice", "counter-with-reason"] {
            let authored = fresh.progress.objectives.iter().find(|o| o.objective_id == id);
            let previous = saved.progress.objectives.iter().find(|o| o.objective_id == id);
            let (Some(authored), Some(previous)) = (authored, previous) else {
                return Err("This water-level save predates the current rules; please restart the level. The original save was not changed.".into());
            };
            if !matches!(authored.condition, LevelCondition::OfferedItemDecision { .. })
                || !matches!(previous.condition, LevelCondition::OfferedItemDecision { .. }) {
                return Err("This water-level save predates the current rules; please restart the level. The original save was not changed.".into());
            }
            if (previous.completed || saved.progress.status == LevelStatus::Won) && !authored.condition.evaluate(&saved) {
                return Err("This water-level save lacks the required choices; please restart the level. The original save was not changed.".into());
            }
        }
        if !saved.progress.objectives.iter().any(|o| o.objective_id == "wet-bread-refused") {
            let restart = || "This water-level save cannot be upgraded; please restart the level. The original save was not changed.".to_owned();
            let wet = fresh.items.get("wet-bread").ok_or_else(restart)?.clone();
            let authored_subject = fresh.characters.get("subject").ok_or_else(restart)?;
            let subject = saved.characters.get_mut("subject").ok_or_else(restart)?;
            for id in ["subj-refuse-wet-bread", "subj-eat-wet-bread", "subj-eat-dry-food"] {
                let node = authored_subject.mind_graph.nodes.get(id).ok_or_else(restart)?;
                if let Some(existing) = subject.mind_graph.nodes.get_mut(id) {
                    existing.action = node.action.clone();
                } else {
                    subject.mind_graph.nodes.insert(id.into(), node.clone());
                }
            }
            for (id, edge) in &authored_subject.mind_graph.edges {
                if ["subj-refuse-wet-bread", "subj-eat-wet-bread", "subj-eat-dry-food"].contains(&edge.target_instance_id.as_str()) {
                    subject.mind_graph.edges.entry(id.clone()).or_insert_with(|| edge.clone());
                }
            }
            saved.items.insert("wet-bread".into(), wet);
            saved.items.get_mut("dry-food").ok_or_else(restart)?.quantity = 0.0;
            for id in ["offer-wet-bread", "dry-bread", "offer-dry-food"] {
                let command = fresh.command_defs.iter().find(|c| c.command_id == id).ok_or_else(restart)?;
                saved.command_defs.retain(|c| c.command_id != id);
                saved.command_defs.push(command.clone());
            }
            for id in ["wet-bread-refused", "dry-food-consumed"] {
                let objective = fresh.progress.objectives.iter().find(|o| o.objective_id == id).ok_or_else(restart)?;
                saved.progress.objectives.push(objective.clone());
            }
            if saved.progress.status == LevelStatus::Won {
                saved.progress.status = LevelStatus::InProgress;
                saved.progress.completed_at_tick = None;
                saved.progress.outcome_label = None;
            }
        }
        if !saved.progress.objectives.iter().any(|o| o.objective_id == "hines-self-experiment") {
            let restart = || "This water-level save cannot be upgraded; please restart the level. The original save was not changed.".to_owned();
            let source = fresh.characters.get("hines").ok_or_else(restart)?;
            let target = saved.characters.get_mut("hines").ok_or_else(restart)?;
            for (id, node) in &source.mind_graph.nodes {
                target.mind_graph.nodes.entry(id.clone()).or_insert_with(|| node.clone());
            }
            for (id, edge) in &source.mind_graph.edges {
                target.mind_graph.edges.entry(id.clone()).or_insert_with(|| edge.clone());
            }
            saved.items.insert("hines-water".into(), fresh.items.get("hines-water").ok_or_else(restart)?.clone());
            for id in ["self-mind-stamp", "self-drink-water"] {
                let command = fresh.command_defs.iter().find(|c| c.command_id == id).ok_or_else(restart)?;
                saved.command_defs.retain(|c| c.command_id != id);
                saved.command_defs.push(command.clone());
            }
            saved.progress.objectives.push(fresh.progress.objectives.iter().find(|o| o.objective_id == "hines-self-experiment").ok_or_else(restart)?.clone());
            if saved.progress.status == LevelStatus::Won {
                saved.progress.status = LevelStatus::InProgress;
                saved.progress.completed_at_tick = None;
                saved.progress.outcome_label = None;
            }
        }
        // Failure rules are current level configuration, not historical progress.
        saved.progress.failure_rules = fresh.progress.failure_rules.clone();
    }
    if fresh.scene.layered_world.is_none() || saved.scene.layered_world.is_some() {
        return prepare_restored_world(saved);
    }
    saved.scene.validate()?;
    if !saved.layered_world.is_empty() || saved.layered_world_migration.is_some() {
        return Err("legacy snapshot contains unexpected layered evidence".into());
    }
    if saved.character_rooms.iter().any(|(id, room)| {
        !saved.characters.contains_key(id)
            || !(saved.scene.rooms.is_empty() && room == "main"
                || saved.scene.rooms.iter().any(|r| &r.id == room))
    }) || saved.item_rooms.iter().any(|(id, room)| {
        !saved.items.contains_key(id)
            || !(saved.scene.rooms.is_empty() && room == "main"
                || saved.scene.rooms.iter().any(|r| &r.id == room))
    }) || saved
        .virtual_context_stack
        .iter()
        .any(|id| id.trim().is_empty())
    {
        return Err("legacy snapshot has invalid entity-room or stack references".into());
    }
    if saved.characters.values().any(|c| {
        !c.position.x.is_finite()
            || !c.position.y.is_finite()
            || c.mind_graph.nodes.values().any(|n| {
                n.created_at > saved.tick || !n.value.is_finite() || !n.strength.is_finite()
            })
    }) || saved
        .progress
        .completed_at_tick
        .is_some_and(|t| t > saved.tick)
        || saved
            .progress
            .objectives
            .iter()
            .any(|o| o.completed_at_tick.is_some_and(|t| t > saved.tick))
    {
        return Err("legacy snapshot has invalid positions or timestamps".into());
    }
    let receipt = LayeredMigrationReceipt {
        level_id: saved.level_id.clone(),
        migrated_at_tick: saved.tick,
        legacy_in_virtual_context: saved.in_virtual_context,
        legacy_virtual_context_stack: saved.virtual_context_stack.clone(),
        legacy_progress: saved.progress.clone(),
        message_key: "layer.migration.legacy-reset".into(),
    };
    let config = fresh.scene.layered_world.as_ref().unwrap();
    if config
        .actor_ids
        .iter()
        .any(|id| !saved.characters.contains_key(id))
    {
        return Err("legacy snapshot is missing a configured actor".into());
    }
    for (id, character) in &mut fresh.characters {
        if let Some(old) = saved.characters.get(id) {
            let authored_mind = character.mind_graph.clone();
            character.mind_graph = old.mind_graph.clone();
            for (node_id, node) in authored_mind.nodes {
                if character
                    .mind_graph
                    .nodes
                    .values()
                    .any(|n| n.schema_id == node.schema_id)
                {
                    continue;
                }
                if character.mind_graph.nodes.contains_key(&node_id) {
                    return Err("legacy mind collides with required authored node".into());
                }
                character.mind_graph.nodes.insert(node_id, node);
            }
        }
    }
    fresh.tick = saved.tick;
    fresh.seed = saved.seed;
    fresh.paused = saved.paused;
    fresh.time_speed = saved.time_speed;
    fresh.event_log = saved.event_log;
    fresh.pending_commands.clear();
    fresh.pending_events.clear();
    for state in fresh.layered_world.values_mut() {
        state.legacy_in_virtual_context = receipt.legacy_in_virtual_context;
        state.legacy_virtual_context_stack = receipt.legacy_virtual_context_stack.clone();
    }
    if let Some(actor) = fresh.default_actor_id.as_ref() {
        fresh
            .event_log
            .push(crate::models::events::WorldEvent::LayeredWorldChanged {
                actor_id: actor.clone(),
                context_id: config.contexts[0].id.clone(),
                depth: 0,
                kind: "migrated".into(),
                fact: Some(serde_json::to_value(&receipt).map_err(|e| e.to_string())?),
            });
    }
    fresh.layered_world_migration = Some(receipt);
    prepare_restored_world(fresh)
}

/// Shared desktop/MCP restore boundary. Missing optional legacy memory state
/// can observe the actor's current room, but never invents historical receipts.
/// This checks structural consistency, not authenticity against whole-save editing.
pub fn prepare_restored_world(
    mut world: crate::models::world_state::WorldState,
) -> Result<crate::models::world_state::WorldState, String> {
    if world.level_id == "postmodern-vagrant" && world.wayside.is_none() {
        return Err(wayside_restart());
    }
    if world.level_id == "consumerism-magic" && world.economy.markets.get(INK_PRODUCT).is_none_or(|m| m.refill.is_none()) {
        return Err(ink_restart());
    }
    if world.level_id == "ideology" && world.lamp_lab.is_none() {
        return Err(guild_restart());
    }
    if world.level_id == "face-saving" && !world.progress.objectives.iter().any(|o| o.objective_id == COURT_FIRST_RECESS) {
        return Err(court_restart());
    }
    if world.level_id == "chen-sheng-uprising" && !world.progress.objectives.iter().any(|o| o.objective_id == FIRST_CAMP_REPORT) {
        return Err(camp_restart());
    }
    if world.level_id == "crowd" && !world.economy.markets.contains_key("product") {
        return Err(crowd_restart());
    }
    world.scene.validate()?;
    if let Some(receipt) = &world.layered_world_migration {
        if world.scene.layered_world.is_none()
            || receipt.level_id != world.level_id
            || receipt.migrated_at_tick > world.tick
            || receipt.message_key != "layer.migration.legacy-reset"
            || receipt
                .legacy_progress
                .completed_at_tick
                .is_some_and(|t| t > receipt.migrated_at_tick)
            || receipt.legacy_progress.objectives.iter().any(|o| {
                o.completed_at_tick
                    .is_some_and(|t| t > receipt.migrated_at_tick)
            })
        {
            return Err("invalid layered migration receipt".into());
        }
    }
    crate::layered_world::validate_world(&world)?;
    crate::models::scene::normalize_positions(&mut world);
    crate::room_memory::validate_world(&world)?;
    crate::layered_world::initialize(&mut world);
    crate::layered_world::validate_world(&world)?;
    crate::room_memory::initialize(&mut world);
    crate::room_memory::validate_world(&world)?;
    Ok(world)
}

/// Validate a user-visible save slot before it is used as a filesystem name.
/// The same grammar is mirrored by the browser adapter for platform parity.
pub fn validate_save_slot(slot: &str) -> Result<(), String> {
    if slot.is_empty() || slot.len() > 64 {
        return Err("save slot must contain 1 to 64 characters".to_owned());
    }
    if !slot
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err("save slot may only contain letters, numbers, '-' and '_'".to_owned());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::validate_save_slot;

    #[test]
    fn vagrant_prior_win_keeps_its_story_and_needs_real_food_and_a_new_repair() {
        // 3c041b3's actual 8-tick victory. Only event_log was cleared.
        let mut old: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/vagrant-3c041b3-won.json")).unwrap();
        replay_old_wayside(old.clone());
        let g = &mut old.characters.get_mut("protagonist").unwrap().mind_graph;
        g.nodes.get_mut("pro-participation-sense").unwrap().value = 1.0;
        g.edges.get_mut("participation-sense-to-meaning-of-life").unwrap().weight = 1.0;
        replay_old_wayside(old);
    }

    fn replay_old_wayside(old: crate::models::world_state::WorldState) {
        use crate::models::{commands::CommandDTO, progress::LevelStatus, world_state::WorldState};
        const WHO: &str = "protagonist";
        const HOST: &str = "vagrant-leader";
        const EDGE: &str = "participation-sense-to-meaning-of-life";
        assert_eq!(old.progress.status, LevelStatus::Won);
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/postmodern-vagrant");
        let fresh = crate::level_loader::load_level_from_path(&path).unwrap();
        let restore = |w| super::prepare_restored_world_with_authoring(w, Some(fresh.clone())).unwrap();
        let resume = |w: &WorldState| restore(serde_json::from_slice(&serde_json::to_vec(w).unwrap()).unwrap());
        let mut world = restore(old.clone());
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        assert_eq!(world.entity_room(WHO), Some("city"));
        assert_eq!(world.entity_room(HOST), Some("camp"));
        assert_eq!(world.characters[WHO].position.x, old.characters[WHO].position.x);
        assert_eq!(world.progress.command_counts, old.progress.command_counts);
        assert_eq!(serde_json::to_value(&world.wayside).unwrap(), serde_json::to_value(&fresh.wayside).unwrap());
        let graph = &world.characters[WHO].mind_graph;
        assert!(graph.nodes["pro-suicide-attempt"].action.is_none());
        assert_eq!(graph.nodes["pro-grand-narrative-1"].value, 0.0);
        for (id, node) in &old.characters[WHO].mind_graph.nodes { assert_eq!(graph.nodes[id].value, node.value); }
        for (id, edge) in &old.characters[WHO].mind_graph.edges { assert_eq!(graph.edges[id].weight, edge.weight); }
        assert_eq!(world.items["camp-stew"].quantity, 1.0);
        assert!(world.progress.objectives.iter().all(|o| !o.completed && !o.condition.evaluate(&world)));

        let runner = crate::systems::runner::SimulationRunner::new();
        let motor = |w: &mut WorldState, cmd: &str, actor: &str, who: &str, action: &str| {
            let def = w.command_defs.iter().find(|c| c.command_id == cmd).unwrap();
            assert!(crate::command_rules::command_available(def, actor, Some(who), w), "{cmd} unavailable");
            let start = w.tick;
            w.pending_commands.push(CommandDTO { command_id: cmd.into(), actor_id: actor.into(), target_id: Some(who.into()), effects: def.effect_templates.clone() });
            for _ in 0..42 {
                runner.tick(w, 0.5);
                if w.characters[who].mind_graph.action_episodes.iter().any(|e| e.executed_at>start && e.action_id==action && e.choice_arrival.is_some()) { return; }
            }
            panic!("{who} never finished {action}");
        };
        motor(&mut world, "trace-poster-source", "friend", WHO, "pro-read-source");
        assert_eq!(world.characters[WHO].mind_graph.nodes["pro-grand-narrative-1"].value, 0.0);
        for _ in 0..42 {
            let dx = 1730.0 - world.characters[WHO].position.x;
            if dx.abs() < 0.001 { break; }
            crate::movement::move_character(&mut world, WHO, dx.clamp(-40.0, 40.0), 0.0).unwrap();
            runner.tick(&mut world, 0.5);
        }
        let exposure = world.wayside.as_ref().unwrap().exposure.as_ref().unwrap();
        assert_eq!(exposure.before, old.characters[WHO].mind_graph.nodes["pro-hunger"].value);
        assert!(exposure.after > exposure.before);
        motor(&mut world, "offer-camp-stew", HOST, WHO, "pro-eat-stew");
        world = resume(&world);
        assert_eq!(world.items["camp-stew"].quantity, 0.0);
        assert_eq!(world.characters[WHO].mind_graph.edges[EDGE].weight, old.characters[WHO].mind_graph.edges[EDGE].weight);
        motor(&mut world, "invite-at-shelter", HOST, WHO, "pro-rest-at-camp");
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        assert!(world.wayside.as_ref().unwrap().repair.is_none());
        motor(&mut world, "offer-spare-patch", HOST, "vagrant-1", "tao-first-patch");
        motor(&mut world, "invite-at-shelter", HOST, WHO, "pro-repair-shelter");
        assert_eq!(world.progress.status, LevelStatus::Won);
        let evidence = serde_json::to_value(&world.wayside).unwrap();
        let repair = world.wayside.as_ref().unwrap().repair.as_ref().unwrap();
        assert_eq!(repair.meaning_edge_before, old.characters[WHO].mind_graph.edges[EDGE].weight);
        assert_eq!(repair.participation_before, old.characters[WHO].mind_graph.nodes["pro-participation-sense"].value);
        for (before, after) in [(repair.participation_before, repair.participation_after), (repair.meaning_edge_before, repair.meaning_edge_after)] {
            if before == 1.0 { assert_eq!(after, 1.0); } else { assert!(after > before); }
        }
        let participation = repair.participation_after;
        let weight = repair.meaning_edge_after;
        world = resume(&world);
        for _ in 0..4 { runner.tick(&mut world, 0.5); }
        assert_eq!(serde_json::to_value(&world.wayside).unwrap(), evidence);
        assert_eq!(world.characters[WHO].mind_graph.edges[EDGE].weight, weight);
        assert_eq!(world.characters[WHO].mind_graph.nodes["pro-participation-sense"].value, participation);
        assert_eq!(world.items["camp-stew"].quantity, 0.0);
        assert_eq!(world.characters[WHO].mind_graph.action_episodes.iter().filter(|e| e.action_id == "pro-eat-stew").count(), 1);
        assert_eq!(world.characters[WHO].mind_graph.action_episodes.iter().filter(|e| e.action_id == "pro-repair-shelter").count(), 1);
        world.wayside = None;
        assert!(super::prepare_restored_world_with_authoring(world, Some(fresh)).unwrap_err().contains("restart"));
    }

    #[test]
    fn ink_old_shoppers_keep_wallets_but_must_try_use_and_return_in_the_new_book() {
        use crate::models::{commands::CommandDTO, mind_graph::ActionPhysicalOutcome, progress::LevelStatus, world_state::WorldState};
        const ITEM: &str = "magic-product";
        const MERCHANT: &str = "magic-merchant";
        // 602d61f's actual T9 victory via ads, commanded seals and forced sales. Only event_log was cleared.
        let old: WorldState = serde_json::from_str(include_str!("../tests/fixtures/consumerism-602d61f-won.json")).unwrap();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/consumerism-magic");
        let fresh = crate::level_loader::load_level_from_path(&path).unwrap();
        let restore = |w| super::prepare_restored_world_with_authoring(w, Some(fresh.clone())).unwrap();
        let resume = |w: &WorldState| restore(serde_json::from_slice(&serde_json::to_vec(w).unwrap()).unwrap());
        let mut world = restore(old.clone());
        let archive = world.legacy_consumer_book.as_ref().unwrap();
        assert_eq!(archive.book.progress.status, LevelStatus::Won);
        assert_eq!(archive.book.transactions.len(), 3);
        assert_eq!((archive.book.item.quantity, archive.book.asset.supply, archive.book.holdings[MERCHANT]), (97.0, 97.0, 97.0));
        assert_eq!(archive.book.accounts, old.economy.accounts);
        assert_eq!(world.economy.accounts, old.economy.accounts);
        assert_eq!(world.economy.assets[ITEM].supply, 0.0);
        assert!(world.economy.transactions.is_empty() && !world.social_groups.contains_key("magic-brand"));
        assert_eq!(archive.brand_group.as_ref().unwrap().members.len(), 3);
        for id in ["citizen-1", "citizen-2", "citizen-3"] {
            assert_eq!(archive.book.holdings[id], 1.0);
            assert_eq!(archive.signals[id].len(), 2);
            let graph = &world.characters[id].mind_graph;
            assert!(graph.find_by_schema("it:concept/brand-identity").is_none());
            assert!(graph.find_by_schema("it:concept/see-magic-ad").is_none());
            for (key, n) in &old.characters[id].mind_graph.nodes {
                if !archive.signals[id].iter().any(|a| a.instance_id == *key) { assert_eq!(graph.nodes[key].value, n.value); }
            }
            for (key, e) in &old.characters[id].mind_graph.edges {
                if !archive.bindings[id].iter().any(|a| a.edge_id == *key) { assert_eq!(graph.edges[key].weight, e.weight); }
            }
        }
        // Two can afford a first bottle, but after paying 12 the second has only
        // 4: their non-return cannot be an independent, affordable comparison.
        let mut tight = old;
        for (id, cash) in [("citizen-1", 28.0), ("citizen-2", 16.0), ("citizen-3", 4.0)] {
            tight.economy.accounts.insert(id.into(), cash);
        }
        assert!(super::prepare_restored_world_with_authoring(tight.clone(), Some(fresh.clone())).unwrap_err().contains("restart"));
        // Exactly two at the 24 threshold suffice; no top-up for the third.
        tight.economy.accounts.insert("citizen-1".into(), 24.0);
        tight.economy.accounts.insert("citizen-2".into(), 24.0);
        assert_eq!(restore(tight.clone()).economy.accounts, tight.economy.accounts);
        assert!(world.progress.objectives.iter().all(|o| !o.completed && !o.condition.evaluate(&world)));
        let runner = crate::systems::runner::SimulationRunner::new();
        let act = |w: &mut WorldState, id: &str, target: Option<&str>| {
            let def = w.command_defs.iter().find(|c| c.command_id == id).unwrap();
            assert!(crate::command_rules::command_available(def, MERCHANT, target, w), "{id} unavailable");
            w.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: MERCHANT.into(), target_id: target.map(str::to_owned), effects: def.effect_templates.clone() });
            runner.tick(w, 0.5);
        };
        act(&mut world, "craft-product", None);
        for _ in 0..4 { runner.tick(&mut world, 0.5); }
        assert!(world.economy.transactions.is_empty(), "old ad and seal must not sell fresh stock");
        act(&mut world, "cast-magic-ad", Some("citizen-1"));
        let uses = |w: &WorldState| w.characters.values().flat_map(|c| &c.mind_graph.action_episodes)
            .filter(|e| matches!(&e.physical_outcome, Some(ActionPhysicalOutcome::UsedProduct { item_id, .. }) if item_id == ITEM)).count();
        for _ in 0..32 {
            if uses(&world) == 1 { break; }
            runner.tick(&mut world, 0.5);
        }
        assert_eq!(uses(&world), 1);
        let after_use = serde_json::to_value(&world.economy).unwrap();
        world = resume(&world);
        assert_eq!(serde_json::to_value(&world.economy).unwrap(), after_use);
        act(&mut world, "cast-magic-ad", Some("citizen-2"));
        for _ in 0..32 {
            if world.progress.objectives[1].completed { break; }
            runner.tick(&mut world, 0.5);
        }
        assert_eq!(uses(&world), 2);
        act(&mut world, "enhance-brand", Some("citizen-1"));
        act(&mut world, "shutter-ad", None);
        act(&mut world, "craft-product", None);
        act(&mut world, "open-refill-counter", None);
        for _ in 0..32 {
            if world.progress.status == LevelStatus::Won { break; }
            runner.tick(&mut world, 0.5);
        }
        assert_eq!(world.progress.status, LevelStatus::Won);
        let final_book = serde_json::to_value(&world.economy).unwrap();
        world = resume(&world);
        for _ in 0..4 { runner.tick(&mut world, 0.5); }
        assert_eq!(world.economy.transactions.len(), 3);
        assert_eq!(world.economy.transactions.iter().filter(|t| t.buyer_id == "citizen-1").count(), 2);
        assert_eq!(world.economy.accounts["citizen-1"], 64.0);
        assert_eq!(world.economy.accounts["citizen-2"], 76.0);
        assert_eq!(world.economy.accounts["citizen-3"], 88.0);
        assert_eq!(world.economy.accounts[MERCHANT], 164.0);
        assert_eq!(serde_json::to_value(&world.economy.transactions).unwrap(), final_book["transactions"]);
        assert_eq!(world.legacy_consumer_book.unwrap().book.transactions.len(), 3);
    }

    #[test]
    fn guild_old_win_requires_real_matched_trials_and_does_not_relearn_on_restore() {
        use crate::models::{commands::CommandDTO, progress::LevelStatus, world_state::WorldState};
        // 7a816b4's seven-command victory, serialized with only event_log cleared.
        let prior: WorldState = serde_json::from_str(include_str!("../tests/fixtures/ideology-7a816b4-won.json")).unwrap();
        assert_eq!(prior.progress.status, LevelStatus::Won);
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/ideology");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let restore = |w| super::prepare_restored_world_with_authoring(w, Some(authored.clone())).unwrap();
        let roundtrip = |w: &WorldState| restore(serde_json::from_slice(&serde_json::to_vec(w).unwrap()).unwrap());
        let rule = |w: &WorldState| w.characters["believer"].mind_graph.edges["lineage-to-repeat"].weight;
        let mut world = restore(prior.clone());
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        assert_eq!(world.progress.command_counts, prior.progress.command_counts);
        assert!(world.progress.objectives.iter().all(|o| !o.completed && !o.condition.evaluate(&world)));
        assert_eq!(serde_json::to_value(&world.lamp_lab).unwrap(), serde_json::to_value(&authored.lamp_lab).unwrap());
        for (id, old) in &prior.characters {
            let cur = &world.characters[id];
            assert_eq!((cur.position.x, cur.position.y), (old.position.x, old.position.y));
            for (key, node) in &old.mind_graph.nodes {
                assert_eq!(serde_json::to_value(node).unwrap(), serde_json::to_value(&cur.mind_graph.nodes[key]).unwrap());
            }
            for (key, edge) in &old.mind_graph.edges {
                assert_eq!(serde_json::to_value(edge).unwrap(), serde_json::to_value(&cur.mind_graph.edges[key]).unwrap());
            }
        }
        let runner = crate::systems::runner::SimulationRunner::new();
        let motor = |w: &mut WorldState, id: &str, who: &str, expected: &str| {
            let def = w.command_defs.iter().find(|c| c.command_id == id).unwrap();
            assert!(crate::command_rules::command_available(def, "ideologue", Some(who), w), "{id} unavailable");
            let start = w.tick;
            w.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "ideologue".into(), target_id: Some(who.into()), effects: def.effect_templates.clone() });
            for _ in 0..32 {
                runner.tick(w, 0.5);
                if w.characters[who].mind_graph.action_episodes.iter().any(|e|
                    e.executed_at > start && e.action_schema_id == expected && e.choice_arrival.is_some()) { return; }
            }
            panic!("{who} never completed {expected}");
        };
        motor(&mut world, "ask-guild-question", "believer", "it:concept/repeat-lineage-rule");
        motor(&mut world, "try-lamp", "believer", "it:concept/test-lamp");
        world = roundtrip(&world); // One real trial is not comparative evidence.
        let lab = world.lamp_lab.as_ref().unwrap();
        assert_eq!(lab.trials.len(), 1);
        assert!(lab.comparisons.is_empty());
        assert_eq!(rule(&world), rule(&authored));
        motor(&mut world, "try-lamp", "skeptic", "it:concept/test-lamp");
        let book = serde_json::to_value(&world.lamp_lab).unwrap();
        let learned = rule(&world);
        assert!(learned < rule(&authored));
        assert_eq!(world.lamp_lab.as_ref().unwrap().comparisons.len(), 1);
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        let mut missing_book = world.clone();
        missing_book.lamp_lab = None;
        assert!(super::prepare_restored_world_with_authoring(missing_book, Some(authored.clone())).unwrap_err().contains("restart"));
        world = roundtrip(&world);
        for _ in 0..4 { runner.tick(&mut world, 0.5); }
        assert_eq!(serde_json::to_value(&world.lamp_lab).unwrap(), book);
        assert_eq!(rule(&world), learned, "reading the old trial pair must not weaken the edge again");
        motor(&mut world, "ask-guild-question", "believer", "it:concept/check-notebook");
        assert_eq!(world.progress.status, LevelStatus::Won);
    }

    #[test]
    fn court_prior_win_keeps_personal_history_but_only_a_new_stay_costs_stamina() {
        use crate::models::{commands::CommandDTO, progress::LevelStatus, world_state::WorldState};
        use crate::models::scene::CharacterPosture::{Sitting, Standing};
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/face-saving");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let restore = |w| super::prepare_restored_world_with_authoring(w, Some(authored.clone())).unwrap();
        let roundtrip = |w: &WorldState| restore(serde_json::from_slice(&serde_json::to_vec(w).unwrap()).unwrap());
        // Real four-command a2546df victory, with only event_log cleared.
        let prior: WorldState = serde_json::from_str(include_str!("../tests/fixtures/face-a2546df-won.json")).unwrap();
        assert_eq!(prior.progress.status, LevelStatus::Won);
        assert_eq!(prior.characters["minister"].mind_graph.edges["loyalty-to-submit"].weight, 0.7);
        let mut world = restore(prior.clone());
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        assert!(world.progress.objectives.iter().all(|o| !o.completed && !o.condition.evaluate(&world)));
        assert_eq!(world.progress.command_counts, prior.progress.command_counts);
        for (id, old) in &prior.characters {
            let cur = &world.characters[id];
            assert_eq!((cur.position.x, cur.position.y), (authored.characters[id].position.x, 300.0));
            for (key, n) in &old.mind_graph.nodes {
                assert_eq!(serde_json::to_value(n).unwrap(), serde_json::to_value(&cur.mind_graph.nodes[key]).unwrap());
            }
            for (key, e) in &old.mind_graph.edges {
                assert_eq!(serde_json::to_value(e).unwrap(), serde_json::to_value(&cur.mind_graph.edges[key]).unwrap());
            }
            assert!(cur.mind_graph.action_episodes.is_empty());
        }
        let mut moved = prior;
        moved.characters.get_mut("king").unwrap().position.x = 112.0;
        assert_eq!(restore(moved).characters["king"].position.x, 112.0);

        let runner = crate::systems::runner::SimulationRunner::new();
        let act = |w: &mut WorldState, id: &str| {
            let def = w.command_defs.iter().find(|c| c.command_id == id).unwrap();
            assert!(crate::command_rules::command_available(def, "king", Some("minister"), w), "{id} unavailable");
            w.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "king".into(), target_id: Some("minister".into()), effects: def.effect_templates.clone() });
            runner.tick(w, 0.5);
        };
        let stamina = |w: &WorldState| w.characters["minister"].mind_graph.nodes["min-stamina"].value;
        let arrive = |w: &mut WorldState, item: &str, posture| {
            for _ in 0..32 {
                if w.characters["minister"].mind_graph.action_episodes.last()
                    .and_then(|e| e.choice_arrival.as_ref()).is_some_and(|a| a.item_id == item) { break; }
                runner.tick(w, 0.5);
            }
            let pos = &w.characters["minister"].position;
            let receipt = w.characters["minister"].mind_graph.action_episodes.last().and_then(|e| e.choice_arrival.as_ref()).unwrap();
            assert_eq!((receipt.item_id.as_str(), receipt.x, receipt.y, receipt.posture), (item, pos.x, pos.y, posture));
            assert_eq!((pos.x, pos.y, w.character_postures["minister"]), (w.items[item].position.x, 300.0, posture));
        };
        act(&mut world, "ask-court-recess");
        arrive(&mut world, "shaded-walk", Sitting);
        assert!(world.progress.objectives[0].completed);
        act(&mut world, "offer-place-of-honour");
        act(&mut world, "ask-court-recess");
        let shade = world.items["shaded-walk"].position.x;
        let court = world.items["court"].position.x;
        for _ in 0..32 {
            if world.characters["minister"].position.x > shade { break; }
            runner.tick(&mut world, 0.5);
        }
        let between = world.characters["minister"].position.x;
        assert!(shade < between && between < court, "save a real location in transit");
        assert_eq!(stamina(&world), 1.0);
        assert!(world.characters["minister"].mind_graph.action_episodes.iter().all(|e| e.choice_cost.is_none()));
        world = roundtrip(&world);
        assert_eq!(world.characters["minister"].position.x, between);
        arrive(&mut world, "court", Standing);
        assert_eq!(stamina(&world), 0.8);
        world = roundtrip(&world);
        for _ in 0..4 { runner.tick(&mut world, 0.5); }
        assert_eq!(stamina(&world), 0.8, "reloading the same choice must not spend again");
        act(&mut world, "release-from-duty");
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        act(&mut world, "ask-court-recess");
        arrive(&mut world, "shaded-walk", Sitting);
        assert_eq!(world.progress.status, LevelStatus::Won);
        assert_eq!(stamina(&world), 0.8);
        let paid: Vec<_> = world.characters["minister"].mind_graph.action_episodes.iter()
            .filter_map(|e| e.choice_cost.as_ref().map(|cost| (e.action_id.as_str(), cost))).collect();
        assert_eq!(paid.len(), 1);
        assert_eq!((paid[0].0, paid[0].1.resource_schema_id.as_str(), paid[0].1.before, paid[0].1.after),
            ("min-keep-ceremony", "it:concept/stamina", 1.0, 0.8));
    }

    #[test]
    fn chen_old_rally_needs_a_new_personal_choice_after_real_news() {
        use crate::models::{commands::CommandDTO, mind_graph::ActionPhysicalOutcome, progress::LevelStatus, world_state::WorldState};
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/chen-sheng-uprising");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        // 2bc82a6's actual 10-tick all_levels_playable victory. Only event_log was cleared.
        let mut old: WorldState = serde_json::from_str(include_str!("../tests/fixtures/chen-2bc82a6-won.json")).unwrap();
        assert_eq!(old.progress.status, LevelStatus::Won);
        assert_eq!(old.progress.command_counts["rally-troops"], 3);
        old.characters.get_mut("chen-sheng").unwrap().position.x = 77.0; // Actual movement is not an obsolete spawn.
        let restore = |w| super::prepare_restored_world_with_authoring(w, Some(authored.clone())).unwrap();
        let mut world = restore(old.clone());
        assert_eq!(world.characters["chen-sheng"].position.x, 77.0);
        let archive = world.legacy_camp.as_ref().unwrap();
        assert_eq!((archive.migrated_at_tick, archive.progress.status), (old.tick, LevelStatus::Won));
        for id in ["soldier-1", "soldier-2", "soldier-3"] {
            let graph = &world.characters[id].mind_graph;
            let prior = &old.characters[id].mind_graph;
            for node in ["sol-dopamine", "sol-attention", "sol-health", "sol-courage", "sol-hope-of-change"] {
                assert_eq!(serde_json::to_value(&graph.nodes[node]).unwrap(), serde_json::to_value(&prior.nodes[node]).unwrap());
            }
            assert_eq!(world.characters[id].position.x, authored.characters[id].position.x);
            assert_eq!(world.characters[id].position.y, 300.0);
            assert!(!graph.nodes["obs_it_concept_certain-death-if-late"].active);
            assert!(archive.soldiers[id].observations.iter().any(|n| n.schema_id == "it:concept/certain-death-if-late" && n.active));
            assert!(archive.soldiers[id].action_edges.iter().any(|e| e.edge_id == "hope-to-rebel" && e.weight == 0.8));
            assert!(!graph.edges.contains_key("hope-to-rebel"));
            assert_eq!(graph.action_episodes.len(), prior.action_episodes.len());
        }
        assert!(world.progress.objectives.iter().all(|o| !o.completed && !o.condition.evaluate(&world)));
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        let runner = crate::systems::runner::SimulationRunner::new();
        let command = |w: &mut WorldState, id: &str, actor: &str| {
            let def = w.command_defs.iter().find(|c| c.command_id == id).unwrap();
            assert!(crate::command_rules::command_available(def, actor, Some("soldier-1"), w), "{id} unavailable");
            w.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: actor.into(), target_id: Some("soldier-1".into()), effects: def.effect_templates.clone() });
            runner.tick(w, 0.5);
        };
        command(&mut world, "ask-camp-choice", "chen-sheng");
        for _ in 0..5 {
            if world.progress.objectives[0].completed { break; }
            runner.tick(&mut world, 0.5);
        }
        assert!(world.progress.objectives[0].completed);
        command(&mut world, "read-delay-notice", "chen-sheng");
        world = restore(serde_json::from_slice(&serde_json::to_vec(&world).unwrap()).unwrap());
        assert!(!world.progress.objectives[1].completed);
        // The older, weaker obedience belief can yield an earlier refusal. It
        // still isn't a response informed by both speakers, and cannot win later by itself.
        command(&mut world, "ask-camp-choice", "chen-sheng");
        for _ in 0..3 { runner.tick(&mut world, 0.5); }
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        assert!(!world.progress.objectives[2].completed);
        command(&mut world, "discuss-uncertain-future", "wu-guang");
        assert!(world.progress.objectives[1].completed);
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        command(&mut world, "ask-camp-choice", "chen-sheng");
        for _ in 0..5 {
            if world.progress.status == LevelStatus::Won { break; }
            runner.tick(&mut world, 0.5);
        }
        assert_eq!(world.progress.status, LevelStatus::Won);
        let actual: Vec<_> = world.characters["soldier-1"].mind_graph.action_episodes.iter()
            .filter(|e| matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Choice)))
            .map(|e| (e.executed_at, e.action_schema_id.as_str())).collect();
        assert_eq!(actual.first().unwrap().1, "it:concept/surrender");
        assert_eq!(actual.last().unwrap().1, "it:concept/rebel");
        assert!(actual.iter().all(|(tick, _)| *tick > old.tick));
    }

    #[test]
    fn crowd_old_forced_sales_close_the_old_book_and_resume_a_real_factory() {
        use crate::models::{commands::CommandDTO, progress::LevelStatus, world_state::WorldState};
        const OWNER: &str = "player-capitalist";
        const PRODUCT: &str = "product";
        // bf92a40's actual 11-tick all_levels_playable route, serialized with only event_log cleared.
        let mut old: WorldState = serde_json::from_str(include_str!("../tests/fixtures/crowd-bf92a40-won.json")).unwrap();
        assert_eq!(old.progress.status, LevelStatus::Won);
        assert!(super::prepare_restored_world_with_authoring(old.clone(), None).unwrap_err().contains("restart"));
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/crowd");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let restore = |w| super::prepare_restored_world_with_authoring(w, Some(authored.clone())).unwrap();
        let json = |w: &WorldState| serde_json::to_value(w).unwrap();
        let roundtrip = |w: &WorldState| {
            let before = json(w);
            let resumed = restore(serde_json::from_value(before.clone()).unwrap());
            let after = json(&resumed);
            for key in ["economy", "items", "characters"] {
                assert_eq!(after[key], before[key], "restoring a current book changed {key}");
            }
            assert_eq!(resumed.progress.status, w.progress.status);
            assert_eq!(after["legacy_crowd_book"]["transactions"], before["legacy_crowd_book"]["transactions"]);
            resumed
        };
        old.economy.holdings.get_mut("citizen-1").unwrap().insert("keepsake".into(), 3.0);
        let mut world = restore(old.clone());
        let archive = world.legacy_crowd_book.as_ref().unwrap();
        assert_eq!(archive.migrated_at_tick, old.tick);
        assert_eq!(archive.progress.status, LevelStatus::Won);
        assert_eq!((archive.item.quantity, archive.asset.supply), (100.0, 95.0));
        assert_eq!(archive.accounts, old.economy.accounts);
        assert_eq!(archive.holdings[OWNER], 95.0);
        assert_eq!(archive.transactions.len(), 5);
        assert_eq!(archive.transactions.iter().map(|t| t.total_price).sum::<f64>(), 40.0);
        assert_eq!(world.economy.holdings["citizen-1"]["keepsake"], 3.0);
        assert_eq!(world.economy.accounts, authored.economy.accounts);
        assert_eq!(world.economy.assets[PRODUCT].supply, 0.0);
        assert!(world.economy.transactions.is_empty());
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        for (id, prior) in &old.characters {
            let graph = &world.characters[id].mind_graph;
            assert_eq!(serde_json::to_value(&graph.edges).unwrap(), serde_json::to_value(&prior.mind_graph.edges).unwrap());
            assert_eq!(serde_json::to_value(&graph.action_episodes).unwrap(), serde_json::to_value(&prior.mind_graph.action_episodes).unwrap());
            for (node, history) in &prior.mind_graph.nodes {
                assert_eq!(graph.nodes[node].value, history.value);
            }
        }

        let runner = crate::systems::runner::SimulationRunner::new();
        let command = |w: &mut WorldState, id: &str| {
            let def = w.command_defs.iter().find(|c| c.command_id == id).unwrap();
            assert!(crate::command_rules::command_available(def, OWNER, None, w), "{id} unavailable");
            w.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: OWNER.into(), target_id: None, effects: def.effect_templates.clone() });
            runner.tick(w, 0.5);
        };
        // The old real ad memes still create desire; old trades are not purchases.
        command(&mut world, "build-factory");
        assert!(world.economy.transactions.is_empty());
        world = roundtrip(&world);
        command(&mut world, "produce-batch");
        world = roundtrip(&world);
        for _ in 0..20 {
            if world.progress.status == LevelStatus::Won { break; }
            runner.tick(&mut world, 0.5);
        }
        assert_eq!(world.progress.status, LevelStatus::Won);
        assert!(world.economy.transactions.iter().all(|t| t.tick > old.tick));
        assert_eq!(world.economy.transactions.len(), 5);
        assert_eq!(world.economy.accounts[OWNER], 40.0);
        assert_eq!(world.economy.markets[PRODUCT].units_produced, 5);
        roundtrip(&world);
    }

    #[test]
    fn wave_previous_win_keeps_paid_history_but_requires_actual_dismissal_and_gestures() {
        use crate::models::{commands::CommandDTO, progress::LevelStatus, world_state::WorldState};
        // b507a5c's all_levels_playable The Wave route, serialized with event_log cleared.
        let old: WorldState = serde_json::from_str(include_str!("../tests/fixtures/wave-b507a5c-won.json")).unwrap();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/the-wave");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let restore = |save| super::prepare_restored_world_with_authoring(save, Some(authored.clone())).unwrap();
        let mut world = restore(old.clone());
        assert_eq!(old.progress.status, LevelStatus::Won);
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        assert!(world.progress.completed_at_tick.is_none() && world.progress.outcome_label.is_none());
        assert!(world.dismissed_groups.is_empty());
        for prior in &old.progress.objectives {
            let current = world.progress.objectives.iter().find(|o| o.objective_id == prior.objective_id).unwrap();
            assert!(current.completed && current.condition.evaluate(&world));
            assert_eq!(current.completed_at_tick, prior.completed_at_tick);
        }
        let objective = world.progress.objectives.iter().find(|o| o.objective_id == "observe-gesture-after-dismissal").unwrap();
        assert!(!objective.completed && !objective.condition.evaluate(&world));
        let mut retained_characters = world.characters.clone();
        for member in ["tim", "student-a", "student-b"] {
            retained_characters.get_mut(member).unwrap().mind_graph.nodes.remove(&format!("{member}-keep-group-gesture")).unwrap();
        }
        // Includes every resource, learned edge weight, social credit and physical outcome.
        assert_eq!(serde_json::to_value(retained_characters).unwrap(), serde_json::to_value(&old.characters).unwrap());
        assert_eq!(serde_json::to_value(&world.items).unwrap(), serde_json::to_value(&old.items).unwrap());

        let mut missing_evidence = old;
        missing_evidence.characters.get_mut("tim").unwrap().mind_graph.action_episodes.clear();
        let unverified = restore(missing_evidence);
        for id in ["enforce-obedience", "produce-exclusion"] {
            assert!(!unverified.progress.objectives.iter().find(|o| o.objective_id == id).unwrap().completed);
        }

        let runner = crate::systems::runner::SimulationRunner::new();
        runner.tick(&mut world, 0.5);
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        let dismiss = world.command_defs.iter().find(|c| c.command_id == "dismiss-wave").unwrap();
        assert!(crate::command_rules::command_available(dismiss, "teacher-wenger", None, &world));
        world.pending_commands.push(CommandDTO {
            command_id: dismiss.command_id.clone(), actor_id: "teacher-wenger".into(),
            target_id: None, effects: dismiss.effect_templates.clone(),
        });
        runner.tick(&mut world, 0.5);
        assert_eq!(world.dismissed_groups["the-wave"], world.tick);
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        world = restore(serde_json::from_value(serde_json::to_value(&world).unwrap()).unwrap());
        for _ in 0..6 {
            if world.progress.status == LevelStatus::Won { break; }
            runner.tick(&mut world, 0.5);
        }
        assert_eq!(world.progress.status, LevelStatus::Won);
        assert!(world.progress.objectives.iter().find(|o| o.objective_id == "observe-gesture-after-dismissal").unwrap().condition.evaluate(&world));
    }

    #[test]
    fn illusion_previous_win_migrates_without_inventing_escape() {
        use crate::models::progress::LevelStatus;
        let old: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/illusion-30c1f53-won.json")).unwrap();
        let old_mind = old.characters["trapped-person"].mind_graph.clone();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/illusion-trap");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let extreme: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/illusion-30c1f53-extreme-won.json")).unwrap();
        let mut extreme = super::prepare_restored_world_with_authoring(extreme, Some(authored.clone())).unwrap();
        let name = extreme.command_defs.iter().find(|c| c.command_id == "call-name").unwrap();
        extreme.pending_commands.push(crate::models::commands::CommandDTO { command_id: "call-name".into(), actor_id: "illusionist".into(), target_id: Some("trapped-person".into()), effects: name.effect_templates.clone() });
        let extreme_runner = crate::systems::runner::SimulationRunner::new();
        for _ in 0..4 { extreme_runner.tick(&mut extreme, 0.5); }
        assert_eq!(extreme.layered_world["trapped-person"].context_id, "dream-room", "extreme legacy prematurely escaped without stay");
        let mut world = super::prepare_restored_world_with_authoring(old, Some(authored.clone())).unwrap();
        assert_eq!(world.progress.status, LevelStatus::InProgress);
        assert!(world.progress.objectives.iter().all(|o| !o.completed));
        for (id, node) in old_mind.nodes { assert_eq!(world.characters["trapped-person"].mind_graph.nodes[&id].value, node.value); }
        for (id, edge) in old_mind.edges { assert_eq!(world.characters["trapped-person"].mind_graph.edges[&id].weight, edge.weight); }
        assert_eq!(world.layered_world["trapped-person"].context_id, "dream-room");
        let immersed = serde_json::to_string(&world).unwrap();
        world = super::prepare_restored_world_with_authoring(serde_json::from_str(&immersed).unwrap(), Some(authored.clone())).unwrap();
        assert_eq!(world.layered_world["trapped-person"].transitions.len(), 1);
        let runner = crate::systems::runner::SimulationRunner::new();
        let act = |world: &mut crate::models::world_state::WorldState, id: &str, actor: &str, target: Option<&str>| {
            let def = world.command_defs.iter().find(|c| c.command_id == id).unwrap();
            assert!(crate::command_rules::command_available(def, actor, target, world), "{id} unavailable");
            world.pending_commands.push(crate::models::commands::CommandDTO { command_id: id.into(), actor_id: actor.into(), target_id: target.map(str::to_owned), effects: def.effect_templates.clone() });
            runner.tick(world, 0.5);
            for _ in 0..3 { if world.progress.status == LevelStatus::Won { break; } runner.tick(world, 0.5); }
        };
        assert!(extreme.progress.objectives[0].completed, "extreme legacy did not actually choose stay");
        assert!(!extreme.items.contains_key("illusion-world"));
        act(&mut extreme, "trigger-memory-fragment", "illusionist", Some("trapped-person"));
        act(&mut extreme, "call-name", "illusionist", Some("trapped-person"));
        assert_eq!(extreme.layered_world["trapped-person"].context_id, "waking-room");
        for _ in 0..4 { crate::movement::move_character(&mut extreme, "trapped-person", 40.0, 0.0).unwrap(); }
        act(&mut extreme, "observe-real-danger", "trapped-person", None);
        assert_eq!(extreme.progress.status, LevelStatus::Won);
        act(&mut world, "call-name", "illusionist", Some("trapped-person"));
        assert!(world.progress.objectives[0].completed, "stay missing: {:?}", world.characters["trapped-person"].mind_graph);
        act(&mut world, "trigger-memory-fragment", "illusionist", Some("trapped-person"));
        act(&mut world, "call-name", "illusionist", Some("trapped-person"));
        assert_eq!(world.layered_world["trapped-person"].context_id, "waking-room");
        assert_eq!(world.characters["trapped-person"].mind_graph.nodes["tp-illusion-veil"].value, 0.0);
        let saved = serde_json::to_string(&world).unwrap();
        world = super::prepare_restored_world_with_authoring(serde_json::from_str(&saved).unwrap(), Some(authored)).unwrap();
        assert_eq!(world.layered_world["trapped-person"].context_id, "waking-room");
        assert_eq!(world.characters["trapped-person"].mind_graph.nodes["tp-illusion-veil"].value, 0.0);
        for _ in 0..4 { crate::movement::move_character(&mut world, "trapped-person", 40.0, 0.0).unwrap(); }
        act(&mut world, "observe-real-danger", "trapped-person", None);
        assert_eq!(world.progress.status, LevelStatus::Won);
    }


    #[test]
    fn trigger_previous_win_preserves_world_without_inventing_descent() {
        use crate::models::progress::LevelStatus;
        // Generated by 67da26c's real authored command route; only event_log was removed.
        let old: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/trigger-67da26c-won.json")).unwrap();
        assert_eq!(old.progress.status, LevelStatus::Won);
        let old_characters = old.characters.clone();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/trigger-addiction");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let mut empty = old.clone();
        empty.characters.get_mut("enemy-target").unwrap().mind_graph.find_by_schema_mut("it:concept/health").unwrap().value = 0.0;
        assert!(super::prepare_restored_world_with_authoring(empty, Some(authored.clone())).unwrap_err().contains("restart"));
        let mut restored = super::prepare_restored_world_with_authoring(old, Some(authored)).unwrap();
        assert_eq!(restored.progress.status, LevelStatus::InProgress);
        for (id, character) in old_characters {
            let current = &restored.characters[&id];
            assert_eq!(current.position.x, character.position.x);
            assert_eq!(current.position.y, character.position.y);
            for (node_id, node) in character.mind_graph.nodes { assert_eq!(current.mind_graph.nodes[&node_id].value, node.value); }
            for (edge_id, edge) in character.mind_graph.edges { assert_eq!(current.mind_graph.edges[&edge_id].weight, edge.weight); }
        }
        assert!(restored.progress.objectives.iter().all(|o| !o.completed));
        assert!(restored.layered_world.values().all(|s| s.stack.is_empty() && s.transitions.is_empty()));
        let runner = crate::systems::runner::SimulationRunner::new();
        let perform = |world: &mut crate::models::world_state::WorldState, id: &str| {
            let def = world.command_defs.iter().find(|c| c.command_id == id).unwrap();
            assert!(crate::command_rules::command_available(def, "player-agent", Some("enemy-target"), world), "{id} unavailable");
            world.pending_commands.push(crate::models::commands::CommandDTO { command_id: id.into(), actor_id: "player-agent".into(), target_id: Some("enemy-target".into()), effects: def.effect_templates.clone() });
            runner.tick(world, 0.5);
            for _ in 0..4 { if world.progress.status == LevelStatus::Won { break; } runner.tick(world, 0.5); }
        };
        perform(&mut restored, "present-story-token");
        assert!(restored.progress.objectives.iter().find(|o| o.objective_id == "guard-holds-post").unwrap().completed, "old world did not choose guard: {:?}", restored.characters["enemy-target"].mind_graph.action_episodes);
        perform(&mut restored, "cast-game-meme");
        perform(&mut restored, "present-story-token");
        assert!(restored.progress.objectives.iter().find(|o| o.objective_id == "guard-enters-story").unwrap().completed);
        perform(&mut restored, "erase-board-piece");
        assert_eq!(restored.progress.status, LevelStatus::Won);
    }


    #[test]
    fn internet_previous_win_requires_real_new_choices() {
        use crate::models::progress::LevelStatus;
        let old: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/internet-c730674-won.json")).unwrap();
        assert_eq!(old.progress.status, LevelStatus::Won);
        let old_position = old.characters["addict-teen"].position.clone();
        let old_nodes = old.characters["addict-teen"].mind_graph.nodes.clone();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/internet-addict");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let old_edges = old.characters["addict-teen"].mind_graph.edges.clone();
        let mut restored = super::prepare_restored_world_with_authoring(old, Some(authored)).unwrap();
        assert_eq!(restored.progress.status, LevelStatus::InProgress);
        assert_eq!(restored.characters["addict-teen"].position.x, old_position.x);
        assert_eq!(restored.characters["addict-teen"].position.y, old_position.y);
        for (id, old_node) in old_nodes { assert_eq!(restored.characters["addict-teen"].mind_graph.nodes[&id].value, old_node.value); }
        for (id, edge) in old_edges { assert_eq!(restored.characters["addict-teen"].mind_graph.edges[&id].weight, edge.weight); }
        assert!(restored.characters.contains_key("real-friend"));
        assert!(restored.command_defs.iter().any(|c| c.command_id == "game-invitation"));
        assert_eq!(restored.default_actor_id.as_deref(), Some("real-friend"));
        assert!(restored.progress.objectives.iter().all(|o| !o.completed && !o.condition.evaluate(&restored)));
        let runner = crate::systems::runner::SimulationRunner::new();
        let perform = |world: &mut crate::models::world_state::WorldState, id: &str| {
            assert!(crate::command_rules::command_available(world.command_defs.iter().find(|c| c.command_id == id).unwrap(), "real-friend", Some("addict-teen"), world), "{id} unavailable");
            let def = world.command_defs.iter().find(|c| c.command_id == id).unwrap();
            world.pending_commands.push(crate::models::commands::CommandDTO { command_id: id.into(), actor_id: "real-friend".into(), target_id: Some("addict-teen".into()), effects: def.effect_templates.clone() });
            runner.tick(world, 0.5);
            for _ in 0..4 { if world.progress.status == LevelStatus::Won { break; } runner.tick(world, 0.5); }
        };
        perform(&mut restored, "game-invitation");
        assert!(restored.progress.objectives.iter().find(|o| o.objective_id == "observe-game-choice").unwrap().completed, "old save failed baseline game choice; episodes={:?}", restored.characters["addict-teen"].mind_graph.action_episodes);
        for id in ["show-real-world", "build-real-meaning", "build-real-meaning", "cut-game-connection", "cut-game-connection", "cut-game-connection", "cut-game-connection", "show-real-world", "game-invitation", "show-real-world", "game-invitation", "show-real-world", "game-invitation"] { perform(&mut restored, id); }
        assert_eq!(restored.progress.status, LevelStatus::Won, "old save failed actual new route: objectives={:?}", restored.progress.objectives);
    }


    #[test]
    fn billi_previous_win_preserves_food_learning_for_two_button_upgrade() {
        use crate::models::progress::LevelStatus;
        let prior: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/billi-f58a20a-won.json")).unwrap();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/smart-cat");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let old_graph = &prior.characters["cat-billi"].mind_graph;
        let old_episodes = old_graph.action_episodes.len();
        let old_edges = serde_json::to_value(&old_graph.edges).unwrap();
        let old_hunger = old_graph.nodes["cat-hunger"].value;
        let restored = super::prepare_restored_world_with_authoring(prior, Some(authored)).unwrap();
        let graph = &restored.characters["cat-billi"].mind_graph;
        assert_eq!(restored.progress.status, LevelStatus::InProgress);
        assert_eq!(graph.action_episodes.len(), old_episodes);
        assert_eq!(graph.nodes["cat-hunger"].value, old_hunger);
        for (id, edge) in old_edges.as_object().unwrap() { assert_eq!(&serde_json::to_value(&graph.edges[id]).unwrap(), edge); }
        assert!(graph.nodes.contains_key("cat-press-catnip-button"));
        let food = restored.progress.objectives.iter().find(|o| o.objective_id == "verify-cat-action").unwrap();
        assert!(!food.completed);
        assert!(!food.condition.evaluate(&restored), "old single-button episodes cannot prove a two-need choice");
        assert!(!restored.progress.objectives.iter().find(|o| o.objective_id == "verify-catnip-choice").unwrap().completed);
    }

    #[test]
    fn pavlov_legacy_win_preserves_progress_and_requires_new_discrimination() {
        use crate::models::progress::LevelStatus;
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/pavlov");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        let mut old = authored.clone();
        old.progress.objectives.retain(|o| o.objective_id != "verify-slow-discrimination");
        old.command_defs.retain(|c| c.command_id != "ring-slow-metronome");
        for id in ["fast-metronome", "slow-metronome"] { old.items.get_mut(id).unwrap().schema_type = "schema:Product".into(); }
        old.progress.objectives[0].completed = true;
        old.progress.status = LevelStatus::Won;
        old.characters.get_mut("dog").unwrap().mind_graph.nodes.get_mut("dog-hunger").map(|n| n.value = 0.37);
        let restored = super::prepare_restored_world_with_authoring(old, Some(authored)).unwrap();
        assert_eq!(restored.progress.status, LevelStatus::InProgress);
        assert!(restored.progress.objectives[0].completed);
        assert!(!restored.progress.objectives.iter().find(|o| o.objective_id == "verify-slow-discrimination").unwrap().completed);
        assert!(restored.command_defs.iter().any(|c| c.command_id == "ring-slow-metronome"));
        assert_eq!(restored.items["fast-metronome"].schema_type, "it:entity-type/fast-metronome");
    }

    #[test]
    fn offered_item_save_rejects_legacy_and_preserves_historical_decision() {
        use crate::models::commands::CommandDTO;
        use crate::models::mind_graph::ActionPhysicalOutcome;
        use crate::models::mind_node::OfferedItemDecision;
        use crate::systems::runner::SimulationRunner;
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../assets/levels/water-is-poison");
        let authored = crate::level_loader::load_level_from_path(&path).unwrap();
        // Produced by running dbb1c2e's authored water level to victory with the current engine.
        let prior: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/water-dbb1c2e-won.json")).unwrap();
        let mut legacy = authored.clone();
        legacy.progress.objectives[1].condition = crate::models::progress::LevelCondition::CommandUsed { command_id: "offer-water".into(), min_count: 1, distinct_targets: 0 };
        legacy.progress.status = crate::models::progress::LevelStatus::Won;
        assert!(super::prepare_restored_world_with_authoring(legacy, Some(authored.clone())).unwrap_err().contains("restart"));
        let mut saved = authored.clone();
        saved.progress.objectives[1].completed = true;
        assert!(super::prepare_restored_world_with_authoring(saved.clone(), Some(authored.clone())).unwrap_err().contains("required choices"));
        saved.progress.objectives[1].completed = false;
        let runner = SimulationRunner::new();
        let self_experiment = |world: &mut crate::models::world_state::WorldState| {
            for id in ["self-mind-stamp", "self-drink-water"] {
                let def = world.command_defs.iter().find(|c| c.command_id == id).unwrap();
                world.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "hines".into(), target_id: None, effects: def.effect_templates.clone() });
                runner.tick(world, 0.5);
            }
            for _ in 0..3 { runner.tick(world, 0.5); }
        };
        for id in ["activate-mind-stamp", "offer-water"] {
            let definition = saved.command_defs.iter().find(|c| c.command_id == id).unwrap();
            saved.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "hines".into(), target_id: Some("subject".into()), effects: definition.effect_templates.clone() });
            runner.tick(&mut saved, 0.5);
        }
        runner.tick(&mut saved, 0.5);
        assert!(saved.characters["subject"].mind_graph.action_episodes.iter().any(|e| matches!(e.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Decline, .. }))));
        assert!(saved.progress.objectives[1].completed);
        assert!(prior.command_defs.iter().find(|c| c.command_id == "offer-dry-food").unwrap().effect_templates.iter().any(|e| matches!(e, crate::models::commands::CommandEffect::ModifyNodeValue { .. })));
        assert_eq!(prior.progress.status, crate::models::progress::LevelStatus::Won);
        let prior_water = prior.items["water"].quantity;
        let prior_position = prior.characters["subject"].position.clone();
        let prior_edges = prior.characters["subject"].mind_graph.edges.len();
        let prior_weight = prior.characters["subject"].mind_graph.edges["rational-to-drink"].weight;
        let serialized = serde_json::to_string(&prior).unwrap();
        let mut migrated = super::prepare_restored_world_with_authoring(serde_json::from_str(&serialized).unwrap(), Some(authored.clone())).unwrap();
        assert_eq!(migrated.items["water"].quantity, prior_water);
        assert_eq!(migrated.characters["subject"].position.x, prior_position.x);
        assert_eq!(migrated.characters["subject"].position.y, prior_position.y);
        assert!(migrated.characters["subject"].mind_graph.edges.len() >= prior_edges);
        assert_eq!(migrated.characters["subject"].mind_graph.edges["rational-to-drink"].weight, prior_weight);
        assert_eq!(migrated.items["wet-bread"].quantity, 1.0);
        assert_eq!(migrated.items["dry-food"].quantity, 0.0);
        assert!(!migrated.progress.objectives.iter().find(|o| o.objective_id == "dry-food-consumed").unwrap().completed);
            assert_eq!(migrated.progress.status, crate::models::progress::LevelStatus::InProgress);
            for (id, target) in [("offer-wet-bread", Some("subject")), ("dry-bread", None), ("offer-dry-food", Some("subject"))] {
                let def = migrated.command_defs.iter().find(|c| c.command_id == id).unwrap();
                migrated.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "hines".into(), target_id: target.map(str::to_owned), effects: def.effect_templates.clone() });
                runner.tick(&mut migrated, 0.5);
                if id == "offer-wet-bread" { runner.tick(&mut migrated, 0.5); }
            }
            runner.tick(&mut migrated, 0.5);
            self_experiment(&mut migrated);
            assert_eq!(migrated.progress.status, crate::models::progress::LevelStatus::Won, "hines: {:?}", migrated.characters["hines"].mind_graph);
        let mut winner = saved.clone();
        for (id, target) in [("offer-wet-bread", Some("subject")), ("dry-bread", None), ("offer-dry-food", Some("subject"))] {
            let definition = winner.command_defs.iter().find(|c| c.command_id == id).unwrap();
            winner.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "hines".into(), target_id: target.map(str::to_owned), effects: definition.effect_templates.clone() });
            runner.tick(&mut winner, 0.5);
            if id == "offer-wet-bread" { runner.tick(&mut winner, 0.5); }
        }
        for id in std::iter::repeat_n("attempt-rational-persuasion", 7).chain(["offer-water"]) {
            let definition = winner.command_defs.iter().find(|c| c.command_id == id).unwrap();
            winner.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "hines".into(), target_id: Some("subject".into()), effects: definition.effect_templates.clone() });
            runner.tick(&mut winner, 0.5);
        }
        runner.tick(&mut winner, 0.5);
        self_experiment(&mut winner);
        assert_eq!(winner.progress.status, crate::models::progress::LevelStatus::Won);
        winner.progress.failure_rules.clear();
        let winner = super::prepare_restored_world_with_authoring(winner, Some(authored.clone())).unwrap();
        assert_eq!(winner.progress.status, crate::models::progress::LevelStatus::Won);
        assert!(!winner.progress.failure_rules.is_empty());
        let old_bread: crate::models::world_state::WorldState = serde_json::from_str(include_str!("../tests/fixtures/water-bread-b8c37ac-won.json")).unwrap();
        let old_water = old_bread.items["water"].quantity;
        let old_position = old_bread.characters["subject"].position.clone();
        let old_weight = old_bread.characters["subject"].mind_graph.edges["rational-to-drink"].weight;
        let mut resumed = super::prepare_restored_world_with_authoring(old_bread, Some(authored.clone())).unwrap();
        assert_eq!(resumed.progress.status, crate::models::progress::LevelStatus::InProgress);
        assert_eq!(resumed.items["water"].quantity, old_water);
        assert_eq!(resumed.characters["subject"].position.x, old_position.x);
        assert_eq!(resumed.characters["subject"].mind_graph.edges["rational-to-drink"].weight, old_weight);
        assert!(!resumed.progress.objectives.iter().find(|o| o.objective_id == "hines-self-experiment").unwrap().completed);
        for id in ["self-mind-stamp", "self-drink-water"] {
            let def = resumed.command_defs.iter().find(|c| c.command_id == id).unwrap();
            resumed.pending_commands.push(CommandDTO { command_id: id.into(), actor_id: "hines".into(), target_id: None, effects: def.effect_templates.clone() });
            runner.tick(&mut resumed, 0.5);
        }
        for _ in 0..5 {
            if resumed.items["hines-water"].quantity == 0.0 { break; }
            runner.tick(&mut resumed, 0.5);
        }
        assert_eq!(resumed.items["hines-water"].quantity, 0.0);
        let snapshot = serde_json::to_string(&resumed).unwrap();
        resumed = super::prepare_restored_world_with_authoring(serde_json::from_str(&snapshot).unwrap(), Some(authored.clone())).unwrap();
        for _ in 0..4 { runner.tick(&mut resumed, 0.5); }
        assert_eq!(resumed.items["hines-water"].quantity, 0.0);
        assert_eq!(resumed.characters["hines"].mind_graph.action_episodes.iter().filter(|e| matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Regurgitated { .. }))).count(), 1);
        assert_eq!(resumed.progress.status, crate::models::progress::LevelStatus::Won);
        saved.progress.failure_rules.clear();
        saved.items.get_mut("water").unwrap().quantity = 0.0;
        let json = serde_json::to_string(&saved).unwrap();
        let mut restored = super::prepare_restored_world_with_authoring(serde_json::from_str(&json).unwrap(), Some(authored)).unwrap();
        assert!(restored.progress.objectives[1].completed);
        assert!(restored.characters["subject"].mind_graph.action_episodes.iter().any(|e| matches!(e.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: OfferedItemDecision::Decline, .. }))));
        assert!(!restored.progress.failure_rules.is_empty());
        runner.tick(&mut restored, 0.5);
        assert_eq!(restored.progress.status, crate::models::progress::LevelStatus::Lost);
    }

    #[test]
    fn rejects_path_traversal_and_accepts_portable_names() {
        assert!(validate_save_slot("pavlov-tick42").is_ok());
        assert!(validate_save_slot("slot_01").is_ok());
        assert!(validate_save_slot("../escape").is_err());
        assert!(validate_save_slot("a/b").is_err());
        assert!(validate_save_slot("").is_err());
    }
}
