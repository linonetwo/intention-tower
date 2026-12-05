//! A refill is ordinary factory inventory. Personal purchase/use episodes,
//! not an advertising counter, distinguish a trial from a return visit.
use super::command_system::{apply_effect, EffectOutcome};
use crate::models::{
    commands::{CommandDTO, CommandEffect},
    economy::{FactoryMarket, RefillOpening, RefillStage, RefillStall},
    mind_graph::{ActionEpisode, ActionPhysicalOutcome as Outcome, ActionStimulus},
    mind_node::{ActionPhysicalEffect as Effect, MindNode, Modality, Polarity},
    world_state::WorldState,
};

fn terms<'a>(
    s: &'a WorldState,
    item: &str,
) -> Option<(&'a FactoryMarket, &'a RefillStall, &'a str)> {
    let m = s.economy.markets.get(item)?;
    Some((
        m,
        m.refill.as_ref()?,
        s.economy.assets.get(item)?.owner_id.as_deref()?,
    ))
}

fn customer(s: &WorldState, who: &str, item: &str) -> bool {
    s.characters.get(who).is_some_and(|c| s.same_room(who,item) && c.mind_graph.nodes.values().any(|n|
        matches!(n.action.as_ref().and_then(|a| a.physical_effect.as_ref()), Some(Effect::PurchaseProduct{item_id}) if item_id == item)))
}

// Both halves of a purchase must agree: a single-person motor and a real transfer.
fn purchase<'a>(
    s: &'a WorldState,
    who: &str,
    item: &str,
    cause: &str,
) -> Option<&'a ActionEpisode> {
    s.characters.get(who)?.mind_graph.action_episodes.iter().find(|e|
        matches!(e.physical_outcome.as_ref(), Some(Outcome::PurchaseProduct{desire_schema_id,..}) if desire_schema_id == cause)
            && super::economy::confirmed_sale(s,item,who,e).is_some())
}

fn first<'a>(s: &'a WorldState, who: &str, item: &str) -> Option<&'a ActionEpisode> {
    let (m, _, _) = terms(s, item)?;
    purchase(s, who, item, &m.desire_schema_id)
}

fn used<'a>(s: &'a WorldState, who: &str, item: &str) -> Option<&'a ActionEpisode> {
    let first = first(s, who, item)?.executed_at;
    s.characters[who].mind_graph.action_episodes.iter().find(|e| e.autonomous && e.executed_at > first
        && e.choice_arrival.is_some() && matches!(e.physical_outcome.as_ref(), Some(Outcome::UsedProduct {item_id,purchased_at,quantity_before,quantity_after})
            if item_id == item && *purchased_at == first && *quantity_before == 1. && *quantity_after == 0.))
}

pub(super) fn ready_to_use(s: &WorldState, who: &str, item: &str) -> Option<u64> {
    let at = first(s, who, item)?.executed_at;
    (s.tick > at
        && s.same_room(who, item)
        && super::economy::holding(s, who, item) == 1.
        && used(s, who, item).is_none())
    .then_some(at)
}

fn can_pay(s: &WorldState, who: &str, item: &str) -> bool {
    s.economy
        .accounts
        .get(who)
        .is_some_and(|cash| *cash >= s.economy.assets[item].unit_price)
}

fn identity<'a>(s: &'a WorldState, who: &str, item: &str) -> Option<(&'a MindNode, f64)> {
    let (_, r, _) = terms(s, item)?;
    let g = &s.characters.get(who)?.mind_graph;
    let n = g
        .find_by_schema(&r.brand_schema_id)
        .filter(|n| n.meme.as_ref().is_some_and(|m| m.is_identity))?;
    let edge = g.outgoing_edges(&n.instance_id).into_iter().find(|e| {
        e.polarity == Polarity::Excitatory
            && e.weight > 0.
            && g.nodes.get(&e.target_instance_id).is_some_and(|dest| {
                matches!(dest.action.as_ref().and_then(|a| a.physical_effect.as_ref()),
            Some(Effect::PurchaseProduct{item_id}) if item_id == item)
            })
    })?;
    Some((n, edge.weight))
}

fn visual<'a>(
    s: &'a WorldState,
    who: &str,
    schema: &str,
    sign: &str,
    seller: &str,
) -> Option<&'a MindNode> {
    s.characters
        .get(who)?
        .mind_graph
        .find_by_schema(schema)
        .filter(|n| {
            n.active
                && n.value > 0.
                && n.ttl
                    .is_some_and(|ttl| s.tick.saturating_sub(n.created_at) < ttl)
                && n.observation.as_ref().is_some_and(|o| {
                    o.presentation_count > 0
                        && o.modality == Some(Modality::Visual)
                        && o.about
                            .as_deref()
                            .is_some_and(|a| a.strip_prefix("it:entity/").unwrap_or(a) == sign)
                        && o.emitter_id.as_deref() == Some(seller)
                })
        })
}

fn live_ad<'a>(s: &'a WorldState, who: &str, item: &str) -> Option<&'a MindNode> {
    let (m, r, seller) = terms(s, item)?;
    visual(s, who, &m.desire_schema_id, &r.sign_id, seller).filter(|_| r.ad_is_lit(s.tick))
}

/// The drive, cause and presentation all come from one currently perceived opportunity.
pub(super) fn motive(
    s: &WorldState,
    who: &str,
    item: &str,
    attentive: bool,
) -> Option<(f64, String, ActionStimulus)> {
    let (m, r, seller) = terms(s, item)?;
    if !customer(s, who, item)
        || !s.same_room(who, &r.sign_id)
        || super::economy::holding(s, who, item) != 0.
    {
        return None;
    }
    let (drive, cause, percept) = if first(s, who, item).is_none() {
        let ad = live_ad(s, who, item)?;
        (ad.value * ad.effective_strength(), &m.desire_schema_id, ad)
    } else {
        let use_at = used(s, who, item)?.executed_at;
        let (brand, weight) = identity(s, who, item)?;
        let bare = visual(s, who, &r.opening_schema_id, &r.sign_id, seller)?;
        let open = r.last_opening.as_ref()?;
        if !brand.active
            || (attentive && !brand.attended)
            || brand.created_at <= use_at
            || brand.created_at >= open.tick
            || open.tick != bare.created_at
            || open.available_units < 1.
            || !open.observer_ids.iter().any(|id| id == who)
            || r.shuttered_at? >= open.tick
            // Relighting the board interrupts a prior neutral opening. Its
            // old percept must not resume a return when the new light fades.
            || r.ad_lit_until.is_some_and(|until| open.tick < until)
            || purchase(s, who, item, &r.brand_schema_id).is_some()
        {
            return None;
        }
        (
            brand.value * brand.effective_strength() * weight,
            &r.brand_schema_id,
            bare,
        )
    };
    if attentive && !percept.attended {
        return None;
    }
    Some((drive, cause.clone(), ActionStimulus::from_node(percept)?))
}

pub(crate) fn command_allowed(
    s: &WorldState,
    actor: &str,
    target: Option<&str>,
    effect: &CommandEffect,
) -> bool {
    for (item, m) in &s.economy.markets {
        let Some(r) = m.refill.as_ref() else { continue };
        let owns = s.economy.assets[item].owner_id.as_deref() == Some(actor)
            && s.same_room(actor, item)
            && s.same_room(actor, &r.sign_id);
        match effect {
            CommandEffect::SpawnObservation { schema_id, .. }
                if *schema_id == m.desire_schema_id =>
            {
                return owns
                    && target
                        .is_some_and(|id| customer(s, id, item) && first(s, id, item).is_none());
            }
            CommandEffect::InjectMeme { meme_schema_id, .. }
                if *meme_schema_id == r.brand_schema_id =>
            {
                return owns
                    && target.is_some_and(|id| {
                        used(s, id, item).is_some()
                            && can_pay(s, id, item)
                            && s.characters.keys().any(|other| {
                                other != id
                                    && can_pay(s, other, item)
                                    && used(s, other, item).is_some()
                            })
                    })
                    && !s.characters.values().any(|c| {
                        c.mind_graph
                            .find_by_schema(&r.brand_schema_id)
                            .is_some_and(|n| n.meme.is_some())
                    });
            }
            CommandEffect::ShutterAd { item_id } if item_id == item => {
                return owns && r.ad_lit_until.is_some();
            }
            CommandEffect::OpenRefillCounter { item_id } if item_id == item => {
                return owns && !r.ad_is_lit(s.tick);
            }
            _ => {}
        }
    }
    true
}

pub(super) fn sign(
    s: &mut WorldState,
    cmd: &CommandDTO,
    item: &str,
    shutter: bool,
) -> EffectOutcome {
    let Some((m, r, _)) = terms(s, item) else {
        return EffectOutcome::Rejected("refill_stall_missing");
    };
    if shutter {
        let schema = m.desire_schema_id.clone();
        for c in s.characters.values_mut() {
            if let Some(n) = c
                .mind_graph
                .find_by_schema_mut(&schema)
                .filter(|n| n.observation.is_some())
            {
                n.ttl = None;
                if !n.active { continue; }
                n.active = false;
                s.pending_events
                    .push(crate::models::events::WorldEvent::NodeDeactivated {
                        character_id: c.id.clone(),
                        instance_id: n.instance_id.clone(),
                    });
            }
        }
        let stall = s.economy
            .markets
            .get_mut(item)
            .unwrap()
            .refill
            .as_mut()
            .unwrap();
        stall.shuttered_at = Some(s.tick);
        stall.ad_lit_until = None;
    } else {
        let schema = r.opening_schema_id.clone();
        let about = format!("it:entity/{}", r.sign_id);
        let mut ids: Vec<_> = s
            .characters
            .keys()
            .filter(|id| {
                customer(s, id, item)
                    && s.same_room(id, &r.sign_id)
                    && s.characters[*id]
                        .mind_graph
                        .resource_value("it:concept/attention")
                        > 0.
            })
            .cloned()
            .collect();
        ids.sort_unstable();
        let mut observers = vec![];
        for id in ids {
            let visual = CommandEffect::SpawnObservation {
                schema_id: schema.clone(),
                about: about.clone(),
                modality: Modality::Visual,
                ttl: 32,
                strength: 0.8,
                social_reward_scale: 1.,
                signal_type: None,
                group_context: None,
                action_credit: None,
                target_character_id: Some(id.clone()),
            };
            if apply_effect(s, cmd, &visual) == EffectOutcome::Applied {
                observers.push(id);
            }
        }
        if observers.is_empty() {
            return EffectOutcome::Rejected("no_local_audience");
        }
        let available_units =
            s.economy.assets[item]
                .supply
                .min(super::economy::holding(s, &cmd.actor_id, item));
        s.economy
            .markets
            .get_mut(item)
            .unwrap()
            .refill
            .as_mut()
            .unwrap()
            .last_opening = Some(RefillOpening {
            tick: s.tick,
            available_units,
            observer_ids: observers,
        });
    }
    EffectOutcome::Applied
}

pub fn evidence(s: &WorldState, item: &str, stage: RefillStage) -> bool {
    let Some((_, r, _)) = terms(s, item) else {
        return false;
    };
    match stage {
        RefillStage::Trials => {
            s.characters
                .keys()
                .filter(|id| first(s, id, item).is_some())
                .count()
                >= 2
        }
        RefillStage::Used => {
            s.characters
                .keys()
                .filter(|id| used(s, id, item).is_some())
                .count()
                >= 2
        }
        RefillStage::Return => {
            let Some(open) = &r.last_opening else {
                return false;
            };
            s.characters.keys().any(|id| {
                let Some((brand, _)) = identity(s, id, item) else {
                    return false;
                };
                used(s, id, item).is_some_and(|u| {
                    u.executed_at < brand.created_at && brand.created_at < open.tick
                }) && open.available_units >= 1.
                    && open.observer_ids.contains(id)
                    && r.shuttered_at.is_some_and(|shut| shut < open.tick)
                    && purchase(s, id, item, &r.brand_schema_id).is_some_and(|e| {
                        e.stimulus.as_ref().is_some_and(|o| {
                            o.observation_schema_id == r.opening_schema_id
                                && o.presented_at == open.tick
                        })
                    })
                    && open.observer_ids.iter().any(|other| {
                        other != id
                            && used(s, other, item).is_some_and(|u| u.executed_at < open.tick)
                            && identity(s, other, item).is_none()
                            && can_pay(s, other, item)
                            && purchase(s, other, item, &r.brand_schema_id).is_none()
                    })
            })
        }
    }
}
