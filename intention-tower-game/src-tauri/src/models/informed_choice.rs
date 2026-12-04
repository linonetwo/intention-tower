use super::{
    mind_graph::{ActionEpisode, ActionPhysicalOutcome, ActionStimulus, MindGraph},
    world_state::WorldState,
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// One person, two presentations of the same neutral opportunity. Between
/// them the person must have considered each specified perspective, in any order.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InformedChoice {
    pub stage: Stage,
    pub character_id: String,
    pub stimulus_schema_id: String,
    pub emitter_id: String,
    pub initial_action_schema_id: String,
    pub chosen_action_schema_id: String,
    pub considerations: Vec<Consideration>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Stage {
    Initial,
    Informed,
    Changed,
    /// A fresh informed decision can confirm the original answer.
    Reconsidered,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Consideration {
    pub schema_id: String,
    pub emitter_id: String,
}

impl InformedChoice {
    pub fn valid_for(&self, world: &WorldState) -> bool {
        let Some(c) = world.characters.get(&self.character_id) else {
            return false;
        };
        let graph = &c.mind_graph;
        let choice = |schema: &str| {
            graph.nodes.values().find(|n| {
                n.schema_id == schema
                    && n.action.as_ref().is_some_and(|a| {
                        a.graph_driven
                            && a.instruction_cue.as_ref().is_some_and(|cue| {
                                cue.emitter_id.as_ref() == Some(&self.emitter_id)
                                    && cue
                                        .observation_schema_ids
                                        .contains(&self.stimulus_schema_id)
                            })
                    })
            })
        };
        let Some(final_action) = choice(&self.chosen_action_schema_id) else {
            return false;
        };
        let mut unique = HashSet::new();
        world.characters.contains_key(&self.emitter_id)
            && choice(&self.initial_action_schema_id).is_some()
            && (self.stage == Stage::Reconsidered || self.initial_action_schema_id != self.chosen_action_schema_id)
            && self.character_id != self.emitter_id
            && !self.considerations.is_empty()
            && self.considerations.iter().all(|c| {
                c.emitter_id != self.character_id
                    && world.characters.contains_key(&c.emitter_id)
                    && c.schema_id != self.stimulus_schema_id
                    && unique.insert((&c.schema_id, &c.emitter_id))
                    && graph.edges.values().any(|e| {
                        e.target_instance_id == final_action.instance_id
                            && e.weight > 0.0
                            && graph.nodes.get(&e.source_instance_id).is_some_and(|n| {
                                n.node_type == super::mind_node::NodeType::Observation
                                    && n.schema_id == c.schema_id
                            })
                    })
            })
    }

    fn opportunity<'a>(&self, graph: &MindGraph, e: &'a ActionEpisode, schema: &str) -> Option<&'a ActionStimulus> {
        // A neutral prompt is external, so the engine's "autonomous" flag
        // (reserved for uncued action) is not the evidence here. Choice is.
        if e.action_schema_id != schema
            || !matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Choice))
        {
            return None;
        }
        if let Some(dest) = graph.nodes.get(&e.action_id).and_then(|n| n.action.as_ref()?.at_item.as_ref()) {
            if !e.choice_arrival.as_ref().is_some_and(|r| r.item_id == dest.item_id && r.posture == dest.posture) {
                return None;
            }
        }
        e.stimulus.as_ref().filter(|s| {
            s.observation_schema_id == self.stimulus_schema_id
                && s.emitter_id.as_ref() == Some(&self.emitter_id)
                && s.presentation_count > 0
                && s.presented_at <= e.executed_at
        })
    }

    fn last_input_tick(&self, receipts: &[ActionStimulus], after: u64) -> Option<u64> {
        self.considerations
            .iter()
            .try_fold(after, |latest, expected| {
                receipts
                    .iter()
                    .filter(|r| {
                        r.observation_schema_id == expected.schema_id
                            && r.emitter_id.as_ref() == Some(&expected.emitter_id)
                            && r.presentation_count > 0
                            && r.presented_at > after
                    })
                    .map(|r| r.presented_at)
                    .max()
                    .map(|at| latest.max(at))
            })
    }

    pub fn evaluate(&self, world: &WorldState) -> bool {
        let Some(c) = world.characters.get(&self.character_id) else {
            return false;
        };
        let graph = &c.mind_graph;
        let Some(baseline) = graph.action_episodes.iter().find(|e| {
            self.opportunity(graph, e, &self.initial_action_schema_id)
                .is_some()
        }) else {
            return false;
        };
        if self.stage == Stage::Initial {
            return true;
        }
        if graph.action_episodes.iter().any(|e| {
            self.opportunity(graph, e, &self.chosen_action_schema_id)
                .is_some_and(|cue| {
                    self.last_input_tick(&e.choice_inputs, baseline.executed_at)
                        .is_some_and(|last| last < cue.presented_at)
                })
        }) {
            return true;
        }
        // Before the second motor response we may display that the required
        // information is present. Only a later executed choice can finish.
        self.stage == Stage::Informed
            && graph
                .nodes
                .values()
                .filter(|n| n.schema_id == self.chosen_action_schema_id)
                .any(|n| {
                    self.last_input_tick(
                        &graph.choice_inputs(&n.instance_id, world.tick),
                        baseline.executed_at,
                    )
                    .is_some()
                })
    }
}
