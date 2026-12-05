//! Measurements from the physical lamp bench; a plate, not a pupil's lineage,
//! determines its output. Only personally observed matched trials alter belief.
use super::commands::{CommandDTO, CommandEffect};
use super::events::WorldEvent;
use super::mind_graph::{ActionEpisode, ActionPhysicalOutcome};
use super::mind_node::{Modality, NodeType, Polarity};
use super::world_state::WorldState;
use crate::systems::command_system::{apply_effect, EffectOutcome};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Plate {
    Worn,
    Restored,
}

impl Plate {
    fn marks(self) -> u8 {
        match self {
            Self::Worn => 2,
            Self::Restored => 4,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    Initial,
    Comparison,
    Revised,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LabConfig {
    #[serde(alias = "stationId")]
    pub station_id: String,
    #[serde(alias = "legacyId")]
    pub legacy_id: String,
    #[serde(alias = "firstGenerationId")]
    pub first_generation_id: String,
    #[serde(alias = "observerId")]
    pub observer_id: String,
    #[serde(alias = "tutorId")]
    pub tutor_id: String,
    #[serde(alias = "ruleEdgeId")]
    pub rule_edge_id: String,
    #[serde(alias = "questionSchemaId")]
    pub question_schema_id: String,
    #[serde(alias = "initialActionSchemaId")]
    pub initial_action_schema_id: String,
    #[serde(alias = "chosenActionSchemaId")]
    pub chosen_action_schema_id: String,
    pub weakening: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Trial {
    pub id: u64,
    pub tick: u64,
    pub caster_id: String,
    pub station_id: String,
    pub plate: Plate,
    pub marks: u8,
    pub observer_ids: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Comparison {
    pub plate: Plate,
    pub observer_id: String,
    pub legacy_trial_id: u64,
    pub first_generation_trial_id: u64,
    pub tick: u64,
    pub edge_id: String,
    pub before: f64,
    pub after: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LampLab {
    pub config: LabConfig,
    pub plate: Plate,
    /// The row currently shown on the physical meter. Refitting clears it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reading_id: Option<u64>,
    pub trials: Vec<Trial>,
    pub comparisons: Vec<Comparison>,
}

pub(crate) fn initialize(world: &mut WorldState, config: Option<&LabConfig>) -> Result<(), String> {
    let trial_nodes = world
        .characters
        .values()
        .flat_map(|actor| {
            actor
                .mind_graph
                .nodes
                .values()
                .filter(|n| n.action.as_ref().is_some_and(|a| a.lamp_trial))
                .map(move |n| (&actor.id, n))
        })
        .collect::<Vec<_>>();
    let Some(c) = config else {
        return if trial_nodes.is_empty() {
            Ok(())
        } else {
            Err("lampTrial requires a lampLab".into())
        };
    };
    let observer = world
        .characters
        .get(&c.observer_id)
        .ok_or("lamp observer missing")?;
    let graph = &observer.mind_graph;
    if !world.items.contains_key(&c.station_id)
        || !world.characters.contains_key(&c.tutor_id)
        || c.legacy_id == c.first_generation_id
        || c.initial_action_schema_id == c.chosen_action_schema_id
        || !(0.0 < c.weakening && c.weakening <= 1.0)
    {
        return Err("invalid lampLab setup".into());
    }
    for schema in [&c.initial_action_schema_id, &c.chosen_action_schema_id] {
        let anchored_answer = graph
            .find_by_schema(schema)
            .and_then(|n| n.action.as_ref())
            .is_some_and(|a| {
                a.graph_driven
                    && a.at_item.is_some()
                    && !a.lamp_trial
                    && a.instruction_cue.as_ref().is_some_and(|cue| {
                        cue.emitter_id.as_ref() == Some(&c.tutor_id)
                            && cue.observation_schema_ids == [c.question_schema_id.as_str()]
                    })
            });
        if !anchored_answer {
            return Err(format!(
                "lampLab answer '{schema}' needs the same neutral question and a destination"
            ));
        }
    }
    if !graph.edges.get(&c.rule_edge_id).is_some_and(|e| {
        e.polarity == Polarity::Excitatory
            && e.weight > 0.
            && graph.nodes.get(&e.source_instance_id).is_some_and(|n| {
                n.node_type == NodeType::Meme && n.meme.as_ref().is_some_and(|m| m.is_belief)
            })
            && graph
                .nodes
                .get(&e.target_instance_id)
                .is_some_and(|n| n.schema_id == c.initial_action_schema_id)
    }) {
        return Err("lampLab requires an existing belief-to-initial-answer edge".into());
    }
    if trial_nodes.len() != 2
        || ![&c.legacy_id, &c.first_generation_id].iter().all(|caster| {
            trial_nodes.iter().any(|(id, n)| {
                id == caster
                    && n.costs.is_empty()
                    && n.action.as_ref().is_some_and(|a| {
                        a.graph_driven
                            && a.at_item
                                .as_ref()
                                .is_some_and(|d| d.item_id == c.station_id)
                            && a.instruction_cue.as_ref().is_some_and(|cue| {
                                cue.emitter_id.as_ref() == Some(&c.tutor_id)
                                    && !cue.observation_schema_ids.contains(&c.question_schema_id)
                            })
                    })
            })
        })
    {
        return Err("lampLab needs a separate cued trial at its bench for each apprentice".into());
    }
    world.lamp_lab = Some(LampLab {
        config: c.clone(),
        plate: Plate::Worn,
        reading_id: None,
        trials: vec![],
        comparisons: vec![],
    });
    Ok(())
}

pub(crate) fn can_fit(world: &WorldState, actor: &str, plate: Plate) -> bool {
    world.lamp_lab.as_ref().is_some_and(|l| {
        l.plate != plate
            && actor == l.config.tutor_id
            && world.same_room(actor, &l.config.station_id)
    })
}

/// Called only by the grounded, validated trial motor; never by a command.
pub(crate) fn perform_trial(world: &mut WorldState, caster: &str) -> Option<u64> {
    let lab = world.lamp_lab.as_ref()?;
    let c = &lab.config;
    if (c.legacy_id != caster && c.first_generation_id != caster)
        || !world.same_room(caster, &c.station_id)
    {
        return None;
    }
    let station = &world.items.get(&c.station_id)?.position;
    let mut viewers: Vec<_> = world
        .characters
        .values()
        .filter(|v| {
            world.same_room(&v.id, &c.station_id)
                && (v.position.x - station.x).hypot(v.position.y - station.y) <= 450.0
                && v.mind_graph.resource_value("it:concept/attention") > 0.0
        })
        .map(|v| v.id.clone())
        .collect();
    viewers.sort_unstable();
    let id = lab.trials.last().map_or(1, |t| t.id + 1);
    let mut row = Trial {
        id,
        tick: world.tick,
        plate: lab.plate,
        marks: lab.plate.marks(),
        station_id: c.station_id.clone(),
        caster_id: caster.into(),
        observer_ids: vec![],
    };
    let motor = CommandDTO {
        actor_id: caster.into(),
        command_id: "lamp-reading".into(),
        target_id: None,
        effects: vec![],
    };
    for viewer in viewers {
        let perception = CommandEffect::SpawnObservation {
            schema_id: "it:concept/lamp-reading".into(),
            modality: Modality::Visual,
            about: format!("{}:trial:{}:{}-marks", row.station_id, id, row.marks),
            ttl: 12,
            strength: 0.6,
            social_reward_scale: 1.,
            signal_type: None,
            group_context: None,
            action_credit: None,
            target_character_id: Some(viewer.clone()),
        };
        if apply_effect(world, &motor, &perception) == EffectOutcome::Applied {
            row.observer_ids.push(viewer);
        }
    }
    let lab = world.lamp_lab.as_mut().unwrap();
    let c = &lab.config;
    if row.observer_ids.contains(&c.observer_id)
        && !lab.comparisons.iter().any(|pair| pair.plate == row.plate)
    {
        let other = lab.trials.iter().rev().find(|t| {
            t.plate == row.plate
                && t.station_id == row.station_id
                && t.caster_id != caster
                && t.marks == row.marks
                && t.observer_ids.contains(&c.observer_id)
        });
        if let (Some(other), Some(edge)) = (
            other,
            world
                .characters
                .get_mut(&c.observer_id)
                .and_then(|v| v.mind_graph.edges.get_mut(&c.rule_edge_id)),
        ) {
            let before = edge.weight;
            edge.weight = (before - c.weakening).max(0.);
            if edge.weight < before {
                let (legacy_trial_id, first_generation_trial_id) = if caster == c.legacy_id {
                    (id, other.id)
                } else {
                    (other.id, id)
                };
                lab.comparisons.push(Comparison {
                    plate: row.plate,
                    observer_id: c.observer_id.clone(),
                    legacy_trial_id,
                    first_generation_trial_id,
                    tick: world.tick,
                    edge_id: c.rule_edge_id.clone(),
                    before,
                    after: edge.weight,
                });
                world.pending_events.push(WorldEvent::EdgeWeightChanged {
                    character_id: c.observer_id.clone(),
                    edge_id: c.rule_edge_id.clone(),
                    old_weight: before,
                    new_weight: edge.weight,
                });
            }
        }
    }
    lab.trials.push(row);
    lab.reading_id = Some(id);
    Some(id)
}

impl LampLab {
    pub fn evidence(&self, world: &WorldState, stage: Stage) -> bool {
        let c = &self.config;
        let Some(observer) = world.characters.get(&c.observer_id) else {
            return false;
        };
        let graph = &observer.mind_graph;
        let answered = |e: &ActionEpisode, schema: &str| {
            e.action_schema_id == schema
                && matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Choice))
                && e.choice_arrival.is_some()
                && e.stimulus.as_ref().is_some_and(|s| {
                    s.emitter_id.as_ref() == Some(&c.tutor_id)
                        && s.observation_schema_id == c.question_schema_id
                        && s.presentation_count > 0
                        && s.presented_at <= e.executed_at
                })
        };
        let Some(baseline) = graph
            .action_episodes
            .iter()
            .find(|e| answered(e, &c.initial_action_schema_id))
        else {
            return false;
        };
        stage == Stage::Initial
            || self.comparisons.iter().any(|p| {
                let measured = |id, caster: &String| {
                    self.trials.iter().find(|t| {
                        t.id == id
                            && t.caster_id == *caster
                            && t.station_id == c.station_id
                            && t.plate == p.plate
                            && t.marks == p.plate.marks()
                            && baseline.executed_at < t.tick
                            && t.tick <= p.tick
                            && t.observer_ids.contains(&c.observer_id)
                            && world.characters.get(caster).is_some_and(|v| {
                                v.mind_graph.action_episodes.iter().any(|e| {
                                    e.lamp_trial_id == Some(id)
                                        && matches!(
                                            e.physical_outcome,
                                            Some(ActionPhysicalOutcome::Choice)
                                        )
                                        && e.executed_at == t.tick
                                        && e.choice_arrival
                                            .as_ref()
                                            .is_some_and(|a| a.item_id == c.station_id)
                                })
                            })
                    })
                };
                p.observer_id == c.observer_id
                    && p.edge_id == c.rule_edge_id
                    && p.after < p.before
                    && measured(p.legacy_trial_id, &c.legacy_id).is_some()
                    && measured(p.first_generation_trial_id, &c.first_generation_id).is_some()
                    && (stage == Stage::Comparison
                        || graph.action_episodes.iter().any(|e| {
                            answered(e, &c.chosen_action_schema_id)
                                && p.tick < e.stimulus.as_ref().unwrap().presented_at
                        }))
            })
    }
}
