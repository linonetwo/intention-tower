use super::mind_node::{AssociationEdge, MindNode};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// A character's personal mind graph (their "Intention Tower")
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MindGraph {
    pub character_id: String,
    // Stable traversal is part of snapshot determinism: floating-point sums,
    // resource allocation and tied selections must not depend on a map's
    // randomized hash seed (which changes when a saved graph is restored).
    pub nodes: BTreeMap<String, MindNode>,
    pub edges: BTreeMap<String, AssociationEdge>,
    #[serde(default)]
    pub conditioning_trials: Vec<ConditioningTrial>,
    #[serde(default)]
    pub conditioning_stats: BTreeMap<String, ConditioningStats>,
    #[serde(default)]
    pub action_episodes: Vec<ActionEpisode>,
    #[serde(default)]
    pub consumed_action_stimuli: Vec<ConsumedActionStimulus>,
    #[serde(skip)]
    pub pending_action_request: Option<ActionExecutionRequest>,
    /// Survives percept TTL expiry so a short cue cannot bypass the quiet window.
    #[serde(default)]
    pub last_external_observation_at: Option<u64>,
}

/// Durable evidence of one motor response, not of persistent selection.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActionEpisode {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lamp_trial_id: Option<u64>,
    /// Real grounded position and pose at the moment the answer completed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub choice_arrival: Option<ChoiceArrival>,
    /// Actual debit to this actor, committed with the physical choice.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub choice_cost: Option<ChoiceCostReceipt>,
    /// Presented observations which actually contributed to a graph-driven choice.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub choice_inputs: Vec<ActionStimulus>,
    #[serde(default)]
    pub social_reward_expectation: Option<SocialRewardExpectation>,
    #[serde(default)]
    pub stimulus: Option<ActionStimulus>,
    #[serde(default)]
    pub physical_outcome: Option<ActionPhysicalOutcome>,
    pub action_id: String,
    pub action_schema_id: String,
    pub executed_at: u64,
    pub contexts: Vec<ActionContext>,
    pub autonomous: bool,
    #[serde(default)]
    pub need_choice: Option<NeedChoice>,
    /// Reward delivery is consumed even when no learning resource is available.
    #[serde(default)]
    pub reward_consumed_at: Option<u64>,
    /// Reserved causal social delivery is processed once, including zero reward.
    #[serde(default)]
    pub social_reward_delivered_at: Option<u64>,
    /// Only paid positive updates constitute successful reinforcement.
    #[serde(default)]
    pub reinforcement_dopamine_spent: f64,
    pub rewarded_at: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChoiceCostReceipt {
    pub resource_schema_id: String,
    pub before: f64,
    pub after: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChoiceArrival {
    pub item_id: String,
    pub x: f64,
    pub y: f64,
    pub posture: super::scene::CharacterPosture,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SocialRewardExpectation {
    pub config: super::commands::ActionCreditConfig,
    pub deadline: u64,
    pub sources: Vec<ActionContext>,
    pub prediction: f64,
    pub settled_at: Option<u64>,
    pub outcome: Option<String>,
    pub reward: Option<f64>,
    pub extinction_dopamine_spent: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActionStimulus {
    pub observation_instance_id: String,
    pub observation_schema_id: String,
    pub emitter_id: Option<String>,
    pub group_context: Option<String>,
    pub presented_at: u64,
    pub presentation_count: u32,
}

impl ActionStimulus {
    pub(crate) fn from_node(node: &MindNode) -> Option<Self> {
        let observation = node.observation.as_ref()?;
        Some(Self {
            observation_instance_id: node.instance_id.clone(),
            observation_schema_id: node.schema_id.clone(),
            emitter_id: observation.emitter_id.clone(),
            group_context: observation.group_context.clone(),
            presented_at: node.created_at,
            presentation_count: observation.presentation_count,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActionCreditPin {
    pub target_character_id: String,
    pub episode_index: usize,
    pub action_id: String,
    pub executed_at: u64,
    pub stimulus: ActionStimulus,
    pub config: super::commands::ActionCreditConfig,
    pub reserved_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConsumedActionStimulus {
    pub action_id: String,
    pub stimulus: ActionStimulus,
}

#[derive(Debug, Clone)]
pub struct ActionExecutionRequest {
    pub action_id: String,
    pub stimulus: Option<ActionStimulus>,
    pub choice_inputs: Vec<ActionStimulus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum ActionPhysicalOutcome {
    UsedProduct { item_id: String, purchased_at: u64, quantity_before: f64, quantity_after: f64 },
    PurchaseProduct {
        item_id: String,
        seller_id: String,
        total_price: f64,
        desire_schema_id: String,
    },
    KeptGroupGesture {
        group_id: String,
        dismissed_at: u64,
        learned_identity_instance_id: String,
        social_edge_id: String,
        social_dopamine_spent: f64,
    },
    Choice,
    Regurgitated { consume_action_id: String, consumed_at: u64, item_id: String, need_schema_id: String, need_before: f64, need_after: f64 },
    OfferedItem {
        decision: super::mind_node::OfferedItemDecision,
        item_id: String,
        need_schema_id: String,
        quantity_before: f64,
        quantity_after: f64,
        need_before: f64,
        need_after: f64,
    },
    SocialExclusion {
        target_character_id: String,
        group_id: String,
        target_need_schema_id: String,
        from: f64,
        to: f64,
        learned_identity_instance_id: String,
        social_edge_id: String,
        social_dopamine_spent: f64,
    },
    ActorPosture {
        from: super::scene::CharacterPosture,
        to: super::scene::CharacterPosture,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActionContext {
    pub instance_id: String,
    pub schema_id: String,
    pub value: f64,
}

/// Actual competing need values at motor execution, not at later feedback.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NeedChoice {
    pub need: ActionContext,
    pub alternative: Option<ActionContext>,
}

/// One presentation, not one simulation tick, is a learning trial.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConditioningTrial {
    #[serde(default)]
    pub source_schema_id: String,
    #[serde(default)]
    pub target_schema_id: String,
    #[serde(default)]
    pub trained_source_schema_id: Option<String>,
    #[serde(default)]
    pub quiet_invalid: bool,
    pub source_id: String,
    pub target_id: String,
    pub started_at: u64,
    pub deadline: u64,
    pub prediction: f64,
    pub reward: f64,
    pub responded: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ConditioningStats {
    #[serde(default)]
    pub source_schema_id: String,
    #[serde(default)]
    pub target_schema_id: String,
    #[serde(default)]
    pub trained_source_schema_id: Option<String>,
    #[serde(default)]
    pub quiet_probes: u32,
    pub paired_trials: u32,
    pub independent_responses: u32,
    pub omitted_rewards: u32,
}

impl MindGraph {
    /// Compare only the needs explicitly mapped to competing directed actions;
    /// moods and unrelated bodily states are not alternative button rewards.
    pub fn directed_need_dominates(&self, action_id: &str) -> bool {
        let Some(action) = self.nodes.get(action_id).and_then(|n| n.action.as_ref()) else {
            return false;
        };
        if !action.need_directed {
            return true;
        }
        self.action_need_choice(action_id).is_some_and(|choice| {
            choice.need.value >= action.autonomous_need_min_value.unwrap_or(0.6)
                && choice.alternative.is_none_or(|other| choice.need.value > other.value)
        })
    }

    pub fn action_need_choice(&self, action_id: &str) -> Option<NeedChoice> {
        let action = self.nodes.get(action_id)?.action.as_ref().filter(|a| a.need_directed)?;
        let context = |node: &MindNode| ActionContext {
            instance_id: node.instance_id.clone(),
            schema_id: node.schema_id.clone(),
            value: node.value,
        };
        let need = action.autonomous_need_schema_ids.iter()
            .filter_map(|schema| self.find_by_schema(schema))
            .max_by(|a, b| a.value.total_cmp(&b.value))?;
        let alternative = self.nodes.values().filter_map(|n| n.action.as_ref())
            .filter(|other| other.need_directed)
            .flat_map(|other| &other.autonomous_need_schema_ids)
            .filter(|schema| !action.autonomous_need_schema_ids.contains(schema))
            .filter_map(|schema| self.find_by_schema(schema))
            .max_by(|a, b| a.value.total_cmp(&b.value)).map(context);
        Some(NeedChoice {
            need: context(need),
            alternative,
        })
    }

    pub fn has_recent_directed_cue(&self, tick: u64) -> bool {
        self.nodes.values().any(|node| {
            node.action.as_ref().is_some_and(|a| a.need_directed)
                && self.has_recent_action_cue(&node.instance_id, tick)
        })
    }

    pub fn need_directed_action_available(&self, action_id: &str, tick: u64) -> bool {
        self.directed_need_dominates(action_id) || self.has_recent_action_cue(action_id, tick)
    }

    pub fn has_recent_action_cue(&self, action_id: &str, tick: u64) -> bool {
        // Repertoire maps identify demonstrations even before learning. They
        // never supply motor drive; only actual learned weights can do that.
        // Self-emitted button feedback is not an external practice prompt.
        self.edges.values().any(|edge| {
            edge.target_instance_id == action_id
                && edge.polarity == super::mind_node::Polarity::Excitatory
                && ((!edge.learnable && edge.weight == 0.0)
                    || (edge.learnable && edge.evidence.co_occurrence_count > 0 && edge.weight > 0.0))
                && self.nodes.get(&edge.source_instance_id).is_some_and(|source| {
                    tick.saturating_sub(source.created_at) <= 10
                        && source.observation.as_ref().is_some_and(|o|
                            o.presentation_count > 0 && o.emitter_id.as_ref() != Some(&self.character_id))
                })
        })
    }

    pub fn regurgitation_drive(&self, action_id: &str) -> f64 {
        self.edges.values().filter(|e| !e.learnable && e.target_instance_id == action_id).filter_map(|e| self.nodes.get(&e.source_instance_id).filter(|n| n.active && n.attended).map(|n| match e.polarity { super::mind_node::Polarity::Excitatory => e.weight * n.value, super::mind_node::Polarity::Inhibitory => -e.weight * n.value })).sum::<f64>().clamp(0.0, 1.0)
    }
    pub fn regurgitation_source(&self, action_id: &str) -> Option<&ActionEpisode> {
        let effect = self.nodes.get(action_id)?.action.as_ref()?.physical_effect.as_ref()?;
        let super::mind_node::ActionPhysicalEffect::Regurgitate { consume_action_schema_id, need_schema_id, required_contexts } = effect else { return None; };
        if !self.nodes.values().any(|n| n.schema_id == *need_schema_id && n.value.is_finite() && n.value < 1.0 && n.node_type == super::mind_node::NodeType::PriorInstinct && n.prior_instinct.as_ref().is_some_and(|p| !p.is_resource)) { return None; }
        if required_contexts.is_empty() || !required_contexts.iter().all(|r| r.min_value.is_finite() && (0.0..=1.0).contains(&r.min_value) && self.nodes.values().any(|n| n.schema_id == r.schema_id && n.value.is_finite() && n.value >= r.min_value)) { return None; }
        self.action_episodes.iter().rev().find(|source| {
            source.action_schema_id == *consume_action_schema_id
                && required_contexts.iter().all(|r| source.contexts.iter().any(|c| c.schema_id == r.schema_id && c.value.is_finite() && c.value >= r.min_value))
                && matches!(&source.physical_outcome, Some(ActionPhysicalOutcome::OfferedItem { decision: super::mind_node::OfferedItemDecision::Consume, need_schema_id: need, quantity_before, quantity_after, need_before, need_after, .. }) if need == need_schema_id && *quantity_after == *quantity_before - 1.0 && *quantity_after >= 0.0 && need_before.is_finite() && need_after.is_finite() && need_before > need_after)
                && !self.action_episodes.iter().any(|episode| matches!(&episode.physical_outcome, Some(ActionPhysicalOutcome::Regurgitated { consume_action_id, consumed_at, .. }) if consume_action_id == &source.action_id && *consumed_at == source.executed_at))
        })
    }
    /// Match a completed, unconsumed receipt. Never infer action from selection.
    pub fn credit_episode(
        &self,
        config: &super::commands::ActionCreditConfig,
        actor_id: &str,
        tick: u64,
    ) -> Option<usize> {
        if !config.valid() || actor_id != config.emitter_id || actor_id == self.character_id {
            return None;
        }
        // Once the newest matching motor result was consumed, a duplicate
        // approval must not fall back and reward an older response instead.
        self.action_episodes
            .iter()
            .rposition(|episode| Self::credit_matches(episode, config, tick))
            .filter(|index| {
                let episode = &self.action_episodes[*index];
                episode.rewarded_at.is_none()
                    && episode.reward_consumed_at.is_none()
                    && episode
                        .social_reward_expectation
                        .as_ref()
                        .is_none_or(|e| e.settled_at.is_none() && tick <= e.deadline)
            })
    }

    pub fn credit_matches(
        episode: &ActionEpisode,
        config: &super::commands::ActionCreditConfig,
        tick: u64,
    ) -> bool {
        let Some(stimulus) = &episode.stimulus else {
            return false;
        };
        let Some(ActionPhysicalOutcome::ActorPosture { from, to }) = &episode.physical_outcome
        else {
            return false;
        };
        config.valid()
            && episode.executed_at <= tick
            && tick - episode.executed_at <= config.max_age_ticks
            && stimulus.presented_at <= episode.executed_at
            && episode.executed_at - stimulus.presented_at <= config.max_age_ticks
            && stimulus.presentation_count > 0
            && stimulus.emitter_id.as_deref() == Some(config.emitter_id.as_str())
            && stimulus.group_context.as_deref() == Some(config.group_context.as_str())
            && from != to
            && config.actions.iter().any(|entry| {
                entry.action_schema_id == episode.action_schema_id
                    && entry.stimulus_schema_id == stimulus.observation_schema_id
                    && entry.posture == *to
            })
    }

    pub fn credit_pin_valid(&self, pin: &ActionCreditPin, tick: u64) -> bool {
        self.character_id == pin.target_character_id
            && pin.config.emitter_id != self.character_id
            && pin.reserved_at <= tick
            && self
                .action_episodes
                .get(pin.episode_index)
                .is_some_and(|episode| {
                    episode.action_id == pin.action_id
                        && episode.executed_at == pin.executed_at
                        && episode.stimulus.as_ref() == Some(&pin.stimulus)
                        && episode.reward_consumed_at == Some(pin.reserved_at)
                        && episode.social_reward_delivered_at.is_none()
                        && episode
                            .social_reward_expectation
                            .as_ref()
                            .is_none_or(|e| e.settled_at.is_none() && tick <= e.deadline)
                        && episode.rewarded_at.is_none()
                        && Self::credit_matches(episode, &pin.config, tick)
                })
    }
    /// Only evidenced associations with currently attended sources provide learned motor drive.
    pub fn learned_action_drive(&self, action_id: &str) -> f64 {
        self.edges
            .values()
            .filter(|edge| {
                edge.learnable
                    && edge.evidence.co_occurrence_count > 0
                    && edge.target_instance_id == action_id
            })
            .map(|edge| {
                self.nodes
                    .get(&edge.source_instance_id)
                    .filter(|source| source.active && source.attended)
                    .map_or(0.0, |source| match edge.polarity {
                        super::mind_node::Polarity::Excitatory => edge.weight * source.value,
                        super::mind_node::Polarity::Inhibitory => -edge.weight * source.value,
                    })
            })
            .sum::<f64>()
            .clamp(0.0, 1.0)
    }

    pub fn new(character_id: String) -> Self {
        Self {
            character_id,
            nodes: BTreeMap::new(),
            edges: BTreeMap::new(),
            conditioning_trials: Vec::new(),
            conditioning_stats: BTreeMap::new(),
            action_episodes: Vec::new(),
            consumed_action_stimuli: Vec::new(),
            pending_action_request: None,
            last_external_observation_at: None,
        }
    }

    /// Shared offer gate, checked both during selection and immediately before execution.
    pub fn offered_item_available(
        &self,
        action_id: &str,
        items: &std::collections::HashMap<String, super::world_state::WorldItem>,
        tick: u64,
    ) -> bool {
        use super::mind_node::{ActionPhysicalEffect, NodeType, OfferedItemDecision};
        let Some(ActionPhysicalEffect::OfferedItem {
            item_id,
            decision,
            need_schema_id,
            relief,
            ..
        }) = self
            .nodes
            .get(action_id)
            .and_then(|n| n.action.as_ref())
            .and_then(|a| a.physical_effect.as_ref())
        else {
            return true;
        };
        items
            .get(item_id)
            .is_some_and(|item| item.quantity.is_finite() && item.quantity >= 1.0)
            && relief.is_finite()
            && *relief > 0.0
            && self.nodes.values().any(|need| {
                need.schema_id == *need_schema_id
                    && need.node_type == NodeType::PriorInstinct
                    && need.value.is_finite()
                    && need.prior_instinct.as_ref().is_some_and(|p| !p.is_resource)
                    && (*decision == OfferedItemDecision::Decline || need.value > 0.0)
            })
            && self.action_stimulus(action_id, tick).is_some()
    }

    /// Snapshot the exact attended external presentation; durable receipts prevent replay.
    pub fn action_stimulus(&self, action_id: &str, tick: u64) -> Option<ActionStimulus> {
        self.action_stimuli(action_id, tick)
            .into_iter()
            .max_by_key(|s| (s.presented_at, s.presentation_count))
    }

    /// Snapshot only external percepts that currently contribute nonzero
    /// weight to this particular choice, not everything the speaker said.
    pub fn choice_inputs(&self, action_id: &str, tick: u64) -> Vec<ActionStimulus> {
        if !self.nodes.get(action_id).and_then(|n| n.action.as_ref()).is_some_and(|a| a.graph_driven) {
            return vec![];
        }
        self.nodes.values().filter(|n| {
            n.node_type == super::mind_node::NodeType::Observation && n.active && n.attended
                && n.value.is_finite() && n.value > 0.0 && n.effective_strength() > 0.0
                && n.created_at <= tick
                && n.observation.as_ref().is_some_and(|o| o.presentation_count > 0
                    && o.emitter_id.as_ref().is_some_and(|id| !id.is_empty() && id != &self.character_id))
                && self.edges.values().any(|e| e.target_instance_id == action_id
                    && e.source_instance_id == n.instance_id && e.weight.is_finite() && e.weight > 0.0)
        }).filter_map(ActionStimulus::from_node).collect()
    }

    pub fn action_stimuli(&self, action_id: &str, tick: u64) -> Vec<ActionStimulus> {
        let graph_driven = self.nodes.get(action_id).and_then(|n| n.action.as_ref())
            .is_some_and(|a| a.graph_driven);
        // Do not charge a choice for terms introduced after its question,
        // even if that question has not yet expired.
        let paid_inputs = self.nodes.get(action_id).filter(|n| !n.costs.is_empty())
            .map(|_| self.choice_inputs(action_id, tick)).unwrap_or_default();
        let offered_item = self
            .nodes
            .get(action_id)
            .and_then(|n| n.action.as_ref())
            .and_then(|a| a.physical_effect.as_ref())
            .and_then(|effect| match effect {
                super::mind_node::ActionPhysicalEffect::OfferedItem { item_id, .. } => {
                    Some(item_id.as_str())
                }
                _ => None,
            });
        let Some(cue) = self
            .nodes
            .get(action_id)
            .and_then(|n| n.action.as_ref())
            .and_then(|a| a.instruction_cue.as_ref())
        else {
            return Vec::new();
        };
        self.nodes
            .values()
            .filter_map(|node| {
                let observation = node.observation.as_ref()?;
                if offered_item.is_some_and(|item| observation.about.as_deref() != Some(item)
                    && observation.about.as_deref() != Some(format!("it:entity/{item}").as_str())) {
                    return None;
                }
                if node.node_type != super::mind_node::NodeType::Observation
                    || !node.active
                    || !node.attended
                    || !node.value.is_finite()
                    || node.value < cue.min_value
                    || node.created_at > tick
                    || tick - node.created_at > cue.max_age_ticks
                    || !cue.observation_schema_ids.contains(&node.schema_id)
                    || (observation.emitter_id.as_ref() == Some(&self.character_id)
                        && !(self.nodes.get(action_id).and_then(|n| n.action.as_ref()).is_some_and(|a| matches!(a.physical_effect.as_ref(), Some(super::mind_node::ActionPhysicalEffect::OfferedItem { allow_self_visual: true, .. }))) && matches!(observation.modality, Some(super::mind_node::Modality::Visual))))
                    || observation.emitter_id.is_none()
                    || cue
                        .emitter_id
                        .as_ref()
                        .is_some_and(|id| observation.emitter_id.as_ref() != Some(id))
                    || cue
                        .group_context
                        .as_ref()
                        .is_some_and(|id| observation.group_context.as_ref() != Some(id))
                {
                    return None;
                }
                let stimulus = ActionStimulus::from_node(node)?;
                if paid_inputs.iter().any(|input| input != &stimulus && input.presented_at >= stimulus.presented_at) {
                    return None;
                }
                // Successful decisions remain settled even if their action node
                // is subsequently deleted or replaced by a cognitive edit.
                if offered_item.is_some_and(|item| self.action_episodes.iter().any(|episode| {
                    episode.stimulus.as_ref() == Some(&stimulus)
                        && matches!(episode.physical_outcome.as_ref(), Some(ActionPhysicalOutcome::OfferedItem { item_id, .. }) if item_id == item)
                })) {
                    return None;
                }
                (!self
                    .consumed_action_stimuli
                    .iter()
                    .any(|receipt| (receipt.action_id == action_id
                        || (graph_driven && self.nodes.get(&receipt.action_id)
                            .and_then(|n| n.action.as_ref()).is_some_and(|a| a.graph_driven))
                        || offered_item.is_some_and(|item| {
                        self.nodes.get(&receipt.action_id).and_then(|n| n.action.as_ref())
                            .and_then(|a| a.physical_effect.as_ref()).is_some_and(|e| matches!(e,
                                super::mind_node::ActionPhysicalEffect::OfferedItem { item_id, .. } if item_id == item))
                    })) && receipt.stimulus == stimulus))
                .then_some(stimulus)
            })
            .collect()
    }

    pub fn add_node(&mut self, node: MindNode) {
        self.nodes.insert(node.instance_id.clone(), node);
    }

    pub fn next_presentation_count(&self, instance_id: &str, tick: u64) -> u32 {
        let Some(node) = self.nodes.get(instance_id) else {
            return 1;
        };
        let count = node
            .observation
            .as_ref()
            .map_or(0, |observation| observation.presentation_count);
        if count > 0 && node.created_at == tick {
            count
        } else {
            count.saturating_add(1)
        }
    }

    pub fn remove_node(&mut self, instance_id: &str) -> Option<MindNode> {
        let node = self.nodes.remove(instance_id);
        // Also remove all edges connected to this node
        self.edges.retain(|_, edge| {
            edge.source_instance_id != instance_id && edge.target_instance_id != instance_id
        });
        node
    }

    pub fn add_edge(&mut self, edge: AssociationEdge) {
        self.edges.insert(edge.edge_id.clone(), edge);
    }

    pub fn remove_edge(&mut self, edge_id: &str) -> Option<AssociationEdge> {
        self.edges.remove(edge_id)
    }

    pub fn get_node(&self, instance_id: &str) -> Option<&MindNode> {
        self.nodes.get(instance_id)
    }

    pub fn get_node_mut(&mut self, instance_id: &str) -> Option<&mut MindNode> {
        self.nodes.get_mut(instance_id)
    }

    /// Find a node by its schema_id
    pub fn find_by_schema(&self, schema_id: &str) -> Option<&MindNode> {
        self.nodes.values().find(|n| n.schema_id == schema_id)
    }

    pub fn find_by_schema_mut(&mut self, schema_id: &str) -> Option<&mut MindNode> {
        self.nodes.values_mut().find(|n| n.schema_id == schema_id)
    }

    /// Get all active Observation nodes
    pub fn active_observations(&self) -> Vec<&MindNode> {
        self.nodes
            .values()
            .filter(|n| n.node_type == super::mind_node::NodeType::Observation && n.active)
            .collect()
    }

    /// Get all resource nodes (attention, dopamine, health)
    pub fn resource_nodes(&self) -> Vec<&MindNode> {
        self.nodes.values().filter(|n| n.is_resource()).collect()
    }

    /// Get the current value of a resource node by schema_id
    pub fn resource_value(&self, schema_id: &str) -> f64 {
        self.find_by_schema(schema_id).map_or(0.0, |n| n.value)
    }

    /// Consume a resource. Returns true if successful (enough resource).
    pub fn consume_resource(&mut self, schema_id: &str, amount: f64) -> bool {
        if let Some(node) = self.find_by_schema_mut(schema_id) {
            if node.value >= amount {
                node.value -= amount;
                return true;
            }
        }
        false
    }

    /// Get outgoing edges from a node
    pub fn outgoing_edges(&self, instance_id: &str) -> Vec<&AssociationEdge> {
        self.edges
            .values()
            .filter(|e| e.source_instance_id == instance_id)
            .collect()
    }

    /// Get incoming edges to a node
    pub fn incoming_edges(&self, instance_id: &str) -> Vec<&AssociationEdge> {
        self.edges
            .values()
            .filter(|e| e.target_instance_id == instance_id)
            .collect()
    }
}
