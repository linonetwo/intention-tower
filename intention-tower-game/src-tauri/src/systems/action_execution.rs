use super::System;
use crate::models::events::WorldEvent;
use crate::models::mind_graph::{
    ActionContext, ActionEpisode, ActionPhysicalOutcome, ConsumedActionStimulus,
};
use crate::models::mind_node::{ActionPhysicalEffect, Modality, NodeType, ObservationData};
use crate::models::world_state::WorldState;

/// System #20: Executes the selected action's world effects.
/// For innate actions (e.g., salivation), automatic execution when triggered by edges.
/// For voluntary actions, execution when selected by ActionSelectionSystem.
pub struct ActionExecutionSystem;

impl System for ActionExecutionSystem {
    fn name(&self) -> &'static str {
        "ActionExecutionSystem"
    }

    fn run(&self, state: &mut WorldState, _dt: f64) {
        // Execute against the authoritative world before borrowing individual graphs.
        // A selected flag (including one restored from disk) is never a motor request.
        let mut motor_results = std::collections::BTreeMap::new();
        let mut executed_choices = std::collections::BTreeMap::new();
        let mut character_ids: Vec<_> = state.characters.keys().cloned().collect();
        character_ids.sort();
        for char_id in character_ids {
            let request = state
                .characters
                .get_mut(&char_id)
                .unwrap()
                .mind_graph
                .pending_action_request
                .take();
            let Some(request) = request else {
                continue;
            };
            let stimulus = request.stimulus;
            let graph = &state.characters[&char_id].mind_graph;
            let Some(action) = graph.nodes.get(&request.action_id).filter(|node| {
                node.active
                    && node.attended
                    && node
                        .action
                        .as_ref()
                        .is_some_and(|a| !a.innate && a.selected)
            }) else {
                continue;
            };
            let effect = action.action.as_ref().unwrap().physical_effect.clone();
            let destination = action.action.as_ref().unwrap().at_item.clone();
            if let Some(ActionPhysicalEffect::PurchaseProduct { item_id }) = &effect {
                if stimulus.is_some() || state.progress.status != crate::models::progress::LevelStatus::InProgress
                    || super::economy::purchase_drive(state, &char_id, item_id) <= 0.0 { continue; }
                let (source, cue) = if state.economy.markets[item_id].refill.is_some() {
                    let Some((_,source,cue)) = super::refill::motive(state,&char_id,item_id,true) else { continue };
                    (source,Some(cue))
                } else { (state.economy.markets[item_id].desire_schema_id.clone(),None) };
                let arrival = if let Some(dest) = &destination {
                    let Some(arrival) = crate::movement::approach_choice_item(state,&char_id,dest) else { continue };
                    Some(arrival)
                } else {None};
                let seller = state.economy.assets[item_id].owner_id.clone().unwrap();
                let Ok(price) = super::economy::settle(state, item_id, &char_id, &seller, 1.0) else { continue };
                executed_choices.insert(char_id.clone(), (vec![],None,arrival,None));
                motor_results.insert(char_id, (request.action_id, cue, ActionPhysicalOutcome::PurchaseProduct {
                    item_id: item_id.clone(), seller_id: seller, total_price: price,
                    desire_schema_id: source,
                }));
                continue;
            }
            if let Some(ActionPhysicalEffect::UseProduct {item_id}) = &effect {
                let Some(at) = super::refill::ready_to_use(state,&char_id,item_id) else { continue };
                let Some(arrival) = destination.as_ref().and_then(|dest| crate::movement::approach_choice_item(state,&char_id,dest)) else {continue};
                let held = state.economy.holdings.get_mut(&char_id).unwrap().get_mut(item_id).unwrap();
                let before = *held;
                *held -= 1.;
                executed_choices.insert(char_id.clone(), (vec![],None,Some(arrival),None));
                motor_results.insert(char_id, (request.action_id,None, ActionPhysicalOutcome::UsedProduct {item_id:item_id.clone(),
                    purchased_at:at, quantity_before:before,quantity_after:*held}));
                continue;
            }
            if let Some(effect @ ActionPhysicalEffect::KeepGroupGesture { group_id, .. }) = &effect {
                let Some(at) = crate::models::social::gesture_window(graph, group_id,
                    &state.dismissed_groups, state.tick).filter(|at| *at < state.tick) else { continue; };
                let Some((identity, edge, spent)) = crate::models::social::identity_learning(graph, effect) else { continue; };
                if stimulus.is_some() { continue; }
                state.pending_events.push(WorldEvent::GroupGestureKept {
                    character_id: char_id.clone(), group_id: group_id.clone(),
                });
                motor_results.insert(char_id, (request.action_id, None, ActionPhysicalOutcome::KeptGroupGesture {
                    group_id: group_id.clone(), dismissed_at: at, learned_identity_instance_id: identity,
                    social_edge_id: edge, social_dopamine_spent: spent,
                }));
                continue;
            }
            let valid_request = match stimulus.as_ref() {
                Some(stimulus) => {
                    let live = if matches!(
                        action
                            .action
                            .as_ref()
                            .and_then(|a| a.physical_effect.as_ref()),
                        Some(ActionPhysicalEffect::SocialExclusion { .. })
                    ) {
                        crate::models::social::exclusion_stimulus(
                            state,
                            &char_id,
                            &request.action_id,
                        )
                    } else {
                        graph.action_stimulus(&request.action_id, state.tick)
                    };
                    live.as_ref() == Some(stimulus)
                }
                None => (graph.regurgitation_source(&request.action_id).is_some_and(|source| source.executed_at < state.tick) && graph.regurgitation_drive(&request.action_id) >= 0.3) || graph.learned_action_drive(&request.action_id) >= 0.3,
            };
            if !valid_request {
                continue;
            }
            let graph_driven = action.action.as_ref().unwrap().graph_driven;
            let enters_layer = action.action.as_ref().unwrap().enters_layer;
            let exits_layer = action.action.as_ref().unwrap().exits_layer;
            if let Some(ActionPhysicalEffect::Regurgitate { need_schema_id, .. }) = effect.as_ref() {
                let Some(source) = graph.regurgitation_source(&request.action_id).filter(|e| e.executed_at < state.tick).cloned() else { continue; };
                let Some(ActionPhysicalOutcome::OfferedItem { item_id, need_before: before_drink, need_after: after_drink, .. }) = source.physical_outcome else { continue; };
                let graph = &mut state.characters.get_mut(&char_id).unwrap().mind_graph;
                let Some(need) = graph.nodes.values_mut().find(|n| n.schema_id == *need_schema_id && n.node_type == NodeType::PriorInstinct && n.prior_instinct.as_ref().is_some_and(|p| !p.is_resource) && n.value.is_finite()) else { continue; };
                let before = need.value;
                let after = (before + before_drink - after_drink).clamp(0.0, 1.0);
                if after <= before { continue; }
                need.value = after;
                state.pending_events.push(WorldEvent::NodeValueChanged { character_id: char_id.clone(), instance_id: need.instance_id.clone(), old_value: before, new_value: after });
                motor_results.insert(char_id, (request.action_id, None, ActionPhysicalOutcome::Regurgitated { consume_action_id: source.action_id, consumed_at: source.executed_at, item_id, need_schema_id: need_schema_id.clone(), need_before: before, need_after: after }));
                continue;
            }
            if matches!(effect, Some(ActionPhysicalEffect::OfferedItem { .. })) {
                if stimulus.is_none()
                    || state.progress.status != crate::models::progress::LevelStatus::InProgress
                    || !graph.offered_item_available(&request.action_id, &state.items, state.tick)
                {
                    continue;
                }
            }
            let learned = effect
                .as_ref()
                .and_then(|e| crate::models::social::identity_learning(graph, e));
            let cost = if graph_driven { action.costs.first().cloned() } else { None };
            let lamp_trial = action.action.as_ref().unwrap().lamp_trial;
            let wayside_act = action.action.as_ref().unwrap().wayside_act;
            if wayside_act.is_some() && !state.wayside.as_ref().zip(stimulus.as_ref()).is_some_and(|(w,q)|
                w.allowed(state,&char_id,action,q,&request.choice_inputs)) {continue;}
            if matches!(&effect,Some(ActionPhysicalEffect::OfferedItem{..})) && destination.is_some()
                && !stimulus.as_ref().and_then(|q| q.emitter_id.as_ref()).is_some_and(|id| state.same_room(&char_id,id)) {continue;}
            let arrival = if let Some(destination) = &destination {
                if stimulus.is_none() || cost.as_ref().is_some_and(|c|
                    graph.resource_value(&c.resource_schema_id) < c.amount) { continue; }
                let Some(receipt) = crate::movement::approach_choice_item(state, &char_id, destination) else { continue; };
                Some(receipt)
            } else { None };
            if let Some(act)=wayside_act {
                if !crate::models::wayside::finish(state,&char_id,act,stimulus.as_ref().unwrap()) {continue;}
            }
            if enters_layer && crate::layered_world::enter_from_choice(state, &char_id, &request.action_id).is_err() {
                continue;
            }
            if exits_layer && crate::layered_world::exit_from_choice(state, &char_id, &request.action_id).is_err() {
                continue;
            }
            let choice_cost = if let Some(cost) = cost {
                if stimulus.is_none() || state.progress.status != crate::models::progress::LevelStatus::InProgress {
                    continue;
                }
                let actor = &mut state.characters.get_mut(&char_id).unwrap().mind_graph;
                let before = actor.resource_value(&cost.resource_schema_id);
                if !actor.consume_resource(&cost.resource_schema_id, cost.amount) { continue; }
                let after = actor.resource_value(&cost.resource_schema_id);
                state.pending_events.push(WorldEvent::ResourceConsumed { character_id: char_id.clone(),
                    resource_schema_id: cost.resource_schema_id.clone(), amount: cost.amount, remaining: after });
                Some(crate::models::mind_graph::ChoiceCostReceipt { resource_schema_id: cost.resource_schema_id, before, after })
            } else { None };
            let lamp_trial_id = if lamp_trial {
                let Some(id) = crate::models::lamp_lab::perform_trial(state, &char_id) else { continue };
                Some(id)
            } else { None };
            // Every validated attempt, even an already-satisfied posture, consumes this presentation.
            if let Some(stimulus) = stimulus.as_ref() {
                state
                    .characters
                    .get_mut(&char_id)
                    .unwrap()
                    .mind_graph
                    .consumed_action_stimuli
                    .push(ConsumedActionStimulus {
                        action_id: request.action_id.clone(),
                        stimulus: stimulus.clone(),
                    });
            }
            if graph_driven {
                // Preserve exactly what fed selection, not what remains active
                // after the other characters' same-tick motor effects.
                executed_choices.insert(char_id.clone(), (request.choice_inputs, choice_cost, arrival, lamp_trial_id));
                motor_results.insert(char_id, (request.action_id, stimulus, ActionPhysicalOutcome::Choice));
                continue;
            }
            if let Some(ActionPhysicalEffect::SocialExclusion {
                group_id,
                target_need_schema_id,
                aggravation,
                ..
            }) = effect.as_ref()
            {
                let Some((identity, edge, paid)) = learned else {
                    continue;
                };
                let Some(target) = stimulus.as_ref().and_then(|s| s.emitter_id.as_ref()) else {
                    continue;
                };
                let Some(need) = state.characters.get_mut(target).and_then(|c| {
                    c.mind_graph.nodes.values_mut().find(|n| {
                        n.schema_id == *target_need_schema_id
                            && n.node_type == NodeType::PriorInstinct
                            && n.value.is_finite()
                            && n.prior_instinct.as_ref().is_some_and(|p| !p.is_resource)
                    })
                }) else {
                    continue;
                };
                let from = need.value;
                let to = (from + aggravation).clamp(0.0, 1.0);
                if !to.is_finite() || to <= from {
                    continue;
                }
                need.value = to;
                state.pending_events.push(WorldEvent::NodeValueChanged {
                    character_id: target.clone(),
                    instance_id: need.instance_id.clone(),
                    old_value: from,
                    new_value: to,
                });
                motor_results.insert(
                    char_id,
                    (
                        request.action_id,
                        stimulus.clone(),
                        ActionPhysicalOutcome::SocialExclusion {
                            target_character_id: target.clone(),
                            group_id: group_id.clone(),
                            target_need_schema_id: target_need_schema_id.clone(),
                            from,
                            to,
                            learned_identity_instance_id: identity,
                            social_edge_id: edge,
                            social_dopamine_spent: paid,
                        },
                    ),
                );
                continue;
            }
            if let Some(ActionPhysicalEffect::OfferedItem {
                item_id,
                decision,
                need_schema_id,
                relief,
                ..
            }) = effect.as_ref()
            {
                let quantity_before = state.items[item_id].quantity;
                let need = state
                    .characters
                    .get_mut(&char_id)
                    .unwrap()
                    .mind_graph
                    .nodes
                    .values_mut()
                    .find(|n| {
                        n.schema_id == *need_schema_id
                            && n.node_type == NodeType::PriorInstinct
                            && n.prior_instinct.as_ref().is_some_and(|p| !p.is_resource)
                    })
                    .unwrap();
                let need_before = need.value;
                let consume = *decision == crate::models::mind_node::OfferedItemDecision::Consume;
                let need_after = if consume {
                    (need_before - relief).clamp(0.0, 1.0)
                } else {
                    need_before
                };
                let quantity_after = if consume {
                    quantity_before - 1.0
                } else {
                    quantity_before
                };
                need.value = need_after;
                if need_after != need_before {
                    state.pending_events.push(WorldEvent::NodeValueChanged {
                        character_id: char_id.clone(),
                        instance_id: need.instance_id.clone(),
                        old_value: need_before,
                        new_value: need_after,
                    });
                }
                state.items.get_mut(item_id).unwrap().quantity = quantity_after;
                // Unowned provisions may appear in the stock projection; a
                // free meal changes that projection too, never a wallet.
                if let Some(stock) = state.economy.assets.get_mut(item_id).filter(|a| a.owner_id.is_none()) {
                    stock.supply = quantity_after;
                }
                if arrival.is_some() {
                    executed_choices.insert(char_id.clone(),(vec![],None,arrival,None));
                }
                motor_results.insert(
                    char_id,
                    (
                        request.action_id,
                        stimulus,
                        ActionPhysicalOutcome::OfferedItem {
                            decision: *decision,
                            item_id: item_id.clone(),
                            need_schema_id: need_schema_id.clone(),
                            quantity_before,
                            quantity_after,
                            need_before,
                            need_after,
                        },
                    ),
                );
                continue;
            }
            let Some(ActionPhysicalEffect::ActorPosture { posture }) = effect else {
                continue;
            };
            let from = state
                .character_postures
                .get(&char_id)
                .copied()
                .unwrap_or_default();
            if crate::movement::set_character_posture(state, &char_id, posture).is_err() {
                continue;
            }
            let to = state
                .character_postures
                .get(&char_id)
                .copied()
                .unwrap_or_default();
            if from == to || to != posture {
                continue;
            }
            motor_results.insert(
                char_id,
                (
                    request.action_id,
                    stimulus,
                    ActionPhysicalOutcome::ActorPosture { from, to },
                ),
            );
        }
        for character in state.characters.values_mut() {
            let char_id = character.id.clone();
            let graph = &mut character.mind_graph;
            if let Some(tick) = graph
                .nodes
                .values()
                .filter(|node| {
                    node.node_type == NodeType::Observation
                        && !node.observation.as_ref().is_some_and(|observation| {
                            observation.emitter_id.as_ref() == Some(&char_id)
                        })
                })
                .map(|node| node.created_at)
                .max()
            {
                graph.last_external_observation_at = Some(
                    graph
                        .last_external_observation_at
                        .map_or(tick, |previous| previous.max(tick)),
                );
            }
            let mut executed: Vec<_> = state
                .pending_events
                .iter()
                .filter_map(|event| match event {
                    WorldEvent::ActionSelected {
                        character_id,
                        instance_id,
                    } if character_id == &char_id => Some(instance_id.clone()),
                    _ => None,
                })
                .collect();
            if let Some((action_id, _, _)) = motor_results.get(&char_id) {
                if !executed.contains(action_id) {
                    executed.push(action_id.clone());
                }
            }
            for action_id in executed {
                let Some(action) = graph.nodes.get(&action_id).filter(|node| {
                    node.active
                        && node.attended
                        && node
                            .action
                            .as_ref()
                            .is_some_and(|a| !a.innate && a.selected)
                }) else {
                    continue;
                };
                let motor_result = motor_results
                    .get(&char_id)
                    .filter(|(id, _, _)| id == &action_id);
                if action
                    .action
                    .as_ref()
                    .is_some_and(|a| a.instruction_cue.is_some() || a.physical_effect.is_some())
                    && motor_result.is_none()
                {
                    continue;
                }
                let action_schema_id = action.schema_id.clone();
                let output_schemas = action
                    .action
                    .as_ref()
                    .unwrap()
                    .emitted_observation_schemas
                    .clone();
                let output_template = action.clone();
                let need_schemas = action
                    .action
                    .as_ref()
                    .unwrap()
                    .autonomous_need_schema_ids
                    .clone();
                let need_minimum = action
                    .action
                    .as_ref()
                    .unwrap()
                    .autonomous_need_min_value
                    .unwrap_or(0.6)
                    .clamp(0.0, 1.0);
                let need_dominates = graph.directed_need_dominates(&action_id);
                let mut contexts: Vec<_> = graph
                    .nodes
                    .values()
                    .filter(|node| {
                        node.active
                            && node.attended
                            && (node.node_type == NodeType::Motivation
                                || node.prior_instinct.as_ref().is_some_and(|data| {
                                    !data.is_resource
                                        && (!data.satisfied_by_about.is_empty()
                                            || graph.nodes.values().any(|identity| {
                                                identity.active
                                                    && identity.meme.as_ref().is_some_and(|meme| {
                                                        meme.is_identity
                                                            && meme.social_need_bindings.iter().any(
                                                                |binding| {
                                                                    binding.need_schema_id
                                                                        == node.schema_id
                                                                },
                                                            )
                                                    })
                                            }))
                                })
                                || (node.node_type == NodeType::Observation
                                    && node.created_at >= state.tick.saturating_sub(10)
                                    && super::classical_conditioning::intrinsic_reward(
                                        graph,
                                        &node.instance_id,
                                    ) == 0.0
                                    && !node
                                        .observation
                                        .as_ref()
                                        .is_some_and(|o| o.emitter_id.as_ref() == Some(&char_id))
                                    && graph.edges.values().any(|edge| {
                                        edge.source_instance_id == node.instance_id
                                            && edge.target_instance_id == action_id
                                    })))
                    })
                    .map(|node| ActionContext {
                        instance_id: node.instance_id.clone(),
                        schema_id: node.schema_id.clone(),
                        value: node.value,
                    })
                    .collect();
                contexts.sort_by(|a, b| a.instance_id.cmp(&b.instance_id));
                if matches!(motor_result, Some((_, _, ActionPhysicalOutcome::OfferedItem { .. }))) {
                    let required: Vec<_> = graph.nodes.values().filter_map(|n| n.action.as_ref()?.physical_effect.as_ref()).filter_map(|effect| match effect {
                        ActionPhysicalEffect::Regurgitate { consume_action_schema_id, required_contexts, .. } if *consume_action_schema_id == action_schema_id => Some(required_contexts), _ => None,
                    }).flatten().collect();
                    for node in graph.nodes.values().filter(|n| required.iter().any(|r| r.schema_id == n.schema_id)) {
                        if !contexts.iter().any(|c| c.instance_id == node.instance_id) { contexts.push(ActionContext { instance_id: node.instance_id.clone(), schema_id: node.schema_id.clone(), value: node.value }); }
                    }
                }
                let recent_prompt = if action.action.as_ref().unwrap().need_directed {
                    graph.has_recent_directed_cue(state.tick)
                } else {
                    graph.last_external_observation_at
                        .is_some_and(|tick| state.tick.saturating_sub(tick) <= 10)
                };
                let learned_need = contexts.iter().any(|context| {
                    graph.nodes.get(&context.instance_id).is_some_and(|node| {
                        context.value >= need_minimum
                            && (need_schemas.is_empty()
                                || need_schemas.contains(&context.schema_id))
                            && node.prior_instinct.as_ref().is_some_and(|data| {
                                !data.is_resource && !data.satisfied_by_about.is_empty()
                            })
                            && need_dominates
                    }) && graph.edges.values().any(|edge| {
                        edge.source_instance_id == context.instance_id
                            && edge.target_instance_id == action_id
                            && edge.learnable
                            && edge.learn_type == crate::models::mind_node::LearnType::Operant
                            && edge.polarity == crate::models::mind_node::Polarity::Excitatory
                            && edge.weight > 0.0
                            && edge.evidence.co_occurrence_count > 0
                    })
                });
                let autonomous = (learned_need && !recent_prompt) || matches!(motor_result,
                    Some((_, None, ActionPhysicalOutcome::KeptGroupGesture { .. })) |
                    Some((_, _, ActionPhysicalOutcome::PurchaseProduct { .. } | ActionPhysicalOutcome::UsedProduct { .. })));
                let need_choice = graph.action_need_choice(&action_id);
                let (choice_inputs, choice_cost, choice_arrival, lamp_trial_id) = if motor_result.is_some() {
                    executed_choices.remove(&char_id).unwrap_or_default()
                } else { (vec![], None, None, None) };
                graph.action_episodes.push(ActionEpisode {
                    lamp_trial_id,
                    choice_arrival,
                    choice_cost,
                    choice_inputs,
                    need_choice,
                    social_reward_expectation: None,
                    stimulus: motor_result.and_then(|(_, stimulus, _)| stimulus.clone()),
                    physical_outcome: motor_result.map(|(_, _, outcome)| outcome.clone()),
                    action_id: action_id.clone(),
                    action_schema_id,
                    executed_at: state.tick,
                    contexts,
                    autonomous,
                    reward_consumed_at: None,
                    social_reward_delivered_at: None,
                    reinforcement_dopamine_spent: 0.0,
                    rewarded_at: None,
                });
                let index = graph.action_episodes.len() - 1;
                super::social_signal::arm_expectation(graph, index, &state.command_defs);
                state.pending_events.push(WorldEvent::ActionExecuted {
                    character_id: char_id.clone(),
                    instance_id: action_id,
                    executed_at: state.tick,
                    autonomous,
                });
                for schema_id in output_schemas {
                    // Public motor feedback is observable but never acts as
                    // the actor's own demonstration/reward predictor.
                    let mut output = output_template.clone();
                    output.instance_id = format!("action-output:{}:{}", char_id, schema_id);
                    output.schema_id = schema_id.clone();
                    output.label = schema_id.clone();
                    output.node_type = NodeType::Observation;
                    output.value = 1.0;
                    output.strength = 0.8;
                    output.active = true;
                    output.created_at = state.tick;
                    output.ttl = Some(10);
                    output.action = None;
                    output.costs.clear();
                    output.thresholds.clear();
                    output.observation = Some(ObservationData {
                        modality: Some(Modality::Auditory),
                        credibility: 1.0,
                        is_signal: true,
                        emitter_id: Some(char_id.clone()),
                        presentation_count: 1,
                        ..Default::default()
                    });
                    state.pending_events.push(WorldEvent::NodeSpawned {
                        character_id: char_id.clone(),
                        instance_id: output.instance_id.clone(),
                        schema_id,
                        node_type: "Observation".into(),
                    });
                    graph.add_node(output);
                }
            }

            // Find innate actions that should fire based on incoming excitatory edges
            let innate_actions: Vec<String> = character
                .mind_graph
                .nodes
                .values()
                .filter(|n| {
                    n.node_type == NodeType::Action && n.action.as_ref().is_some_and(|a| a.innate)
                })
                .map(|n| n.instance_id.clone())
                .collect();

            for action_id in innate_actions {
                // Calculate total excitatory input
                let total_input: f64 = character
                    .mind_graph
                    .edges
                    .values()
                    .filter(|e| e.target_instance_id == action_id)
                    .map(|e| {
                        let source_val = character
                            .mind_graph
                            .nodes
                            .get(&e.source_instance_id)
                            .filter(|s| s.active && s.attended)
                            .map_or(0.0, |s| s.value);
                        match e.polarity {
                            crate::models::mind_node::Polarity::Excitatory => e.weight * source_val,
                            crate::models::mind_node::Polarity::Inhibitory => {
                                -e.weight * source_val
                            }
                        }
                    })
                    .fold(0.0_f64, |total, input| total + input);

                // If total input exceeds firing threshold, activate the action
                let threshold = 0.3;
                if let Some(node) = character.mind_graph.nodes.get_mut(&action_id) {
                    let was_active = node.active;
                    let old_value = node.value;
                    node.value = total_input.clamp(0.0, 1.0);
                    if (node.value - old_value).abs() > 1e-8 {
                        state.pending_events.push(WorldEvent::NodeValueChanged {
                            character_id: char_id.clone(),
                            instance_id: action_id.clone(),
                            old_value,
                            new_value: node.value,
                        });
                    }
                    node.active = total_input >= threshold;
                    if node.active && !was_active {
                        state.pending_events.push(WorldEvent::NodeActivated {
                            character_id: char_id.clone(),
                            instance_id: action_id.clone(),
                        });
                    } else if !node.active && was_active {
                        state.pending_events.push(WorldEvent::NodeDeactivated {
                            character_id: char_id.clone(),
                            instance_id: action_id.clone(),
                        });
                    }
                }
            }

            // Evidence comes from the executed response, never from command
            // counts or an active hunger motivation. Reward-free for the whole
            // eligibility window is checked when the trial settles.
            let reward_present = character.mind_graph.nodes.values().any(|node| {
                node.active
                    && node.attended
                    && node.node_type == NodeType::Observation
                    && super::classical_conditioning::intrinsic_reward(
                        &character.mind_graph,
                        &node.instance_id,
                    ) > 0.0
            });
            for trial in &mut character.mind_graph.conditioning_trials {
                let cue_present = character
                    .mind_graph
                    .nodes
                    .get(&trial.source_id)
                    .is_some_and(|node| {
                        node.active && node.attended && node.created_at == trial.started_at
                    });
                let response = character
                    .mind_graph
                    .nodes
                    .get(&trial.target_id)
                    .is_some_and(|node| {
                        node.active
                            && node.attended
                            && node.action.as_ref().is_some_and(|action| {
                                action.innate
                                    || character.mind_graph.action_episodes.iter().any(|episode| {
                                        episode.action_id == trial.target_id
                                            && episode.executed_at >= trial.started_at
                                            && episode.executed_at <= trial.deadline
                                    })
                            })
                    });
                let association = character.mind_graph.edges.values().any(|edge| {
                    edge.learnable
                        && edge.source_instance_id == trial.source_id
                        && edge.target_instance_id == trial.target_id
                        && edge.weight >= 0.3
                });
                if response {
                    trial.quiet_invalid = true;
                }
                if cue_present && response && association && !reward_present {
                    trial.responded = true;
                }
            }
        }
    }
}
