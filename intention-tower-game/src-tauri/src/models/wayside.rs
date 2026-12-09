//! A source inspection, a short outdoor journey and a shared shelter.
//! The irreversible change belongs to the traveler who actually repairs it.
use super::{
    commands::{CommandDTO, CommandEffect},
    events::WorldEvent,
    mind_graph::{ActionEpisode, ActionPhysicalOutcome, ActionStimulus},
    mind_node::{MindNode, Modality, OfferedItemDecision, Polarity},
    progress::LevelStatus,
    world_state::WorldState,
};
use crate::systems::command_system::{apply_effect, EffectOutcome};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    #[serde(alias = "travelerId")]
    pub traveler_id: String,
    #[serde(alias = "friendId")]
    pub friend_id: String,
    #[serde(alias = "hostId")]
    pub host_id: String,
    #[serde(alias = "helperId")]
    pub helper_id: String,
    #[serde(alias = "wildRoom")]
    pub wild_room: String,
    #[serde(alias = "mealId")]
    pub meal_id: String,
    #[serde(alias = "shelterId")]
    pub shelter_id: String,
    #[serde(alias = "oldStorySchemaId")]
    pub old_story_schema_id: String,
    #[serde(alias = "hungerSchemaId")]
    pub hunger_schema_id: String,
    #[serde(alias = "participationSchemaId")]
    pub participation_schema_id: String,
    #[serde(alias = "meaningEdgeId")]
    pub meaning_edge_id: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Act {
    ReadSource,
    ShowPatch,
    Rest,
    Repair,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    Source,
    Meal,
    Repair,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Change {
    pub tick: u64,
    pub before: f64,
    pub after: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Exposure {
    pub first_tick: u64,
    pub last_tick: u64,
    pub before: f64,
    pub after: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Example {
    pub tick: u64,
    pub helper_id: String,
    pub observer_ids: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Repair {
    pub tick: u64,
    pub actor_id: String,
    pub invited_at: u64,
    pub example_at: u64,
    pub participation_before: f64,
    pub participation_after: f64,
    pub meaning_edge_before: f64,
    pub meaning_edge_after: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Wayside {
    pub config: Config,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<Change>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exposure: Option<Exposure>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub example: Option<Example>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repair: Option<Repair>,
}

const SOURCE: &str = "it:concept/poster-source";
const PREPARE: &str = "it:concept/prepare-patch";
const EXAMPLE: &str = "it:concept/shared-help";
const INVITE: &str = "it:concept/camp-invitation";
const STEW: &str = "it:concept/see-camp-stew";
const PATCHED: &str = "it:concept/repaired-shelter";
const PARTICIPATION_GAIN: f64 = 0.4;
const MEANING_GAIN: f64 = 0.45;

fn reinforced(before: f64, gain: f64) -> f64 {
    (before + gain).min(1.)
}

fn confirms_reinforcement(before: f64, after: f64, gain: f64) -> bool {
    (0.0..=1.0).contains(&before)
        && (0.0..=1.0).contains(&after)
        && (after - reinforced(before, gain)).abs() <= f64::EPSILON
}

pub(crate) fn initialize(s: &mut WorldState, c: Option<&Config>) -> Result<(), String> {
    let actors = s
        .characters
        .values()
        .flat_map(|c| {
            c.mind_graph
                .nodes
                .values()
                .filter_map(move |n| Some((&c.id, n, n.action.as_ref()?.wayside_act?)))
        })
        .collect::<Vec<_>>();
    let Some(c) = c else {
        return if actors.is_empty() {
            Ok(())
        } else {
            Err("waysideAct needs a wayside".into())
        };
    };
    let g = &s
        .characters
        .get(&c.traveler_id)
        .ok_or("wayside traveler missing")?
        .mind_graph;
    if !s.characters.contains_key(&c.host_id)
        || !s.characters.contains_key(&c.friend_id)
        || s.items.get(&c.meal_id).is_none_or(|i| i.quantity != 1.)
        || !s.items.contains_key(&c.shelter_id)
        || !g.find_by_schema(&c.old_story_schema_id).is_some_and(|n| n.value > 0.)
        || !g
            .find_by_schema(&c.hunger_schema_id)
            .is_some_and(|n| n.value_velocity == 0. && n.prior_instinct.as_ref().is_some_and(|p| !p.is_resource))
        || !g.edges.get(&c.meaning_edge_id).is_some_and(|e| {
            e.polarity == Polarity::Excitatory
                && (0.0..=1.0).contains(&e.weight)
                && g.nodes
                    .get(&e.source_instance_id)
                    .is_some_and(|n| n.schema_id == c.participation_schema_id && (0.0..=1.0).contains(&n.value))
        })
    {
        return Err(
            "wayside needs its people, one serving, shelter, mutable claim and participation→meaning relation"
                .into(),
        );
    }
    for (act, who, from, cue) in [
        (Act::ReadSource, &c.traveler_id, &c.friend_id, SOURCE),
        (Act::ShowPatch, &c.helper_id, &c.host_id, PREPARE),
        (Act::Rest, &c.traveler_id, &c.host_id, INVITE),
        (Act::Repair, &c.traveler_id, &c.host_id, INVITE),
    ] {
        if actors.len() != 4
            || !actors.iter().any(|(id, n, a)| {
                *a == act
                    && *id == who
                    && n.action.as_ref().is_some_and(|a| {
                        a.graph_driven
                            && a.at_item
                                .as_ref()
                                .is_some_and(|d| act != Act::Repair || d.item_id == c.shelter_id)
                            && a.instruction_cue.as_ref().is_some_and(|q| {
                                q.emitter_id.as_ref() == Some(from) && q.observation_schema_ids == [cue]
                            })
                    })
            })
        {
            return Err(format!("invalid wayside motor {act:?}"));
        }
    }
    s.wayside = Some(Wayside {
        config: c.clone(),
        source: None,
        exposure: None,
        example: None,
        repair: None,
    });
    Ok(())
}

pub(crate) fn exposure(s: &mut WorldState) {
    let Some(w) = s.wayside.as_ref() else { return };
    let c = &w.config;
    if s.progress.status != LevelStatus::InProgress || s.entity_room(&c.traveler_id) != Some(c.wild_room.as_str())
    {
        return;
    }
    let who = c.traveler_id.clone();
    let schema = c.hunger_schema_id.clone();
    let n = s
        .characters
        .get_mut(&who)
        .unwrap()
        .mind_graph
        .find_by_schema_mut(&schema)
        .unwrap();
    let before = n.value;
    if before >= 0.65 {
        return;
    }
    let after = (before + 0.05).min(0.65);
    n.value = after;
    s.pending_events.push(WorldEvent::NodeValueChanged {
        character_id: who,
        instance_id: n.instance_id.clone(),
        old_value: before,
        new_value: after,
    });
    let trail = s.wayside.as_mut().unwrap().exposure.get_or_insert(Exposure {
        first_tick: s.tick,
        last_tick: s.tick,
        before,
        after,
    });
    trail.last_tick = s.tick;
    // A meal can separate outdoor visits. These two values describe the
    // latest real increment, not the net difference across free meals.
    trail.before = before;
    trail.after = after;
}

impl Wayside {
    fn meal<'a>(&self, s: &'a WorldState) -> Option<&'a ActionEpisode> {
        let c = &self.config;
        s.characters.get(&c.traveler_id)?.mind_graph.action_episodes.iter().find(|e|
            e.choice_arrival.as_ref().is_some_and(|a|a.item_id==c.meal_id)
            && e.stimulus.as_ref().is_some_and(|o|o.emitter_id.as_ref()==Some(&c.host_id) && o.observation_schema_id==STEW)
            && matches!(e.physical_outcome.as_ref(),Some(ActionPhysicalOutcome::OfferedItem{item_id,need_schema_id,decision:OfferedItemDecision::Consume,quantity_before,quantity_after,need_before,need_after})
                if item_id==&c.meal_id && need_schema_id==&c.hunger_schema_id && *quantity_before==1. && *quantity_after==0. && need_before>need_after))
    }
    fn choice<'a>(&self, s: &'a WorldState, who: &str, act: Act, tick: u64) -> Option<&'a ActionEpisode> {
        let g = &s.characters.get(who)?.mind_graph;
        g.action_episodes.iter().find(|e| {
            e.executed_at == tick
                && matches!(e.physical_outcome, Some(ActionPhysicalOutcome::Choice))
                && g.nodes
                    .get(&e.action_id)
                    .and_then(|n| n.action.as_ref())
                    .is_some_and(|a| {
                        a.wayside_act == Some(act)
                            && a.at_item
                                .as_ref()
                                .zip(e.choice_arrival.as_ref())
                                .is_some_and(|(d, r)| d.item_id == r.item_id && d.posture == r.posture)
                    })
        })
    }
    pub fn evidence(&self, s: &WorldState, stage: Stage) -> bool {
        let c = &self.config;
        match stage {
            Stage::Source => self.source.as_ref().is_some_and(|r| {
                r.before > r.after
                    && self
                        .choice(s, &c.traveler_id, Act::ReadSource, r.tick)
                        .and_then(|e| e.stimulus.as_ref())
                        .is_some_and(|o| {
                            o.observation_schema_id == SOURCE && o.emitter_id.as_ref() == Some(&c.friend_id)
                        })
            }),
            Stage::Meal => self.meal(s).is_some() && self.exposure.as_ref().is_some_and(|x| x.after > x.before),
            Stage::Repair => self.repair.as_ref().is_some_and(|r| {
                r.actor_id == c.traveler_id
                    && confirms_reinforcement(r.participation_before, r.participation_after, PARTICIPATION_GAIN)
                    && confirms_reinforcement(r.meaning_edge_before, r.meaning_edge_after, MEANING_GAIN)
                    && s.items.get(&c.shelter_id).and_then(|i| i.abstract_type.as_deref()) == Some(PATCHED)
                    && self.choice(s, &c.helper_id, Act::ShowPatch, r.example_at).is_some()
                    && self.choice(s, &c.traveler_id, Act::Repair, r.tick).is_some_and(|e| {
                        e.stimulus.as_ref().is_some_and(|q| {
                            q.presented_at == r.invited_at
                                && q.observation_schema_id == INVITE
                                && q.emitter_id.as_ref() == Some(&c.host_id)
                        }) && e.choice_inputs.iter().any(|o| {
                            o.observation_schema_id == EXAMPLE
                                && o.emitter_id.as_ref() == Some(&c.helper_id)
                                && o.presented_at == r.example_at
                                && o.presented_at < r.invited_at
                        })
                    })
            }),
        }
    }
    pub(crate) fn command_local(
        &self,
        s: &WorldState,
        actor: &str,
        target: Option<&str>,
        effect: &CommandEffect,
    ) -> bool {
        let c = &self.config;
        let CommandEffect::SpawnObservation { schema_id, about, .. } = effect else {
            return true;
        };
        match schema_id.as_str() {
            SOURCE => actor == c.friend_id && target == Some(&c.traveler_id) && s.same_room(actor, about),
            STEW | INVITE => {
                actor == c.host_id
                    && target == Some(&c.traveler_id)
                    && s.same_room(actor, &c.shelter_id)
                    && s.same_room(actor, about)
                    && (schema_id != STEW || s.items[&c.meal_id].quantity > 0.)
            }
            PREPARE => {
                actor == c.host_id
                    && target == Some(&c.helper_id)
                    && s.same_room(actor, &c.shelter_id)
                    && self.repair.is_none()
            }
            "it:concept/pause-before-stew" => {
                actor == c.traveler_id && s.same_room(actor, &c.meal_id) && s.items[&c.meal_id].quantity > 0.
            }
            _ => true,
        }
    }
    pub(crate) fn allowed(
        &self,
        s: &WorldState,
        who: &str,
        n: &MindNode,
        cue: &ActionStimulus,
        inputs: &[ActionStimulus],
    ) -> bool {
        let c = &self.config;
        let a = n.action.as_ref().unwrap();
        let Some(act) = a.wayside_act else { return true };
        let Some(from) = cue.emitter_id.as_ref() else {
            return false;
        };
        if !s.same_room(who, from) || !a.at_item.as_ref().is_some_and(|d| s.same_room(who, &d.item_id)) {
            return false;
        }
        match act {
            Act::ReadSource => self.source.is_none(),
            Act::Rest => s.same_room(who, &c.shelter_id),
            Act::ShowPatch => {
                self.repair.is_none() && self.evidence(s, Stage::Source) && self.evidence(s, Stage::Meal)
            }
            Act::Repair => {
                self.repair.is_none()
                    && self.example.as_ref().is_some_and(|demo| {
                        demo.observer_ids.iter().any(|id| id == who)
                            && demo.tick < cue.presented_at
                            && inputs.iter().any(|o| {
                                o.observation_schema_id == EXAMPLE
                                    && o.emitter_id.as_ref() == Some(&c.helper_id)
                                    && o.presented_at == demo.tick
                            })
                    })
                    && self.meal(s).is_some_and(|m| m.executed_at < cue.presented_at)
            }
        }
    }
}

/// Called only after a grounded graph-selected motor reached its own marker.
pub(crate) fn finish(s: &mut WorldState, who: &str, act: Act, cue: &ActionStimulus) -> bool {
    let w = s.wayside.as_ref().unwrap();
    let c = w.config.clone();
    match act {
        Act::Rest => {}
        Act::ReadSource => {
            let n = s
                .characters
                .get_mut(who)
                .unwrap()
                .mind_graph
                .find_by_schema_mut(&c.old_story_schema_id)
                .unwrap();
            let before = n.value;
            let after = (before - 0.4).max(0.);
            if after >= before {
                return false;
            }
            n.value = after;
            s.pending_events.push(WorldEvent::NodeValueChanged {
                character_id: who.into(),
                instance_id: n.instance_id.clone(),
                old_value: before,
                new_value: after,
            });
            s.wayside.as_mut().unwrap().source = Some(Change {
                tick: s.tick,
                before,
                after,
            });
        }
        Act::ShowPatch => {
            let pos = &s.characters[who].position;
            let mut ids: Vec<_> = s
                .characters
                .values()
                .filter(|v| {
                    v.id != who
                        && s.same_room(who, &v.id)
                        && (v.position.x - pos.x).hypot(v.position.y - pos.y) <= 450.
                        && v.mind_graph.resource_value("it:concept/attention") > 0.
                })
                .map(|v| v.id.clone())
                .collect();
            ids.sort_unstable();
            let motor = CommandDTO {
                actor_id: who.into(),
                command_id: "shared-patch".into(),
                target_id: None,
                effects: vec![],
            };
            ids.retain(|id| {
                apply_effect(
                    s,
                    &motor,
                    &CommandEffect::SpawnObservation {
                        schema_id: EXAMPLE.into(),
                        modality: Modality::Visual,
                        about: format!("it:entity/{}", c.shelter_id),
                        ttl: 36,
                        strength: 1.,
                        social_reward_scale: 1.,
                        signal_type: None,
                        group_context: None,
                        action_credit: None,
                        target_character_id: Some(id.clone()),
                    },
                ) == EffectOutcome::Applied
            });
            s.wayside.as_mut().unwrap().example = Some(Example {
                tick: s.tick,
                helper_id: who.into(),
                observer_ids: ids,
            });
        }
        Act::Repair => {
            let g = &mut s.characters.get_mut(who).unwrap().mind_graph;
            let before = g.find_by_schema(&c.participation_schema_id).unwrap().value;
            let edge = g.edges.get_mut(&c.meaning_edge_id).unwrap();
            let weight = edge.weight;
            let after = reinforced(before, PARTICIPATION_GAIN);
            let new_weight = reinforced(weight, MEANING_GAIN);
            edge.weight = new_weight;
            let n = g.find_by_schema_mut(&c.participation_schema_id).unwrap();
            n.value = after;
            if !n.active {
                n.active = true;
                s.pending_events.push(WorldEvent::NodeActivated {
                    character_id: who.into(),
                    instance_id: n.instance_id.clone(),
                });
            }
            if before != after {
                s.pending_events.push(WorldEvent::NodeValueChanged {
                    character_id: who.into(),
                    instance_id: n.instance_id.clone(),
                    old_value: before,
                    new_value: after,
                });
            }
            if weight != new_weight {
                s.pending_events.push(WorldEvent::EdgeWeightChanged {
                    character_id: who.into(),
                    edge_id: c.meaning_edge_id,
                    old_weight: weight,
                    new_weight,
                });
            }
            s.items.get_mut(&c.shelter_id).unwrap().abstract_type = Some(PATCHED.into());
            let w = s.wayside.as_mut().unwrap();
            w.repair = Some(Repair {
                tick: s.tick,
                actor_id: who.into(),
                invited_at: cue.presented_at,
                example_at: w.example.as_ref().unwrap().tick,
                participation_before: before,
                participation_after: after,
                meaning_edge_before: weight,
                meaning_edge_after: new_weight,
            });
        }
    }
    true
}
