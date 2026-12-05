use super::System;
use crate::models::events::WorldEvent;
use crate::models::mind_node::{ActionPhysicalEffect, NodeType};
use crate::models::social::{gesture_window, identity_drive};
use crate::models::world_state::WorldState;

/// System #19: Competitive action selection.
/// Among all active Action nodes, picks the one with highest weighted score.
/// Only one action can be selected per tick per character.
/// Key for: 聪明猫 (competing button-pressing actions)
pub struct ActionSelectionSystem;

impl System for ActionSelectionSystem {
    fn name(&self) -> &'static str {
        "ActionSelectionSystem"
    }

    fn run(&self, state: &mut WorldState, _dt: f64) {
        let purchase_drives: std::collections::HashMap<_, _> = state.economy.markets.keys()
            .flat_map(|item| state.characters.keys().map(move |id| (id.clone(), item.clone())))
            .map(|(id,item)| { let drive = super::economy::purchase_drive(state, &id, &item); ((id,item), drive) })
            .collect();
        let usable: std::collections::HashSet<_> = purchase_drives.keys().filter(|(who,item)|
            super::refill::ready_to_use(state,who,item).is_some()).cloned().collect();
        let exclusion_cues: std::collections::BTreeMap<_, _> = state.characters.iter().flat_map(|(id, c)| c.mind_graph.nodes.values().filter(|n| n.action.as_ref().is_some_and(|a| matches!(a.physical_effect, Some(crate::models::mind_node::ActionPhysicalEffect::SocialExclusion { .. })))).map(|n| ((id.clone(), n.instance_id.clone()), crate::models::social::exclusion_stimulus(state, id, &n.instance_id))).collect::<Vec<_>>()).collect();
        let items = &state.items;
        let mut blocked_wayside = std::collections::HashSet::new();
        if let Some(w) = &state.wayside {
            for (id,c) in &state.characters {
                let g=&c.mind_graph;
                for n in g.nodes.values().filter(|n| n.action.as_ref().is_some_and(|a| a.wayside_act.is_some())) {
                    if !g.action_stimulus(&n.instance_id,state.tick).is_some_and(|q| w.allowed(state,id,n,&q,&g.choice_inputs(&n.instance_id,state.tick))) {
                        blocked_wayside.insert((id.clone(),n.instance_id.clone()));
                    }
                }
            }
        }
        let depths: std::collections::BTreeMap<_, _> = state.characters.keys()
            .map(|id| (id.clone(), crate::layered_world::depth(state, id))).collect();
        for character in state.characters.values_mut() {
            let character_id = character.id.clone();
            let graph = &mut character.mind_graph;
            graph.pending_action_request = None;

            // Learned predictors can make a previously unavailable voluntary
            // action eligible. Authored strength, demonstration commands and
            // zero-weight repertoire maps cannot fabricate action execution.
            let learned_drive: Vec<(String, f64)> = graph
                .nodes
                .values()
                .filter(|node| {
                    node.node_type == NodeType::Action
                        && node.action.as_ref().is_some_and(|action| !action.innate)
                })
                .filter_map(|node| {
                    let action = node.action.as_ref()?;
                    if action.wayside_act.is_some() && blocked_wayside.contains(&(character_id.clone(),node.instance_id.clone())) {
                        return Some((node.instance_id.clone(),0.));
                    }
                    if let Some(ActionPhysicalEffect::PurchaseProduct { item_id }) = &action.physical_effect {
                        return Some((node.instance_id.clone(), purchase_drives.get(&(character_id.clone(), item_id.clone())).copied().unwrap_or_default()));
                    }
                    if let Some(ActionPhysicalEffect::UseProduct {item_id}) = &action.physical_effect {
                        return Some((node.instance_id.clone(), if usable.contains(&(character_id.clone(),item_id.clone())) {1.} else {0.}));
                    }
                    if action.instruction_cue.as_ref().and_then(|cue| cue.group_context.as_ref())
                        .is_some_and(|id| state.dismissed_groups.contains_key(id)) {
                        return Some((node.instance_id.clone(), 0.0));
                    }
                    if let Some(effect @ ActionPhysicalEffect::KeepGroupGesture { group_id, .. }) = &action.physical_effect {
                        let drive = gesture_window(graph, group_id, &state.dismissed_groups, state.tick)
                            .map_or(0.0, |_| identity_drive(graph, effect));
                        return Some((node.instance_id.clone(), drive));
                    }
                    if node.action.as_ref().is_some_and(|a| a.graph_driven) {
                        if node.reality_layer != depths[&character_id] || node.costs.iter()
                            .any(|cost| graph.resource_value(&cost.resource_schema_id) < cost.amount) {
                            return Some((node.instance_id.clone(), 0.0));
                        }
                        let drive = if graph.action_stimulus(&node.instance_id, state.tick).is_some() {
                            graph.edges.values().filter(|edge| edge.target_instance_id == node.instance_id)
                                .filter_map(|edge| graph.nodes.get(&edge.source_instance_id)
                                    .filter(|source| source.active && source.attended)
                                    .map(|source| match edge.polarity {
                                        crate::models::mind_node::Polarity::Excitatory => edge.weight * source.value,
                                        crate::models::mind_node::Polarity::Inhibitory => -edge.weight * source.value,
                                    })).sum::<f64>().clamp(0.0, 1.0)
                        } else { 0.0 };
                        return Some((node.instance_id.clone(), drive));
                    }
                    if !graph.need_directed_action_available(&node.instance_id, state.tick) {
                        return Some((node.instance_id.clone(), 0.0));
                    }
                    if !graph.offered_item_available(&node.instance_id, items, state.tick) {
                        return Some((node.instance_id.clone(), 0.0));
                    }
                    if exclusion_cues
                        .get(&(character_id.clone(), node.instance_id.clone()))
                        .is_some_and(|cue| cue.is_none())
                    {
                        return Some((node.instance_id.clone(), 0.0));
                    }
                    let learned: Vec<_> = graph
                        .edges
                        .values()
                        .filter(|edge| {
                            edge.learnable
                                && edge.evidence.co_occurrence_count > 0
                                && edge.target_instance_id == node.instance_id
                        })
                        .collect();
                    let instructed = node.action.as_ref().is_some_and(|a| {
                        a.instruction_cue.is_some() || a.physical_effect.is_some()
                    });
                    if learned.is_empty() && !instructed {
                        return None;
                    }
                    let drive = learned
                        .iter()
                        .map(|edge| {
                            graph
                                .nodes
                                .get(&edge.source_instance_id)
                                .filter(|source| source.active && source.attended)
                                .map_or(0.0, |source| match edge.polarity {
                                    crate::models::mind_node::Polarity::Excitatory => {
                                        edge.weight * source.value
                                    }
                                    crate::models::mind_node::Polarity::Inhibitory => {
                                        -edge.weight * source.value
                                    }
                                })
                        })
                        .fold(0.0_f64, |total, input| total + input)
                        .clamp(0.0, 1.0);
                    let cue_drive = exclusion_cues
                        .get(&(character_id.clone(), node.instance_id.clone()))
                        .cloned()
                        .unwrap_or_else(|| graph.action_stimulus(&node.instance_id, state.tick))
                        .and_then(|stimulus| graph.nodes.get(&stimulus.observation_instance_id))
                        .map_or(0.0, |cue| cue.value);
                    Some((
                        node.instance_id.clone(),
                        if graph.regurgitation_source(&node.instance_id).is_some_and(|source| source.executed_at < state.tick) { graph.regurgitation_drive(&node.instance_id) } else { (drive + cue_drive).clamp(0.0, 1.0) },
                    ))
                })
                .collect();
            for (action_id, drive) in learned_drive {
                let node = graph.nodes.get_mut(&action_id).unwrap();
                let old_value = node.value;
                let was_active = node.active;
                node.value = drive;
                node.active = if node.action.as_ref().is_some_and(|a| matches!(
                    a.physical_effect, Some(ActionPhysicalEffect::KeepGroupGesture { .. } | ActionPhysicalEffect::PurchaseProduct { .. }))) {
                    // This action's authored need and weight thresholds are checked by identity_drive.
                    drive > 0.0
                } else { drive >= 0.3 };
                if (node.value - old_value).abs() > 1e-8 {
                    state.pending_events.push(WorldEvent::NodeValueChanged {
                        character_id: character_id.clone(),
                        instance_id: action_id.clone(),
                        old_value,
                        new_value: node.value,
                    });
                }
                if node.active != was_active {
                    state.pending_events.push(if node.active {
                        WorldEvent::NodeActivated {
                            character_id: character_id.clone(),
                            instance_id: action_id,
                        }
                    } else {
                        WorldEvent::NodeDeactivated {
                            character_id: character_id.clone(),
                            instance_id: action_id,
                        }
                    });
                }
            }

            // Calculate weighted score for each action:
            // score = action.strength + sum(incoming edge weights * source node value)
            let mut action_scores: Vec<(String, f64)> = Vec::new();

            let action_ids: Vec<String> = graph
                .nodes
                .values()
                .filter(|n| {
                    n.node_type == NodeType::Action
                        && n.active
                        && n.attended
                        && n.action.as_ref().is_some_and(|action| !action.innate)
                })
                .map(|n| n.instance_id.clone())
                .collect();

            for action_id in &action_ids {
                if graph.nodes.get(action_id).and_then(|n| n.action.as_ref()).is_some_and(|a| matches!(a.physical_effect, Some(crate::models::mind_node::ActionPhysicalEffect::Regurgitate { .. })))
                    && graph.regurgitation_source(action_id).is_none_or(|source| source.executed_at >= state.tick) { continue; }
                if exclusion_cues
                    .get(&(character_id.clone(), action_id.clone()))
                    .is_some_and(|cue| cue.is_none())
                {
                    continue;
                }
                let action_node = graph.nodes.get(action_id).unwrap();
                let mut score = action_node.effective_strength();
                if let Some(effect) = action_node
                    .action
                    .as_ref()
                    .and_then(|a| a.physical_effect.as_ref())
                {
                    if matches!(effect, ActionPhysicalEffect::PurchaseProduct { .. }) {
                        score += action_node.value;
                    }
                    if let ActionPhysicalEffect::KeepGroupGesture { group_id, .. } = effect {
                        // Attention can warm up on dismissal; no choice or movement in that tick.
                        if state.dismissed_groups.get(group_id) == Some(&state.tick) { continue; }
                    }
                    score += identity_drive(graph, effect);
                }
                if !action_node.action.as_ref().is_some_and(|a| a.graph_driven) && !matches!(
                    action_node
                        .action
                        .as_ref()
                        .and_then(|a| a.physical_effect.as_ref()),
                    Some(crate::models::mind_node::ActionPhysicalEffect::OfferedItem { .. })
                ) {
                    if let Some(stimulus) = exclusion_cues
                        .get(&(character_id.clone(), action_id.clone()))
                        .cloned()
                        .unwrap_or_else(|| graph.action_stimulus(action_id, state.tick))
                    {
                        if let Some(cue) = graph.nodes.get(&stimulus.observation_instance_id) {
                            score += cue.value * cue.effective_strength();
                        }
                    }
                }

                // Sum up incoming edge contributions
                for edge in graph.edges.values() {
                    if edge.target_instance_id == *action_id {
                        if let Some(source) = graph.nodes.get(&edge.source_instance_id) {
                            if source.active && source.attended {
                                let contribution = match edge.polarity {
                                    crate::models::mind_node::Polarity::Excitatory => {
                                        edge.weight * source.value * source.effective_strength()
                                    }
                                    crate::models::mind_node::Polarity::Inhibitory => {
                                        -edge.weight * source.value * source.effective_strength()
                                    }
                                };
                                score += contribution;
                            }
                        }
                    }
                }

                action_scores.push((action_id.clone(), score));
            }

            // Sort by score descending
            action_scores
                .sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

            // Selection is a transient result; it must never mutate the
            // action's persistent eligibility (`active`).
            let winner_id = action_scores.first().map(|(id, _)| id.as_str());
            if let Some(action_id) = winner_id {
                if let Some(stimulus) = exclusion_cues
                    .get(&(character_id.clone(), action_id.to_owned()))
                    .cloned()
                    .unwrap_or_else(|| graph.action_stimulus(action_id, state.tick))
                {
                    graph.pending_action_request =
                        Some(crate::models::mind_graph::ActionExecutionRequest {
                            choice_inputs: graph.choice_inputs(action_id, state.tick),
                            action_id: action_id.to_owned(),
                            stimulus: Some(stimulus),
                        });
                } else if graph.nodes[action_id].action.as_ref().is_some_and(|action| {
                    // A different resident may have taken the last unit yesterday.
                    // Retry whenever the shelf refills; successful buyers leave demand.
                    matches!(action.physical_effect, Some(ActionPhysicalEffect::PurchaseProduct { .. } | ActionPhysicalEffect::UseProduct { .. }))
                        || (!action.selected && action.physical_effect.is_some()
                            && (matches!(action.physical_effect, Some(ActionPhysicalEffect::KeepGroupGesture { .. }))
                                || graph.learned_action_drive(action_id) >= 0.3
                                || (graph.regurgitation_source(action_id).is_some_and(|source| source.executed_at < state.tick)
                                    && graph.regurgitation_drive(action_id) >= 0.3)))
                })
                {
                    graph.pending_action_request =
                        Some(crate::models::mind_graph::ActionExecutionRequest {
                            choice_inputs: vec![],
                            action_id: action_id.to_owned(),
                            stimulus: None,
                        });
                }
            }
            for node in graph
                .nodes
                .values_mut()
                .filter(|node| node.node_type == NodeType::Action)
            {
                if let Some(action) = node.action.as_mut() {
                    if action.innate {
                        continue;
                    }
                    let next = winner_id == Some(node.instance_id.as_str());
                    if next && !action.selected {
                        state.pending_events.push(WorldEvent::ActionSelected {
                            character_id: character_id.clone(),
                            instance_id: node.instance_id.clone(),
                        });
                    }
                    action.selected = next;
                }
            }
        }
    }
}
